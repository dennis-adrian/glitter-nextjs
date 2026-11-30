"use server";

import { ReservationBase } from "@/app/api/reservations/definitions";
import {
  FestivalWithDates,
  FestivalWithUserRequests,
} from "@/app/lib/festivals/definitions";
import {
  offerStandOpening,
  snapshotStands,
} from "@/app/lib/stands/stand-opening-service";
import { lockFestivalRow, lockStandRows } from "@/app/lib/reservations/locks";
import { deleteStandsWithGroups } from "@/app/lib/stands/group-service";
import { guardLegacySinglePriceEdit } from "@/app/lib/stands/pricing-service";
import {
  openedStands,
  type StandOpening,
} from "@/app/lib/stands/stand-openings";
import { getCurrentUserProfile } from "@/app/lib/users/helpers";
import { db } from "@/db";
import {
  reservationParticipants,
  standReservations,
  stands,
  users,
} from "@/db/schema";
import { and, eq, inArray, not } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

const standStatusZ = z.enum([
  "available",
  "held",
  "reserved",
  "confirmed",
  "disabled",
]);

const standCategoryZ = z.enum([
  "none",
  "illustration",
  "gastronomy",
  "entrepreneurship",
  "new_artist",
]);

function normalizeStandLabelForCompare(label: string | null | undefined) {
  return label?.trim() ?? "";
}

/** Dashboard-only actions; require festival or global admin. */
async function requireFestivalOrAdmin() {
  const profile = await getCurrentUserProfile();
  if (!profile) {
    return { ok: false as const, message: "Iniciá sesión para continuar." };
  }
  if (profile.role !== "festival_admin" && profile.role !== "admin") {
    return {
      ok: false as const,
      message: "No tenés permisos para realizar esta acción.",
    };
  }
  return { ok: true as const, profile };
}

export type Participant = typeof reservationParticipants.$inferSelect & {
  user: typeof users.$inferSelect;
};
type StandReservation = typeof standReservations.$inferSelect & {
  participants: Participant[];
};
export type Stand = typeof stands.$inferSelect & {
  reservations: StandReservation[];
  festival: FestivalWithUserRequests;
};

export type StandReservationWithFestival = ReservationBase & {
  festival: FestivalWithDates;
};

export type StandBase = typeof stands.$inferSelect;

const positionSchema = z.object({
  id: z.number().int().positive(),
  positionLeft: z.number().finite(),
  positionTop: z.number().finite(),
});

export async function updateStandPositions(
  positions: { id: number; positionLeft: number; positionTop: number }[],
): Promise<{ success: boolean; message: string }> {
  const auth = await requireFestivalOrAdmin();
  if (!auth.ok) return { success: false, message: auth.message };

  try {
    const parsed = z.array(positionSchema).min(1).parse(positions);

    await db.transaction(async (tx) => {
      for (const pos of parsed) {
        await tx
          .update(stands)
          .set({
            positionLeft: pos.positionLeft,
            positionTop: pos.positionTop,
            updatedAt: new Date(),
          })
          .where(eq(stands.id, pos.id));
      }
    });

    revalidatePath("/dashboard/festivals");
    revalidatePath("/", "layout");

    return { success: true, message: "Posiciones actualizadas con éxito" };
  } catch (error) {
    console.error("Error updating stand positions", error);
    return { success: false, message: "Error al actualizar las posiciones" };
  }
}

export async function fetchStandById(
  id: number,
): Promise<StandBase | undefined | null> {
  try {
    return await db.query.stands.findFirst({
      where: eq(stands.id, id),
    });
  } catch (error) {
    console.error("Error fetching stand", error);
    return null;
  }
}

const createStandsSchema = z.object({
  sectorId: z.coerce.number().int().positive(),
  festivalId: z.coerce.number().int().positive(),
  label: z.string().min(1),
  count: z.coerce.number().int().min(1).max(100),
  startNumber: z.coerce.number().int().min(1),
  status: z
    .enum(["available", "held", "reserved", "confirmed", "disabled"])
    .default("disabled"),
  positionLeft: z.number().finite().optional(),
  positionTop: z.number().finite().optional(),
});

