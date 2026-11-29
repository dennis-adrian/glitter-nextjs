"use server";

import { and, asc, eq, ilike, inArray, isNull, ne, or } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";

import type { SignedActivityProofUpload } from "@/app/lib/festival_activites/definitions";
import {
  countVariantSeats,
  isActiveInActivity,
  isActivityVisible,
  lockProfileInActivity,
  lockVariant,
  wasRemovedFromActivity,
} from "@/app/lib/festival_activites/queries";
import { offerFreeSeats } from "@/app/lib/festival_activites/waitlist-promotion";
import {
  attemptStorageCleanupJob,
  enqueueStorageCleanupJob,
} from "@/app/lib/uploadthing/storage";
import { verifyUploadReceipt } from "@/app/lib/uploadthing/upload-receipt";
import { requireAdminOrFestivalAdmin } from "@/app/lib/users/helpers";
import { hasPgErrorCode } from "@/app/lib/errors/postgres";
import { db } from "@/db";
import {
  festivalActivityDetails,
  festivalActivityParticipantProofs,
  festivalActivityParticipants,
  festivalActivityWaitlist,
  reservationParticipants,
  standReservations,
  users,
} from "@/db/schema";

/*
 * Staff tools for an activity's participants. Unlike the participant's own
 * actions, none of these look at the registration window or the proof upload
 * deadline: staff fix enrolments and proofs after both have closed.
 */

type ActionResult = { success: boolean; message: string };

const NO_PERMISSION: ActionResult = {
  success: false,
  message: "No tienes permisos para realizar esta acción",
};

function revalidateActivityScreens(festivalId: number, activityId: number) {
  revalidatePath(
    `/dashboard/festivals/${festivalId}/festival_activities/${activityId}`,
  );
  revalidatePath(
    `/dashboard/festivals/${festivalId}/festival_activities/${activityId}/review`,
  );
  revalidatePath(`/dashboard/festivals/${festivalId}/festival_activities`);
}

export type ActivityEnrollmentCandidate = {
  id: number;
  displayName: string | null;
  firstName: string | null;
  lastName: string | null;
  email: string;
  imageUrl: string | null;
  category: (typeof users.$inferSelect)["category"];
  status: (typeof users.$inferSelect)["status"];
  /** Already has a participation in the activity, active or removed. */
  participation: "active" | "removed" | null;
};

const searchSchema = z.object({
  activityId: z.number().int().positive(),
  query: z.string().trim().min(2).max(100),
});

/** Participant profiles matching a name or email, for staff to enrol. */
export async function searchActivityEnrollmentCandidates(
  activityId: number,
  query: string,
): Promise<ActivityEnrollmentCandidate[]> {
  if (!(await requireAdminOrFestivalAdmin())) return [];
  const parsed = searchSchema.safeParse({ activityId, query });
  if (!parsed.success) return [];

  const pattern = `%${parsed.data.query}%`;
  const candidates = await db
    .select({
      id: users.id,
      displayName: users.displayName,
      firstName: users.firstName,
      lastName: users.lastName,
      email: users.email,
      imageUrl: users.imageUrl,
      category: users.category,
      status: users.status,
    })
    .from(users)
    .where(
      and(
        eq(users.role, "user"),
        or(
          ilike(users.displayName, pattern),
          ilike(users.firstName, pattern),
          ilike(users.lastName, pattern),
          ilike(users.email, pattern),
        ),
      ),
    )
    .orderBy(asc(users.displayName), asc(users.id))
    .limit(10);

  if (candidates.length === 0) return [];

  const participations = await db
    .select({
      userId: festivalActivityParticipants.userId,
      removedAt: festivalActivityParticipants.removedAt,
    })
    .from(festivalActivityParticipants)
    .innerJoin(
      festivalActivityDetails,
      eq(festivalActivityDetails.id, festivalActivityParticipants.detailsId),
    )
    .where(
      and(
        eq(festivalActivityDetails.activityId, parsed.data.activityId),
        inArray(
          festivalActivityParticipants.userId,
          candidates.map((candidate) => candidate.id),
        ),
      ),
    );

  return candidates.map((candidate) => {
    const own = participations.filter((p) => p.userId === candidate.id);
    const participation = own.some((p) => p.removedAt == null)
      ? "active"
      : own.length > 0
        ? "removed"
        : null;
    return { ...candidate, participation };
  });
}

/**
 * Enrols a participant in a variant on staff's behalf, whether or not the
 * registration window is open. Everything else enrolment guards still holds:
 * the activity must be published, the profile verified and of the variant's
 * category, not already in the activity nor removed from it (staff restore a
 * removed participant instead), and the variant must have a free seat.
 */
