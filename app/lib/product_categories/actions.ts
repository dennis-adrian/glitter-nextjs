"use server";

import { and, asc, count, desc, eq, isNull, max } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { db } from "@/db";
import { productCategories, products } from "@/db/schema";
import { isUniqueViolationOn } from "@/app/lib/errors/postgres";
import { getCurrentUserProfile } from "@/app/lib/users/helpers";
import {
  MAX_PRODUCT_CATEGORIES_PER_SECTION,
  productCategoryInputSchema,
  productCategoryOrderSchema,
  type ProductCategoryInput,
  type ProductCategoryOrderInput,
} from "./schema";

type ActionResult = { success: boolean; message: string };

const NO_PERMISSION: ActionResult = {
  success: false,
  message: "No tenés permisos para administrar las categorías de productos.",
};

async function isAdmin() {
  const profile = await getCurrentUserProfile();
  return profile?.role === "admin";
}

function revalidateCategorySurfaces() {
  revalidatePath("/(site)/(routes)/(storefront)", "layout");
  revalidatePath("/(site)/dashboard/store", "layout");
}

export async function saveProductCategory(
  input: ProductCategoryInput,
): Promise<ActionResult & { categoryId?: number }> {
  if (!(await isAdmin())) return NO_PERMISSION;

  const parsed = productCategoryInputSchema.safeParse(input);
  if (!parsed.success)
    return { success: false, message: parsed.error.issues[0].message };
  const { id, ...data } = parsed.data;
  const values = {
    name: data.name,
    slug: data.slug,
    imageUrl: data.imageUrl || null,
    isVisible: data.isVisible,
    updatedAt: new Date(),
  };

  try {
    if (id === undefined) {
      // A new category goes last in its section.
      const categoryId = await db.transaction(async (tx) => {
        const [last] = await tx
          .select({
            value: max(productCategories.sortOrder),
            total: count(),
          })
          .from(productCategories)
          .where(eq(productCategories.storeCategory, data.storeCategory));
        // A reorder carries at most this many, so a longer list could never
        // be reordered.
        if ((last?.total ?? 0) >= MAX_PRODUCT_CATEGORIES_PER_SECTION)
          return null;
        const [created] = await tx
          .insert(productCategories)
          .values({
            ...values,
            storeCategory: data.storeCategory,
            sortOrder: (last?.value ?? -1) + 1,
          })
          .returning({ id: productCategories.id });
        return created.id;
      });
      if (categoryId === null)
        return {
          success: false,
          message: `Esta tienda ya tiene ${MAX_PRODUCT_CATEGORIES_PER_SECTION} categorías, el máximo. Eliminá una para crear otra.`,
        };
      revalidateCategorySurfaces();
      return { success: true, message: "Categoría creada.", categoryId };
    }

    // The section is fixed once created: its products belong to that section,
    // and moving the category would leave them filed under the other store.
    // The foreign key only matches the id, so this is the guard.
    const outcome = await db.transaction(async (tx) => {
      const [current] = await tx
        .select({ storeCategory: productCategories.storeCategory })
        .from(productCategories)
        .where(eq(productCategories.id, id))
        .for("update");
      if (!current) return "missing" as const;
      if (current.storeCategory !== data.storeCategory) return "moved" as const;
      await tx
        .update(productCategories)
        .set(values)
        .where(eq(productCategories.id, id));
      return "saved" as const;
    });
    if (outcome === "missing")
      return { success: false, message: "La categoría ya no existe." };
    if (outcome === "moved")
      return {
        success: false,
        message:
          "Una categoría no se puede mover de tienda. Creá una nueva en la otra tienda.",
      };
    revalidateCategorySurfaces();
    return {
      success: true,
      message: "Categoría guardada.",
      categoryId: id,
    };
  } catch (error) {
    if (
      isUniqueViolationOn(
        error,
        (constraint) => constraint === "product_categories_section_slug_unique",
      )
    )
      return {
        success: false,
        message: "Ya hay una categoría con esa URL en esta tienda.",
      };
    console.error("[saveProductCategory]", error);
    return { success: false, message: "No se pudo guardar la categoría." };
  }
}

/**
 * Its products stay in the store, with no category. They join the end of
 * their store's uncategorized products, in the order they had: a position
 * only means something inside one list, so the ones they held in the deleted
 * category are not carried into that one.
 */
export async function deleteProductCategory(id: number): Promise<ActionResult> {
  if (!(await isAdmin())) return NO_PERMISSION;
  if (!Number.isInteger(id) || id <= 0)
    return { success: false, message: "Categoría inválida." };

  try {
    const deleted = await db.transaction(async (tx) => {
      // The category first, then its products: every writer that needs both
      // takes them in this order.
      const [category] = await tx
        .select({ storeCategory: productCategories.storeCategory })
        .from(productCategories)
        .where(eq(productCategories.id, id))
        .for("update");
      if (!category) return false;

      // In the order the storefront showed them.
      const moving = await tx
        .select({ id: products.id })
        .from(products)
        .where(eq(products.productCategoryId, id))
        .orderBy(
          asc(products.sortOrder),
          desc(products.isFeatured),
          desc(products.createdAt),
          desc(products.id),
        )
        .for("update");
      const [last] = await tx
        .select({ value: max(products.sortOrder) })
        .from(products)
        .where(
          and(
            eq(products.storeCategory, category.storeCategory),
            isNull(products.productCategoryId),
          ),
        );
      const first = (last?.value ?? -1) + 1;

      // The foreign key clears `product_category_id` on its products.
      await tx.delete(productCategories).where(eq(productCategories.id, id));
      for (const [offset, product] of moving.entries()) {
        await tx
          .update(products)
          .set({ sortOrder: first + offset })
          .where(eq(products.id, product.id));
      }
      return true;
    });
    if (!deleted)
      return { success: false, message: "La categoría ya no existe." };
    revalidateCategorySurfaces();
    return { success: true, message: "Categoría eliminada." };
  } catch (error) {
    console.error("[deleteProductCategory]", error);
    return { success: false, message: "No se pudo eliminar la categoría." };
  }
}

export async function reorderProductCategories(
  input: ProductCategoryOrderInput,
): Promise<ActionResult> {
  if (!(await isAdmin())) return NO_PERMISSION;

  const parsed = productCategoryOrderSchema.safeParse(input);
  if (!parsed.success)
    return { success: false, message: "El orden enviado no es válido." };
  const { storeCategory, orderedIds } = parsed.data;

  try {
    const stale = await db.transaction(async (tx) => {
      const current = await tx
        .select({ id: productCategories.id })
        .from(productCategories)
        .where(eq(productCategories.storeCategory, storeCategory))
        .for("update");
      const known = new Set(current.map((category) => category.id));
      const sameSet =
        new Set(orderedIds).size === orderedIds.length &&
        orderedIds.length === known.size &&
        orderedIds.every((id) => known.has(id));
      // Someone added or removed a category meanwhile: the list on screen is
      // not the list being reordered.
      if (!sameSet) return true;

      for (const [position, id] of orderedIds.entries()) {
        await tx
          .update(productCategories)
          .set({ sortOrder: position, updatedAt: new Date() })
          .where(eq(productCategories.id, id));
      }
      return false;
    });
    if (stale)
      return {
        success: false,
        message:
          "Las categorías cambiaron. Recargá la página y probá de nuevo.",
      };
    revalidateCategorySurfaces();
    return { success: true, message: "Orden guardado." };
  } catch (error) {
    console.error("[reorderProductCategories]", error);
    return { success: false, message: "No se pudo guardar el orden." };
  }
}
