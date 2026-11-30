"use server";

import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { db } from "@/db";
import {
  merchCollectionProducts,
  merchCollections,
  productCategories,
  products,
} from "@/db/schema";
import { getCurrentUserProfile } from "@/app/lib/users/helpers";
import {
  categoryProductOrderSchema,
  collectionProductOrderSchema,
  type CategoryProductOrderInput,
  type CollectionProductOrderInput,
  type ProductOrderResult,
} from "./ordering-definitions";

const NO_PERMISSION: ProductOrderResult = {
  success: false,
  message: "No tenés permisos para ordenar los productos de la tienda.",
};
const INVALID: ProductOrderResult = {
  success: false,
  message: "El orden enviado no es válido.",
};
// Someone added, removed or moved a product meanwhile: the grid on screen is
// not the set being ordered, and saving it would place products blindly.
const STALE: ProductOrderResult = {
  success: false,
  message: "Los productos cambiaron. Recargá la página y probá de nuevo.",
  stale: true,
};
const FAILED: ProductOrderResult = {
  success: false,
  message: "No se pudo guardar el orden.",
};
const SAVED: ProductOrderResult = { success: true, message: "Orden guardado." };

async function isAdmin() {
  const profile = await getCurrentUserProfile();
  return profile?.role === "admin";
}

function revalidateOrderSurfaces() {
  revalidatePath("/(site)/(routes)/(storefront)", "layout");
  revalidatePath("/(site)/dashboard/store", "layout");
}

function isSameSet(orderedIds: number[], currentIds: number[]) {
  const known = new Set(currentIds);
  return (
    new Set(orderedIds).size === orderedIds.length &&
    orderedIds.length === known.size &&
    orderedIds.every((id) => known.has(id))
  );
}

/** `(id, position)` rows for positions 0..n-1, as one VALUES list. */
function positionRows(orderedIds: number[]) {
  return sql.join(
    orderedIds.map(
      (id, position) => sql`(${id}::integer, ${position}::integer)`,
    ),
    sql`, `,
  );
}

/**
 * Orders the products of one product category, or the uncategorised products
 * of a store section when `productCategoryId` is null.
 */
export async function saveCategoryProductOrder(
  input: CategoryProductOrderInput,
): Promise<ProductOrderResult> {
  if (!(await isAdmin())) return NO_PERMISSION;

  const parsed = categoryProductOrderSchema.safeParse(input);
  if (!parsed.success) return INVALID;
  const { storeCategory, productCategoryId, orderedIds } = parsed.data;

  try {
    const stale = await db.transaction(async (tx) => {
      if (productCategoryId !== null) {
        const [category] = await tx
          .select({ id: productCategories.id })
          .from(productCategories)
          .where(
            and(
              eq(productCategories.id, productCategoryId),
              eq(productCategories.storeCategory, storeCategory),
            ),
          );
        if (!category) return true;
      }
      // Locked in id order, the order checkout locks products in.
      const current = await tx
        .select({ id: products.id })
        .from(products)
        .where(
          and(
            eq(products.storeCategory, storeCategory),
            productCategoryId === null
              ? isNull(products.productCategoryId)
              : eq(products.productCategoryId, productCategoryId),
          ),
        )
        .orderBy(asc(products.id))
        .for("update");
      if (
        !isSameSet(
          orderedIds,
          current.map((product) => product.id),
        )
      )
        return true;

      // `updated_at` stays put: a position is not an edit of the product, and
      // the admin list sorts by it.
      await tx.execute(sql`
        UPDATE ${products} SET "sort_order" = v.position
        FROM (VALUES ${positionRows(orderedIds)}) AS v(id, position)
        WHERE ${products.id} = v.id
      `);
      return false;
    });
    if (stale) return STALE;
    revalidateOrderSurfaces();
    return SAVED;
  } catch (error) {
    console.error("[saveCategoryProductOrder]", error);
    return FAILED;
  }
}

/** Orders the products of one merch collection, on that collection's page. */
export async function saveCollectionProductOrder(
  input: CollectionProductOrderInput,
): Promise<ProductOrderResult> {
  if (!(await isAdmin())) return NO_PERMISSION;

  const parsed = collectionProductOrderSchema.safeParse(input);
  if (!parsed.success) return INVALID;
  const { collectionId, orderedIds } = parsed.data;

  try {
    const stale = await db.transaction(async (tx) => {
      const [collection] = await tx
        .select({ id: merchCollections.id })
        .from(merchCollections)
        .where(eq(merchCollections.id, collectionId));
      if (!collection) return true;

      const current = await tx
        .select({ productId: merchCollectionProducts.productId })
        .from(merchCollectionProducts)
        .where(eq(merchCollectionProducts.collectionId, collectionId))
        .orderBy(asc(merchCollectionProducts.productId))
        .for("update");
      if (
        !isSameSet(
          orderedIds,
          current.map((row) => row.productId),
        )
      )
        return true;

      await tx.execute(sql`
        UPDATE ${merchCollectionProducts} SET "sort_order" = v.position
        FROM (VALUES ${positionRows(orderedIds)}) AS v(id, position)
        WHERE ${merchCollectionProducts.collectionId} = ${collectionId}
          AND ${merchCollectionProducts.productId} = v.id
      `);
      return false;
    });
    if (stale) return STALE;
    revalidateOrderSurfaces();
    return SAVED;
  } catch (error) {
    console.error("[saveCollectionProductOrder]", error);
    return FAILED;
  }
}
