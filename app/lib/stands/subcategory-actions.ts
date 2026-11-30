"use server";

import {
  offerStandOpening,
  snapshotStands,
} from "@/app/lib/stands/stand-opening-service";
import {
  openedStands,
  type StandOpening,
} from "@/app/lib/stands/stand-openings";
import { Subcategory } from "@/app/lib/subcategories/definitions";
import { requireAdminOrFestivalAdmin } from "@/app/lib/users/helpers";
import { db } from "@/db";
import {
  festivalSectors,
  standSubcategories,
  stands,
  subcategories,
} from "@/db/schema";
import { and, eq, inArray, asc } from "drizzle-orm";

type SubcategoryEditResult = {
  success: boolean;
  message: string;
  /** Set when the edit opened reservable stands: the notice may be offered. */
  opening?: StandOpening | null;
};

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Runs a subcategory edit in one transaction and returns, from the stands'
 * state before and after it, the ones of `festivalId` it opened to more
 * participants. Only an edit that commits is reported.
 */
async function editSubcategories(
  actorUserId: number,
  standIds: number[],
  festivalId: number,
  edit: (tx: Tx) => Promise<void>,
) {
  const opened = await db.transaction(async (tx) => {
    const before = await snapshotStands(tx, standIds);
    await edit(tx);
    const after = await snapshotStands(tx, standIds);
    return openedStands(
      before,
      [...after.values()].filter((stand) => stand.festivalId === festivalId),
    );
  });
  // Committed: whatever happens to the notice cannot undo the edit.
  return offerStandOpening(festivalId, opened, actorUserId);
}
import { revalidatePath } from "next/cache";

export type StandWithSubcategories = {
  id: number;
  label: string | null;
  standNumber: number;
  standCategory: (typeof stands.$inferSelect)["standCategory"];
  festivalSectorId: number | null;
  standSubcategories: {
    id: number;
    subcategoryId: number;
    subcategory: Subcategory;
  }[];
};

export type SectorWithStandsAndSubcategories = {
  id: number;
  name: string;
  stands: StandWithSubcategories[];
};

export async function fetchFestivalSectorsForSubcategoryEditor(
  festivalId: number,
): Promise<SectorWithStandsAndSubcategories[]> {
  try {
    const sectors = await db.query.festivalSectors.findMany({
      where: eq(festivalSectors.festivalId, festivalId),
      orderBy: festivalSectors.orderInFestival,
      with: {
        stands: {
          with: {
            standSubcategories: {
              with: { subcategory: true },
            },
          },
          orderBy: stands.standNumber,
        },
      },
    });

    return sectors.map((sector) => ({
      id: sector.id,
      name: sector.name,
      stands: sector.stands
        .map((stand) => ({
          id: stand.id,
          label: stand.label,
          standNumber: stand.standNumber,
          standCategory: stand.standCategory,
          festivalSectorId: stand.festivalSectorId,
          standSubcategories: stand.standSubcategories,
        }))
        .sort(
          (a, b) =>
            a.standCategory.localeCompare(b.standCategory) ||
            a.standNumber - b.standNumber,
        ),
    }));
  } catch (error) {
    console.error("Error fetching sectors for subcategory editor", error);
    return [];
  }
}

export async function addStandSubcategory(
  standId: number,
  subcategoryId: number,
  festivalId: number,
): Promise<SubcategoryEditResult> {
  const actor = await requireAdminOrFestivalAdmin();
  if (!actor) {
    return { success: false, message: "No autorizado" };
  }

  let opening: StandOpening | null = null;
  try {
    const existing = await db.query.standSubcategories.findFirst({
      where: and(
        eq(standSubcategories.standId, standId),
        eq(standSubcategories.subcategoryId, subcategoryId),
      ),
    });

    if (existing) {
      return { success: true, message: "Ya asignada" };
    }

    opening = await editSubcategories(
      actor.id,
      [standId],
      festivalId,
      async (tx) => {
        await tx.insert(standSubcategories).values({ standId, subcategoryId });
      },
    );
  } catch (error) {
    console.error("Error adding stand subcategory", error);
    return { success: false, message: "Error al agregar la subcategoría" };
  }

  revalidatePath(`/dashboard/festivals/${festivalId}/stands/subcategories`);
  return { success: true, message: "Subcategoría asignada", opening };
}

export async function removeStandSubcategory(
  standId: number,
  subcategoryId: number,
  festivalId: number,
): Promise<SubcategoryEditResult> {
  const actor = await requireAdminOrFestivalAdmin();
  if (!actor) {
    return { success: false, message: "No autorizado" };
  }

  let opening: StandOpening | null = null;
  try {
    opening = await editSubcategories(
      actor.id,
      [standId],
      festivalId,
      async (tx) => {
        await tx
          .delete(standSubcategories)
          .where(
            and(
              eq(standSubcategories.standId, standId),
              eq(standSubcategories.subcategoryId, subcategoryId),
            ),
          );
      },
    );
  } catch (error) {
    console.error("Error removing stand subcategory", error);
    return { success: false, message: "Error al quitar la subcategoría" };
  }

  revalidatePath(`/dashboard/festivals/${festivalId}/stands/subcategories`);
  return { success: true, message: "Subcategoría removida", opening };
}

export async function setStandSubcategoriesBulk(
  standIds: number[],
  subcategoryIds: number[],
  festivalId: number,
): Promise<SubcategoryEditResult> {
  const actor = await requireAdminOrFestivalAdmin();
  if (!actor) {
    return { success: false, message: "No autorizado" };
  }

  if (standIds.length === 0) {
    return { success: false, message: "No se seleccionaron stands" };
  }

  let opening: StandOpening | null = null;
  try {
    opening = await editSubcategories(
      actor.id,
      standIds,
      festivalId,
      async (tx) => {
        await tx
          .delete(standSubcategories)
          .where(inArray(standSubcategories.standId, standIds));

        if (subcategoryIds.length > 0) {
          await tx.insert(standSubcategories).values(
            standIds.flatMap((standId) =>
              subcategoryIds.map((subcategoryId) => ({
                standId,
                subcategoryId,
              })),
            ),
          );
        }
      },
    );
  } catch (error) {
    console.error("Error setting stand subcategories in bulk", error);
    return { success: false, message: "Error al actualizar las subcategorías" };
  }

  revalidatePath(`/dashboard/festivals/${festivalId}/stands/subcategories`);
  return { success: true, message: "Subcategorías actualizadas", opening };
}

export async function fetchAllSubcategories(): Promise<Subcategory[]> {
  try {
    return await db.query.subcategories.findMany({
      orderBy: [asc(subcategories.category), asc(subcategories.label)],
    });
  } catch (error) {
    console.error("Error fetching subcategories", error);
    return [];
  }
}