export async function createStands(
  input: z.infer<typeof createStandsSchema>,
): Promise<{
  success: boolean;
  message: string;
  stands: StandBase[];
  /** Set when the new stands can be reserved now: the notice may be offered. */
  opening?: StandOpening | null;
}> {
  const auth = await requireFestivalOrAdmin();
  if (!auth.ok) return { success: false, message: auth.message, stands: [] };

  try {
    const parsed = createStandsSchema.parse(input);

    const rows = Array.from({ length: parsed.count }, (_, i) => ({
      label: parsed.label,
      standNumber: parsed.startNumber + i,
      status: parsed.status,
      festivalSectorId: parsed.sectorId,
      festivalId: parsed.festivalId,
      positionLeft: parsed.positionLeft ?? 0,
      positionTop: parsed.positionTop ?? 0,
    }));

    const created = await db.insert(stands).values(rows).returning();

    revalidatePath("/dashboard/festivals");
    revalidatePath("/", "layout");

    // Committed: whatever happens to the notice cannot undo the stands.
    const opening = await offerStandOpening(
      parsed.festivalId,
      openedStands(
        new Map(),
        created.map((stand) => ({ ...stand, subcategoryIds: [] })),
      ),
      auth.profile.id,
    );

    return {
      success: true,
      opening,
      message: `${created.length} espacio${created.length !== 1 ? "s" : ""} creado${created.length !== 1 ? "s" : ""}`,
      stands: created,
    };
  } catch (error) {
    console.error("Error creating stands", error);
    return {
      success: false,
      message: "Error al crear los espacios",
      stands: [],
    };
  }
}

const updateStandSchema = z.object({
  id: z.number().int().positive(),
  label: z.string().min(1),
  standNumber: z.coerce.number().int().min(1),
  status: standStatusZ,
  price: z.number().min(0).optional(),
  standCategory: standCategoryZ.optional(),
});

export async function updateStand(
  input: z.infer<typeof updateStandSchema>,
): Promise<{
  success: boolean;
  message: string;
  stand?: StandBase;
  /** Set when the save opened a reservable stand: the notice may be offered. */
  opening?: StandOpening | null;
}> {
  const auth = await requireFestivalOrAdmin();
  if (!auth.ok) return { success: false, message: auth.message };

  try {
    const parsed = updateStandSchema.parse(input);

    const setData: Record<string, unknown> = {
      label: parsed.label,
      standNumber: parsed.standNumber,
      status: parsed.status,
      updatedAt: new Date(),
    };
    // This editor predates the individual/shared split and still sends one
    // amount. That amount is the individual price; the legacy column is kept in
    // sync so readers that have not migrated yet stay correct.
    if (parsed.price !== undefined) {
      setData.price = parsed.price;
      setData.individualPrice = parsed.price;
    }
    if (parsed.standCategory !== undefined)
      setData.standCategory = parsed.standCategory;

    const updated = await db.transaction(async (tx) => {
      const [preview] = await tx
        .select({ id: stands.id, festivalId: stands.festivalId })
        .from(stands)
        .where(eq(stands.id, parsed.id))
        .limit(1);
      if (!preview) return null;
      if (preview.festivalId != null) {
        await lockFestivalRow(tx, preview.festivalId);
      }
      await lockStandRows(tx, [preview.id]);
      if (parsed.price !== undefined) {
        const guard = await guardLegacySinglePriceEdit(
          tx,
          [preview.id],
          parsed.price,
        );
        if (!guard.ok) {
          return { blocked: true as const, message: guard.message };
        }
      }
      // Read under the stand lock: what this save changed, not a guess.
      const before = await snapshotStands(tx, [preview.id]);
      const [row] = await tx
        .update(stands)
        .set(setData)
        .where(eq(stands.id, parsed.id))
        .returning();
      if (!row) return null;
      const after = await snapshotStands(tx, [row.id]);
      return {
        blocked: false as const,
        row,
        opened: openedStands(before, [...after.values()]),
      };
    });

    if (updated?.blocked) {
      return { success: false, message: updated.message };
    }
    if (!updated) {
      return { success: false, message: "Espacio no encontrado" };
    }

    revalidatePath("/dashboard/festivals");
    revalidatePath("/", "layout");

    // Committed: whatever happens to the notice cannot undo the edit.
    const opening = await offerStandOpening(
      updated.row.festivalId,
      updated.opened,
      auth.profile.id,
    );

    return {
      success: true,
      message: "Espacio actualizado con éxito",
      stand: updated.row,
      opening,
    };
  } catch (error) {
    console.error("Error updating stand", error);
    return { success: false, message: "Error al actualizar el espacio" };
  }
}