export async function adminEnrollActivityParticipant(
  detailId: number,
  userId: number,
): Promise<ActionResult> {
  if (!(await requireAdminOrFestivalAdmin())) return NO_PERMISSION;
  if (!Number.isInteger(detailId) || !Number.isInteger(userId)) {
    return { success: false, message: "Datos inválidos" };
  }

  try {
    const detail = await db.query.festivalActivityDetails.findFirst({
      where: eq(festivalActivityDetails.id, detailId),
      with: { festivalActivity: true },
    });
    if (!detail) {
      return { success: false, message: "Variante de actividad no encontrada" };
    }
    const activity = detail.festivalActivity;

    const profile = await db.query.users.findFirst({
      where: eq(users.id, userId),
    });
    if (!profile || profile.role !== "user") {
      return { success: false, message: "Participante no encontrado" };
    }
    if (profile.status !== "verified") {
      return {
        success: false,
        message: "El perfil del participante debe estar verificado",
      };
    }

    let freedInvitationDetailId: number | null = null;
    const result = await db.transaction(async (tx): Promise<ActionResult> => {
      // Same lock order as the participant's own enrolment: variant, then
      // activity row, then profile.
      const variant = await lockVariant(tx, detailId);
      if (!variant) {
        return {
          success: false,
          message: "Variante de actividad no encontrada",
        };
      }
      if (variant.category !== null && variant.category !== profile.category) {
        return {
          success: false,
          message:
            "La categoría del participante no coincide con la de esta variante",
        };
      }
      if (!(await isActivityVisible(tx, activity.id))) {
        return {
          success: false,
          message:
            "La actividad es un borrador. Publicala antes de agregar participantes.",
        };
      }

      await lockProfileInActivity(tx, activity.id, profile.id);
      if (await isActiveInActivity(tx, activity.id, profile.id)) {
        return {
          success: false,
          message: "El participante ya está inscrito en esta actividad",
        };
      }
      if (await wasRemovedFromActivity(tx, activity.id, profile.id)) {
        return {
          success: false,
          message:
            "El participante fue removido de esta actividad. Restauralo desde la revisión.",
        };
      }

      if (activity.type === "best_stand") {
        const standError = await checkBestStandEligibility(
          tx,
          activity.festivalId,
          detailId,
          profile.id,
        );
        if (standError) return { success: false, message: standError };
      }

      if (variant.participationLimit && variant.participationLimit > 0) {
        const { activeCount, reservedCount } = await countVariantSeats(
          tx,
          detailId,
          { exceptUserId: profile.id },
        );
        if (activeCount >= variant.participationLimit) {
          return {
            success: false,
            message:
              "Esta variante no tiene cupos disponibles. Aumentá el límite de participantes para agregar a alguien más.",
          };
        }
        if (activeCount + reservedCount >= variant.participationLimit) {
          return {
            success: false,
            message:
              "Los cupos libres están reservados para invitaciones de la lista de espera",
          };
        }
      }

      await tx.insert(festivalActivityParticipants).values({
        userId: profile.id,
        detailsId: detailId,
        updatedAt: new Date(),
      });

      // An enrolled profile's waitlist entry could only hold a seat it no
      // longer needs.
      const [entry] = await tx
        .delete(festivalActivityWaitlist)
        .where(
          and(
            eq(festivalActivityWaitlist.activityId, activity.id),
            eq(festivalActivityWaitlist.userId, profile.id),
          ),
        )
        .returning({
          notifiedForDetailId: festivalActivityWaitlist.notifiedForDetailId,
        });
      if (
        entry?.notifiedForDetailId != null &&
        entry.notifiedForDetailId !== detailId
      ) {
        freedInvitationDetailId = entry.notifiedForDetailId;
      }

      return {
        success: true,
        message: `${profile.displayName ?? "El participante"} fue agregado a la actividad`,
      };
    });

    if (!result.success) return result;

    if (freedInvitationDetailId != null) {
      try {
        await offerFreeSeats(activity.id, freedInvitationDetailId);
      } catch (error) {
        console.error("Error offering a freed waitlist seat", error);
      }
    }

    revalidateActivityScreens(activity.festivalId, activity.id);
    revalidatePath(
      `/profiles/${profile.id}/festivals/${activity.festivalId}/activity`,
    );
    return result;
  } catch (error) {
    if (hasPgErrorCode(error, "23505")) {
      return {
        success: false,
        message: "El participante ya está inscrito en esta actividad",
      };
    }
    console.error("Error enrolling a participant as staff", error);
    return { success: false, message: "No se pudo agregar al participante" };
  }
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Best stand counts one entry per accepted stand, as its enrolment does. */
async function checkBestStandEligibility(
  tx: Tx,
  festivalId: number,
  detailId: number,
  userId: number,
): Promise<string | null> {
  const [reservation] = await tx
    .select({ standId: standReservations.standId })
    .from(reservationParticipants)
    .innerJoin(
      standReservations,
      eq(standReservations.id, reservationParticipants.reservationId),
    )
    .where(
      and(
        eq(reservationParticipants.userId, userId),
        eq(standReservations.festivalId, festivalId),
        eq(standReservations.status, "accepted"),
      ),
    )
    .limit(1);
  if (!reservation) {
    return "El participante no tiene una reserva de stand aceptada en este festival";
  }

  const [standTaken] = await tx
    .select({ userId: festivalActivityParticipants.userId })
    .from(festivalActivityParticipants)
    .innerJoin(
      reservationParticipants,
      eq(reservationParticipants.userId, festivalActivityParticipants.userId),
    )
    .innerJoin(
      standReservations,
      eq(standReservations.id, reservationParticipants.reservationId),
    )
    .where(
      and(
        eq(festivalActivityParticipants.detailsId, detailId),
        eq(standReservations.festivalId, festivalId),
        eq(standReservations.status, "accepted"),
        eq(standReservations.standId, reservation.standId),
        ne(festivalActivityParticipants.userId, userId),
      ),
    )
    .limit(1);
  return standTaken ? "Otro participante ya inscribió este stand" : null;
}

async function findParticipationWithActivity(participationId: number) {
  return db.query.festivalActivityParticipants.findFirst({
    where: eq(festivalActivityParticipants.id, participationId),
    with: { activityDetail: { with: { festivalActivity: true } } },
  });
}

type LoadedParticipation =
  | { error: string }
  | {
      participation: NonNullable<
        Awaited<ReturnType<typeof findParticipationWithActivity>>
      >;
      activity: NonNullable<
        Awaited<ReturnType<typeof findParticipationWithActivity>>
      >["activityDetail"]["festivalActivity"];
    };

/** An active participation with its activity, or an error to show staff. */
async function loadEditableParticipation(
  participationId: number,
): Promise<LoadedParticipation> {
  if (!Number.isInteger(participationId)) {
    return { error: "Inscripción no encontrada" } as const;
  }
  const participation = await findParticipationWithActivity(participationId);
  if (!participation) return { error: "Inscripción no encontrada" };
  if (participation.removedAt) {
    return {
      error:
        "El participante fue removido. Restauralo antes de editar su prueba.",
    } as const;
  }
  return {
    participation,
    activity: participation.activityDetail.festivalActivity,
  } as const;
}

const textProofSchema = z.object({
  promoHighlight: z
    .string()
    .trim()
    .max(20, "El destacado no puede superar los 20 caracteres")
    .optional(),
  promoDescription: z
    .string()
    .trim()
    .min(1, "Debes indicar el detalle de la promoción")
    .max(30, "La promoción no puede superar los 30 caracteres"),
  promoConditions: z
    .string()
    .trim()
    .max(80, "Las condiciones no pueden superar los 80 caracteres")
    .optional(),
});

export type AdminTextProofInput = z.input<typeof textProofSchema>;

/**
 * Adds or edits a participant's text proof on staff's behalf, after the
 * upload deadline too. Staff wrote or checked the text, so it is saved
 * approved.
 */
export async function adminSaveParticipantTextProof(
  participationId: number,
  input: AdminTextProofInput,
): Promise<ActionResult> {
  if (!(await requireAdminOrFestivalAdmin())) return NO_PERMISSION;

  const parsed = textProofSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Datos inválidos",
    };
  }

  try {
    const loaded = await loadEditableParticipation(participationId);
    if ("error" in loaded) return { success: false, message: loaded.error };
    const { activity } = loaded;

    if (activity.proofType !== "text" && activity.proofType !== "both") {
      return {
        success: false,
        message: "Esta actividad no admite prueba por texto",
      };
    }

    const values = {
      promoHighlight: parsed.data.promoHighlight || null,
      promoDescription: parsed.data.promoDescription,
      promoConditions: parsed.data.promoConditions || null,
      proofStatus: "approved" as const,
      adminFeedback: null,
      updatedAt: new Date(),
    };

    // Text proofs are the participation's proof rows without an image.
    const existing = await db.query.festivalActivityParticipantProofs.findFirst(
      {
        where: and(
          eq(
            festivalActivityParticipantProofs.participationId,
            participationId,
          ),
          isNull(festivalActivityParticipantProofs.imageUrl),
        ),
      },
    );

    if (existing) {
      await db
        .update(festivalActivityParticipantProofs)
        .set(values)
        .where(eq(festivalActivityParticipantProofs.id, existing.id));
    } else {
      await db
        .insert(festivalActivityParticipantProofs)
        .values({ participationId, ...values });
    }

    revalidateActivityScreens(activity.festivalId, activity.id);
    return {
      success: true,
      message: existing ? "Promoción actualizada" : "Promoción agregada",
    };
  } catch (error) {
    console.error("Error saving a text proof as staff", error);
    return { success: false, message: "No se pudo guardar la promoción" };
  }
}

