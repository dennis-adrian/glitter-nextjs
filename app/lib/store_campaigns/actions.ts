"use server";

import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { db } from "@/db";
import {
  productCategories,
  storeCampaignBanners,
  storeCampaignProducts,
  storeCampaigns,
} from "@/db/schema";
import { isUniqueViolationOn } from "@/app/lib/errors/postgres";
import { parseStoreDateTimeLocal } from "@/app/lib/schedule-time";
import { getCurrentUserProfile } from "@/app/lib/users/helpers";
import { campaignInputSchema, type CampaignInput } from "./schema";

type ActionResult = { success: boolean; message: string };

const NO_PERMISSION: ActionResult = {
  success: false,
  message: "No tenés permisos para administrar las campañas.",
};

async function isAdmin() {
  const profile = await getCurrentUserProfile();
  return profile?.role === "admin";
}

function revalidateCampaignSurfaces() {
  revalidatePath("/(site)/(routes)/(storefront)", "layout");
  revalidatePath("/(site)/dashboard/store", "layout");
}

/** Saves the campaign and replaces its banners with the ones sent. */
export async function saveCampaign(
  input: CampaignInput,
): Promise<ActionResult & { campaignId?: number }> {
  if (!(await isAdmin())) return NO_PERMISSION;

  const parsed = campaignInputSchema.safeParse(input);
  if (!parsed.success)
    return { success: false, message: parsed.error.issues[0].message };
  const { id, banners, ...data } = parsed.data;
  const values = {
    name: data.name,
    slug: data.slug,
    // The schema already read both as La Paz wall time.
    startsAt: parseStoreDateTimeLocal(data.startsAt)!,
    endsAt: parseStoreDateTimeLocal(data.endsAt)!,
    isEnabled: data.isEnabled,
    announcementText: data.announcementText || null,
    updatedAt: new Date(),
  };

  try {
    const outcome = await db.transaction(async (tx) => {
      // Categories before the campaign's rows, as every writer that takes a
      // category does.
      const categoryIds = banners
        .map((banner) => banner.productCategoryId)
        .filter((categoryId): categoryId is number => categoryId !== null);
      if (categoryIds.length) {
        const found = await tx
          .select({ id: productCategories.id })
          .from(productCategories)
          .where(
            and(
              inArray(productCategories.id, categoryIds),
              eq(productCategories.storeCategory, "merch"),
            ),
          )
          .for("share");
        if (found.length !== categoryIds.length) return "category" as const;
      }

      const [saved] =
        id === undefined
          ? await tx
              .insert(storeCampaigns)
              .values(values)
              .returning({ id: storeCampaigns.id })
          : await tx
              .update(storeCampaigns)
              .set(values)
              .where(eq(storeCampaigns.id, id))
              .returning({ id: storeCampaigns.id });
      if (!saved) return "missing" as const;

      await tx
        .delete(storeCampaignBanners)
        .where(eq(storeCampaignBanners.campaignId, saved.id));
      if (banners.length)
        await tx.insert(storeCampaignBanners).values(
          banners.map((banner) => ({
            campaignId: saved.id,
            productCategoryId: banner.productCategoryId,
            title: banner.title,
            subtitle: banner.subtitle || null,
            imageUrl: banner.imageUrl || null,
            // A phone image belongs to the main one.
            mobileImageUrl: banner.imageUrl
              ? banner.mobileImageUrl || null
              : null,
            textTone: banner.textTone,
            backgroundColor: banner.backgroundColor.toLowerCase() || null,
            textColor: banner.textColor.toLowerCase() || null,
          })),
        );
      return saved.id;
    });
    if (outcome === "missing")
      return { success: false, message: "La campaña ya no existe." };
    if (outcome === "category")
      return {
        success: false,
        message:
          "Una de las categorías con banner ya no existe. Recargá la página y revisá los banners.",
      };
    revalidateCampaignSurfaces();
    return {
      success: true,
      message: id === undefined ? "Campaña creada." : "Campaña guardada.",
      campaignId: outcome,
    };
  } catch (error) {
    if (
      isUniqueViolationOn(
        error,
        (constraint) => constraint === "store_campaigns_slug_unique",
      )
    )
      return { success: false, message: "Ya hay una campaña con esa URL." };
    console.error("[saveCampaign]", error);
    return { success: false, message: "No se pudo guardar la campaña." };
  }
}

/** Its products stay in the store with their prices; only the grouping goes. */
export async function deleteCampaign(id: number): Promise<ActionResult> {
  if (!(await isAdmin())) return NO_PERMISSION;
  if (!Number.isInteger(id) || id <= 0)
    return { success: false, message: "Campaña inválida." };

  try {
    const deleted = await db
      .delete(storeCampaigns)
      .where(eq(storeCampaigns.id, id))
      .returning({ id: storeCampaigns.id });
    if (deleted.length === 0)
      return { success: false, message: "La campaña ya no existe." };
    revalidateCampaignSurfaces();
    return { success: true, message: "Campaña eliminada." };
  } catch (error) {
    console.error("[deleteCampaign]", error);
    return { success: false, message: "No se pudo eliminar la campaña." };
  }
}

export async function removeCampaignProduct(
  campaignId: number,
  productId: number,
): Promise<ActionResult> {
  if (!(await isAdmin())) return NO_PERMISSION;
  if (
    !Number.isInteger(campaignId) ||
    campaignId <= 0 ||
    !Number.isInteger(productId) ||
    productId <= 0
  )
    return { success: false, message: "Producto inválido." };

  try {
    await db
      .delete(storeCampaignProducts)
      .where(
        and(
          eq(storeCampaignProducts.campaignId, campaignId),
          eq(storeCampaignProducts.productId, productId),
        ),
      );
    revalidateCampaignSurfaces();
    return { success: true, message: "Producto quitado de la campaña." };
  } catch (error) {
    console.error("[removeCampaignProduct]", error);
    return { success: false, message: "No se pudo quitar el producto." };
  }
}