const deleteStandsSchema = z.array(z.number().int().positive()).min(1);

export async function deleteStands(
  standIds: number[],
): Promise<{ success: boolean; message: string }> {
  const auth = await requireFestivalOrAdmin();
  if (!auth.ok) return { success: false, message: auth.message };

  try {
    const parsed = deleteStandsSchema.parse(standIds);

    const result = await deleteStandsWithGroups({ standIds: parsed });
    if (!result.ok) {
      const message =
        result.code === "HAS_RESERVATIONS"
          ? "No se pueden eliminar espacios con reservaciones"
          : result.code === "FULL_TABLE_MEMBER"
            ? `${result.fullTableStandLabels.join(" y ")} ${
                result.fullTableStandLabels.length === 1
                  ? "es mitad"
                  : "son mitades"
              } de una mesa completa. Separá la mesa desde Gestionar espacios antes de eliminarla.`
            : "Los espacios cambiaron mientras tanto. Recargá la página y probá de nuevo.";
      return { success: false, message };
    }

    revalidatePath("/dashboard/festivals");
    revalidatePath("/", "layout");

    const count = parsed.length;
    return {
      success: true,
      message: `${count} espacio${count !== 1 ? "s" : ""} eliminado${count !== 1 ? "s" : ""}`,
    };
  } catch (error) {
    console.error("Error deleting stands", error);
    return { success: false, message: "Error al eliminar los espacios" };
  }
}

const bulkUpdateStandsSchema = z.object({
  festivalId: z.coerce.number().int().positive(),
  standIds: z.array(z.coerce.number().int().positive()).min(1),
  patch: z
    .object({
      status: standStatusZ.optional(),
      label: z.string().min(1).optional(),
      price: z.coerce.number().min(0).optional(),
      standCategory: standCategoryZ.optional(),
    })
    .refine(
      (p) =>
        p.status !== undefined ||
        p.label !== undefined ||
        p.price !== undefined ||
        p.standCategory !== undefined,
      { message: "Debes indicar al menos un cambio" },
    ),
});

export async function bulkUpdateStands(
  input: z.infer<typeof bulkUpdateStandsSchema>,
): Promise<{
  success: boolean;
  message: string;
  updatedCount?: number;
  /** Set when the save opened reservable stands: the notice may be offered. */
  opening?: StandOpening | null;
}> {
  const auth = await requireFestivalOrAdmin();
  if (!auth.ok) {
    return { success: false, message: auth.message };
  }
  try {
    const parsed = bulkUpdateStandsSchema.parse(input);
    const { festivalId, standIds, patch } = parsed;

    const uniqueIds = [...new Set(standIds)];

    const setData: Record<string, unknown> = { updatedAt: new Date() };
    if (patch.status !== undefined) setData.status = patch.status;
    if (patch.label !== undefined) setData.label = patch.label;
    // Same legacy single-price shape as updateStand above.
    if (patch.price !== undefined) {
      setData.price = patch.price;
      setData.individualPrice = patch.price;
    }
    if (patch.standCategory !== undefined)
      setData.standCategory = patch.standCategory;

    const result = await db.transaction(async (tx) => {
      await lockFestivalRow(tx, festivalId);
      const locked = await lockStandRows(tx, uniqueIds);
      if (locked.length !== uniqueIds.length) {
        return {
          success: false as const,
          message: "Uno o más espacios no pertenecen a este festival.",
        };
      }

      const belonging = await tx
        .select({ id: stands.id })
        .from(stands)
        .where(
          and(eq(stands.festivalId, festivalId), inArray(stands.id, uniqueIds)),
        );
      if (belonging.length !== uniqueIds.length) {
        return {
          success: false as const,
          message: "Uno o más espacios no pertenecen a este festival.",
        };
      }

      if (patch.price !== undefined) {
        const guard = await guardLegacySinglePriceEdit(
          tx,
          uniqueIds,
          patch.price,
        );
        if (!guard.ok) {
          return { success: false as const, message: guard.message };
        }
      }

      const before = await snapshotStands(tx, uniqueIds);
      const updated = await tx
        .update(stands)
        .set(setData)
        .where(
          and(eq(stands.festivalId, festivalId), inArray(stands.id, uniqueIds)),
        )
        .returning({ id: stands.id });
      const after = await snapshotStands(
        tx,
        updated.map((row) => row.id),
      );

      return {
        success: true as const,
        updatedCount: updated.length,
        opened: openedStands(before, [...after.values()]),
      };
    });

    if (!result.success) {
      return { success: false, message: result.message };
    }

    revalidatePath("/dashboard/festivals");
    revalidatePath("/", "layout");

    // Committed: whatever happens to the notice cannot undo the edit.
    const opening = await offerStandOpening(
      festivalId,
      result.opened,
      auth.profile.id,
    );

    const n = result.updatedCount;
    return {
      success: true,
      message: `${n} espacio${n !== 1 ? "s" : ""} actualizado${n !== 1 ? "s" : ""}`,
      updatedCount: n,
      opening,
    };
  } catch (error) {
    console.error("Error in bulkUpdateStands", error);
    return { success: false, message: "Error al actualizar los espacios" };
  }
}