/**
 * Adds images to a participant's proof on staff's behalf, after the upload
 * deadline too. Each image must come from the proof upload route with the
 * receipt it signed for the calling staff member. Saved approved.
 */
export async function adminAddParticipantImageProofs(
  participationId: number,
  uploads: SignedActivityProofUpload[],
): Promise<ActionResult> {
  const staff = await requireAdminOrFestivalAdmin();
  if (!staff) return NO_PERMISSION;

  const uploadList = Array.isArray(uploads) ? uploads : [];
  if (uploadList.length === 0 || uploadList.length > 10) {
    return { success: false, message: "Subí al menos una imagen" };
  }
  const urls: string[] = [];
  for (const upload of uploadList) {
    const imageUrl = upload?.imageUrl;
    if (
      typeof imageUrl !== "string" ||
      !verifyUploadReceipt({
        route: "festivalActivityParticipantProof",
        uploaderId: staff.clerkId,
        imageUrl,
        receipt: upload?.receipt,
      })
    ) {
      return {
        success: false,
        message: "No pudimos verificar la imagen. Subila de nuevo.",
      };
    }
    urls.push(imageUrl);
  }

  try {
    const loaded = await loadEditableParticipation(participationId);
    if ("error" in loaded) return { success: false, message: loaded.error };
    const { activity } = loaded;

    if (activity.proofType !== "image" && activity.proofType !== "both") {
      return {
        success: false,
        message: "Esta actividad no admite prueba por imagen",
      };
    }

    await db.insert(festivalActivityParticipantProofs).values(
      urls.map((imageUrl) => ({
        participationId,
        imageUrl,
        proofStatus: "approved" as const,
      })),
    );

    revalidateActivityScreens(activity.festivalId, activity.id);
    return {
      success: true,
      message:
        urls.length === 1
          ? "Imagen agregada"
          : `${urls.length} imágenes agregadas`,
    };
  } catch (error) {
    console.error("Error adding image proofs as staff", error);
    return { success: false, message: "No se pudo guardar la imagen" };
  }
}

