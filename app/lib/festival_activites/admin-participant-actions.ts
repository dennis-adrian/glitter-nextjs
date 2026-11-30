"use server";

import {
  and,
  asc,
  count,
  eq,
  gt,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import React from "react";
import { z } from "zod";

import ActivityAdminEnrollmentEmail from "@/app/emails/activity-admin-enrollment";
import ActivityProofUpdatedByStaffEmail from "@/app/emails/activity-proof-updated-by-staff";

import type { SignedActivityProofUpload } from "@/app/lib/festival_activites/definitions";
import { getMaterialConfig } from "@/app/lib/festival_activites/helpers";
import {
  countVariantSeats,
  isActiveInActivity,
  eligibleWaitlistEntries,
  isActivityVisible,
  isProofImageInUse,
  isProofImageQueuedForDeletion,
  lockParticipation,
  lockProfileInActivity,
  lockProofImageUrls,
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
import { sendEmail } from "@/app/vendors/resend";
import { assertSent } from "@/app/vendors/resend-result";
import { db } from "@/db";
import {
  festivalActivities,
  festivalActivityDetails,
  festivals,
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

type ActionResult = {
  success: boolean;
  message: string;
  /** The participant was due an email that could not be sent. */
  emailFailed?: boolean;
};

const NO_PERMISSION: ActionResult = {
  success: false,
  message: "No tienes permisos para realizar esta acción",
};

/**
 * Emails the participant from the team's address. The change is already
 * committed, so a failure is logged and reported, never thrown.
 */
async function emailParticipant(
  to: string,
  subject: string,
  react: React.ReactElement,
): Promise<boolean> {
  try {
    const result = await sendEmail({
      to: [to],
      from: "Equipo Glitter <equipo@productoraglitter.com>",
      subject,
      react,
    });
    assertSent(result);
    return true;
  } catch (error) {
    console.error("Error emailing an activity participant", error);
    return false;
  }
}

async function fetchFestivalForEmail(festivalId: number) {
  return db.query.festivals.findFirst({
    where: eq(festivals.id, festivalId),
    columns: { name: true, festivalType: true },
  });
}

function withEmailOutcome(result: ActionResult, sent: boolean): ActionResult {
  return sent
    ? result
    : {
        ...result,
        emailFailed: true,
        message: `${result.message}, pero no se pudo enviar el correo al participante`,
      };
}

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
  // Long enough for any email address (RFC 5321 caps them at 254).
  query: z.string().trim().min(2).max(254),
});

/** Participant profiles matching a name or email, for staff to enrol. */
export async function searchActivityEnrollmentCandidates(
  activityId: number,
  query: string,
): Promise<ActivityEnrollmentCandidate[]> {
  if (!(await requireAdminOrFestivalAdmin())) return [];
  const parsed = searchSchema.safeParse({ activityId, query });
  if (!parsed.success) return [];

  // The query is matched literally: `_` and `%` are common in emails.
  const pattern = `%${parsed.data.query.replace(/[\\%_]/g, "\\$&")}%`;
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
          // "Ana Pérez" finds Ana Pérez whatever her display name is.
          ilike(
            sql`concat_ws(' ', ${users.firstName}, ${users.lastName})`,
            pattern,
          ),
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
    let offerSeatToWaitlist = false;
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
      if (!(await isActivityVisible(tx, activity.id))) {
        return {
          success: false,
          message:
            "La actividad es un borrador. Publicala antes de agregar participantes.",
        };
      }
      // Read now, not from before the locks: staff may have just turned the
      // waitlist on or off.
      const [settings] = await tx
        .select({
          waitlistWindowMinutes: festivalActivities.waitlistWindowMinutes,
          type: festivalActivities.type,
        })
        .from(festivalActivities)
        .where(eq(festivalActivities.id, activity.id));

      await lockProfileInActivity(tx, activity.id, profile.id);
      // The profile as it is now, held until the commit: staff may have
      // changed its status or category since it was read above.
      const [current] = await tx
        .select({
          role: users.role,
          status: users.status,
          category: users.category,
        })
        .from(users)
        .where(eq(users.id, profile.id))
        .for("share");
      if (!current || current.role !== "user") {
        return { success: false, message: "Participante no encontrado" };
      }
      if (current.status !== "verified") {
        return {
          success: false,
          message: "El perfil del participante debe estar verificado",
        };
      }
      // Best stand variants are one per category, as its own enrolment picks
      // them: one with no category takes nobody.
      const exactCategory = settings?.type === "best_stand";
      if (
        (variant.category !== null || exactCategory) &&
        variant.category !== current.category
      ) {
        return {
          success: false,
          message:
            "La categoría del participante no coincide con la de esta variante",
        };
      }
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

      if (settings?.type === "best_stand") {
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

        // A free seat goes to the waitlist first, as with self-enrolment:
        // unless the profile holds an invitation to this variant, every
        // eligible waiter ahead of it must still find a seat.
        if (settings?.waitlistWindowMinutes) {
          const [invitation] = await tx
            .select({ id: festivalActivityWaitlist.id })
            .from(festivalActivityWaitlist)
            .where(
              and(
                eq(festivalActivityWaitlist.activityId, activity.id),
                eq(festivalActivityWaitlist.userId, profile.id),
                isNotNull(festivalActivityWaitlist.notifiedAt),
                eq(festivalActivityWaitlist.notifiedForDetailId, detailId),
                gt(festivalActivityWaitlist.expiresAt, new Date()),
              ),
            )
            .limit(1)
            .for("update");

          if (!invitation) {
            // Locked, so the position cannot change while it decides; with
            // no entry, every eligible waiter counts as ahead.
            const [ownEntry] = await tx
              .select({ position: festivalActivityWaitlist.position })
              .from(festivalActivityWaitlist)
              .where(
                and(
                  eq(festivalActivityWaitlist.activityId, activity.id),
                  eq(festivalActivityWaitlist.userId, profile.id),
                ),
              )
              .for("update");
            const [{ aheadCount }] = await tx
              .select({ aheadCount: count() })
              .from(festivalActivityWaitlist)
              .innerJoin(users, eq(users.id, festivalActivityWaitlist.userId))
              .where(
                and(
                  eligibleWaitlistEntries(activity.id, variant.category, {
                    exceptUserId: profile.id,
                  }),
                  ownEntry
                    ? lt(festivalActivityWaitlist.position, ownEntry.position)
                    : undefined,
                ),
              );

            if (
              activeCount + reservedCount + aheadCount >=
              variant.participationLimit
            ) {
              // Nothing else may offer that seat, so invite the first
              // waiter once this commits.
              offerSeatToWaitlist = aheadCount > 0;
              return {
                success: false,
                message:
                  "Hay personas en la lista de espera con prioridad para los cupos libres. Invitalas desde la lista de espera, o aumentá el límite para agregar a alguien más.",
              };
            }
          }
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

    if (!result.success) {
      if (offerSeatToWaitlist) {
        try {
          await offerFreeSeats(activity.id, detailId);
        } catch (error) {
          console.error("Error offering a seat to the waitlist", error);
        }
      }
      return result;
    }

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

    const sent = await sendEnrollmentEmail(profile, activity, detailId);
    return withEmailOutcome(result, sent);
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

async function sendEnrollmentEmail(
  profile: typeof users.$inferSelect,
  activity: typeof festivalActivities.$inferSelect,
  detailId: number,
): Promise<boolean> {
  try {
    // The address as it is now, in case it changed since the profile was read.
    const [festival, recipient] = await Promise.all([
      fetchFestivalForEmail(activity.festivalId),
      db.query.users.findFirst({ where: eq(users.id, profile.id) }),
    ]);
    if (!festival || !recipient) return false;
    // Named as the dashboard names it, only when there is more than one.
    const variants = await db
      .select({
        id: festivalActivityDetails.id,
        description: festivalActivityDetails.description,
      })
      .from(festivalActivityDetails)
      .where(eq(festivalActivityDetails.activityId, activity.id))
      .orderBy(asc(festivalActivityDetails.id));
    const index = variants.findIndex((variant) => variant.id === detailId);
    const variantLabel =
      variants.length > 1 && index >= 0
        ? `Variante ${index + 1}${variants[index].description ? ` — ${variants[index].description}` : ""}`
        : null;

    return await emailParticipant(
      recipient.email,
      `Te inscribimos en la actividad - ${activity.name}`,
      React.createElement(ActivityAdminEnrollmentEmail, {
        profile: recipient,
        festivalId: activity.festivalId,
        activityId: activity.id,
        activityName: activity.name,
        festivalName: festival.name,
        festivalType: festival.festivalType,
        variantLabel,
        uploadTarget: activity.proofType
          ? getMaterialConfig(activity.type).uploadTarget
          : null,
        // Staff often enrol people after the deadline: no stale reminder.
        proofUploadLimitDate:
          activity.proofUploadLimitDate &&
          activity.proofUploadLimitDate.getTime() > Date.now()
            ? activity.proofUploadLimitDate
            : null,
      }),
    );
  } catch (error) {
    console.error("Error preparing the staff enrolment email", error);
    return false;
  }
}

const IMAGE_MATERIAL = {
  label: "imagen",
  article: "la",
  pastParticiple: "aprobada",
} as const;

/** Tells the participant staff added or edited their proof, when asked to. */
async function sendProofUpdatedEmail(
  participation: { userId: number },
  activity: typeof festivalActivities.$inferSelect,
  details: Pick<
    React.ComponentProps<typeof ActivityProofUpdatedByStaffEmail>,
    "change" | "promo" | "imageCount"
  >,
): Promise<boolean> {
  try {
    const [profile, festival] = await Promise.all([
      db.query.users.findFirst({ where: eq(users.id, participation.userId) }),
      fetchFestivalForEmail(activity.festivalId),
    ]);
    if (!profile || !festival) return false;
    // An activity that takes text and images (the coupon book) names its
    // material after the text ("promoción"); its images are named as such.
    const material =
      details.imageCount && activity.proofType === "both"
        ? IMAGE_MATERIAL
        : getMaterialConfig(activity.type);
    const verb = details.change === "added" ? "agregó" : "actualizó";

    return await emailParticipant(
      profile.email,
      `El equipo ${verb} tu ${material.label} - ${activity.name}`,
      React.createElement(ActivityProofUpdatedByStaffEmail, {
        profile,
        festivalId: activity.festivalId,
        activityId: activity.id,
        activityName: activity.name,
        festivalName: festival.name,
        festivalType: festival.festivalType,
        materialLabel: material.label,
        materialArticle: material.article,
        materialPastParticiple: material.pastParticiple,
        ...details,
      }),
    );
  } catch (error) {
    console.error("Error preparing the staff proof update email", error);
    return false;
  }
}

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

/** A write refused under its locks; the message is shown to staff as is. */
class ActionRefusedError extends Error {}

/**
 * The activity's proof type as it is now, read inside the write: staff may
 * have changed what the activity accepts since it was read above.
 */
async function assertProofTypeAccepts(
  tx: Tx,
  activityId: number,
  kind: "text" | "image",
) {
  const [row] = await tx
    .select({ proofType: festivalActivities.proofType })
    .from(festivalActivities)
    .where(eq(festivalActivities.id, activityId));
  const proofType = row?.proofType ?? null;
  if (proofType !== kind && proofType !== "both") {
    throw new ActionRefusedError(
      kind === "text"
        ? "Esta actividad no admite prueba por texto"
        : "Esta actividad no admite prueba por imagen",
    );
  }
}

/** The participation was removed (or deleted) while staff edited it. */
class ParticipationChangedError extends Error {
  constructor() {
    super(
      "El participante fue removido. Restauralo antes de editar su prueba.",
    );
  }
}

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

export type AdminProofOptions = {
  /** Email the participant about the change. */
  notifyParticipant?: boolean;
};

/**
 * Adds or edits a participant's text proof on staff's behalf, after the
 * upload deadline too. Staff wrote or checked the text, so it is saved
 * approved.
 */
export async function adminSaveParticipantTextProof(
  participationId: number,
  input: AdminTextProofInput,
  options: AdminProofOptions = {},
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
    const { activity, participation } = loaded;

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

    // Under the participation's lock, shared with the participant's own
    // save, so two first saves cannot each insert a text proof.
    const existing = await db.transaction(async (tx) => {
      if ((await lockParticipation(tx, participationId)) !== "active") {
        throw new ParticipationChangedError();
      }
      await assertProofTypeAccepts(tx, activity.id, "text");
      // Text proofs are the participation's proof rows without an image.
      const [found] = await tx
        .select({ id: festivalActivityParticipantProofs.id })
        .from(festivalActivityParticipantProofs)
        .where(
          and(
            eq(
              festivalActivityParticipantProofs.participationId,
              participationId,
            ),
            isNull(festivalActivityParticipantProofs.imageUrl),
          ),
        )
        .limit(1);

      if (found) {
        await tx
          .update(festivalActivityParticipantProofs)
          .set(values)
          .where(eq(festivalActivityParticipantProofs.id, found.id));
      } else {
        await tx
          .insert(festivalActivityParticipantProofs)
          .values({ participationId, ...values });
      }
      return found ?? null;
    });

    revalidateActivityScreens(activity.festivalId, activity.id);
    const result: ActionResult = {
      success: true,
      message: existing ? "Promoción actualizada" : "Promoción agregada",
    };
    if (!options.notifyParticipant) return result;
    const sent = await sendProofUpdatedEmail(participation, activity, {
      change: existing ? "updated" : "added",
      promo: {
        highlight: values.promoHighlight,
        description: values.promoDescription,
        conditions: values.promoConditions,
      },
    });
    return withEmailOutcome(result, sent);
  } catch (error) {
    if (
      error instanceof ParticipationChangedError ||
      error instanceof ActionRefusedError
    ) {
      return { success: false, message: error.message };
    }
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
  options: AdminProofOptions = {},
): Promise<ActionResult> {
  const staff = await requireAdminOrFestivalAdmin();
  if (!staff) return NO_PERMISSION;

  const uploadList = Array.isArray(uploads) ? uploads : [];
  if (uploadList.length === 0) {
    return { success: false, message: "Subí al menos una imagen" };
  }
  if (uploadList.length > 10) {
    return {
      success: false,
      message: "Podés subir hasta 10 imágenes a la vez",
    };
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
  if (new Set(urls).size !== urls.length) {
    return { success: false, message: "Subiste la misma imagen dos veces" };
  }

  try {
    const loaded = await loadEditableParticipation(participationId);
    if ("error" in loaded) return { success: false, message: loaded.error };
    const { activity, participation } = loaded;

    if (activity.proofType !== "image" && activity.proofType !== "both") {
      return {
        success: false,
        message: "Esta actividad no admite prueba por imagen",
      };
    }

    const outcome = await db.transaction(async (tx) => {
      if ((await lockParticipation(tx, participationId)) !== "active") {
        throw new ParticipationChangedError();
      }
      // One stored file per proof row: deleting a row deletes its file. The
      // URL locks, shared with every proof image writer and deleter, keep a
      // replayed receipt from sharing a file another proof shows or bringing
      // back one already queued for deletion.
      await assertProofTypeAccepts(tx, activity.id, "image");
      await lockProofImageUrls(tx, urls);
      if (await isProofImageQueuedForDeletion(tx, urls)) {
        return { reused: true as const };
      }
      const attached = await tx
        .select({
          participationId: festivalActivityParticipantProofs.participationId,
          imageUrl: festivalActivityParticipantProofs.imageUrl,
        })
        .from(festivalActivityParticipantProofs)
        .where(inArray(festivalActivityParticipantProofs.imageUrl, urls));
      if (attached.length > 0) {
        // A retry of this very batch whose first answer was lost: it is
        // saved already, so nothing is written and nobody is emailed again.
        const alreadySaved =
          attached.every((row) => row.participationId === participationId) &&
          new Set(attached.map((row) => row.imageUrl)).size === urls.length;
        return alreadySaved
          ? { alreadySaved: true as const }
          : { reused: true as const };
      }

      const [hadImage] = await tx
        .select({ id: festivalActivityParticipantProofs.id })
        .from(festivalActivityParticipantProofs)
        .where(
          and(
            eq(
              festivalActivityParticipantProofs.participationId,
              participationId,
            ),
            isNotNull(festivalActivityParticipantProofs.imageUrl),
          ),
        )
        .limit(1);

      await tx.insert(festivalActivityParticipantProofs).values(
        urls.map((imageUrl) => ({
          participationId,
          imageUrl,
          proofStatus: "approved" as const,
        })),
      );
      return { reused: false as const, hadImage: hadImage != null };
    });
    if ("alreadySaved" in outcome) {
      revalidateActivityScreens(activity.festivalId, activity.id);
      return { success: true, message: "Las imágenes ya estaban guardadas" };
    }
    if (outcome.reused) {
      return {
        success: false,
        message: "Esa imagen ya se usó en otra prueba. Subila de nuevo.",
      };
    }
    const hadImage = outcome.hadImage;

    revalidateActivityScreens(activity.festivalId, activity.id);
    const result: ActionResult = {
      success: true,
      message:
        urls.length === 1
          ? "Imagen agregada"
          : `${urls.length} imágenes agregadas`,
    };
    if (!options.notifyParticipant) return result;
    const sent = await sendProofUpdatedEmail(participation, activity, {
      change: hadImage ? "updated" : "added",
      imageCount: urls.length,
    });
    return withEmailOutcome(result, sent);
  } catch (error) {
    if (
      error instanceof ParticipationChangedError ||
      error instanceof ActionRefusedError
    ) {
      return { success: false, message: error.message };
    }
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
      if ((await lockParticipation(tx, proof.participationId)) !== "active") {
        throw new ParticipationChangedError();
      }
      await lockProofImageUrls(tx, [imageUrl]);
      const deleted = await tx
        .delete(festivalActivityParticipantProofs)
        .where(eq(festivalActivityParticipantProofs.id, proofId))
        .returning({ id: festivalActivityParticipantProofs.id });
      if (deleted.length === 0) return;
      // A file another proof still shows (attached before reuse was refused)
      // stays in storage.
      if (await isProofImageInUse(tx, [imageUrl])) return;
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
    if (
      error instanceof ParticipationChangedError ||
      error instanceof ActionRefusedError
    ) {
      return { success: false, message: error.message };
    }
    console.error("Error deleting an image proof as staff", error);
    return { success: false, message: "No se pudo eliminar la imagen" };
  }
}