const renumberStandsSequentiallySchema = z.object({
  festivalId: z.coerce.number().int().positive(),
  standIds: z.array(z.coerce.number().int().positive()).min(1),
  startNumber: z.coerce.number().int().min(1),
});

export async function renumberStandsSequentially(
  input: z.infer<typeof renumberStandsSequentiallySchema>,
): Promise<{ success: boolean; message: string }> {
  const auth = await requireFestivalOrAdmin();
  if (!auth.ok) {
    return { success: false, message: auth.message };
  }
  try {
    const parsed = renumberStandsSequentiallySchema.parse(input);
    const { festivalId, standIds, startNumber } = parsed;
    const uniqueIds = [...new Set(standIds)];

    const result = await db.transaction(async (tx) => {
      const selectedRows = await tx
        .select()
        .from(stands)
        .where(
          and(eq(stands.festivalId, festivalId), inArray(stands.id, uniqueIds)),
        )
        .for("update");

      if (selectedRows.length !== uniqueIds.length) {
        return {
          success: false as const,
          message: "Uno o más espacios no pertenecen a este festival.",
        };
      }

      const sorted = [...selectedRows].sort(
        (a, b) => a.standNumber - b.standNumber || a.id - b.id,
      );

      const newAssignments = sorted.map((row, i) => ({
        id: row.id,
        label: row.label,
        standNumber: startNumber + i,
      }));

      const unselected = await tx
        .select()
        .from(stands)
        .where(
          and(
            eq(stands.festivalId, festivalId),
            not(inArray(stands.id, uniqueIds)),
          ),
        )
        .for("update");

      for (const a of newAssignments) {
        const aLabel = normalizeStandLabelForCompare(a.label);
        for (const u of unselected) {
          if (normalizeStandLabelForCompare(u.label) !== aLabel) continue;
          if (u.standNumber === a.standNumber) {
            return {
              success: false as const,
              message: `El número ${a.standNumber} ya está en uso para la etiqueta «${aLabel || "(vacía)"}» en otro espacio.`,
            };
          }
        }
      }

      for (const a of newAssignments) {
        await tx
          .update(stands)
          .set({ standNumber: a.standNumber, updatedAt: new Date() })
          .where(eq(stands.id, a.id));
      }

      return { success: true as const };
    });

    if (!result.success) {
      return { success: false, message: result.message };
    }

    revalidatePath("/dashboard/festivals");

    return { success: true, message: "Números de espacio actualizados" };
  } catch (error) {
    console.error("Error in renumberStandsSequentially", error);
    return { success: false, message: "Error al renumerar los espacios" };
  }
}