/**
 * Deletes one of a participant's proof images on staff's behalf, whatever its
 * review status, and queues the file's removal from storage.
 */
export async function adminDeleteParticipantImageProof(
  proofId: number,
): Promise<ActionResult> {
  if (!(await requireAdminOrFestivalAdmin())) return NO_PERMISSION;
  if (!Number.isInteger(proofId)) {
    return { success: false, message: "Imagen no encontrada" };
  }

  try {
    const proof = await db.query.festivalActivityParticipantProofs.findFirst({
      where: eq(festivalActivityParticipantProofs.id, proofId),
    });
    if (!proof?.imageUrl) {
      return { success: false, message: "Imagen no encontrada" };
    }
    const loaded = await loadEditableParticipation(proof.participationId);
    if ("error" in loaded) return { success: false, message: loaded.error };
    const { activity } = loaded;
    const imageUrl = proof.imageUrl;

    let cleanupJobId: number | undefined;
    await db.transaction(async (tx) => {
      const deleted = await tx
        .delete(festivalActivityParticipantProofs)
        .where(eq(festivalActivityParticipantProofs.id, proofId))
        .returning({ id: festivalActivityParticipantProofs.id });
      if (deleted.length === 0) return;
      const job = await enqueueStorageCleanupJob(
        {
          entityType: "activity_proof",
          entityId: proof.participationId,
          fileUrl: imageUrl,
        },
        tx,
      );
      cleanupJobId = job.id;
    });

    if (cleanupJobId !== undefined) {
      const jobId = cleanupJobId;
      after(async () => {
        try {
          await attemptStorageCleanupJob(jobId, {
            proofId,
            activityParticipationId: proof.participationId,
          });
        } catch (error) {
          console.error("Immediate storage cleanup attempt failed", {
            cleanupJobId: jobId,
            proofId,
            error,
          });
        }
      });
    }

    revalidateActivityScreens(activity.festivalId, activity.id);
    return { success: true, message: "Imagen eliminada" };
  } catch (error) {
    console.error("Error deleting an image proof as staff", error);
    return { success: false, message: "No se pudo eliminar la imagen" };
  }
}
