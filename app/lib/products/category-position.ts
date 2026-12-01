import "server-only";

import { inArray } from "drizzle-orm";

import { db } from "@/db";
import { products } from "@/db/schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** `products.sort_order`'s default: where a product starts in any list. */
export const NEW_PRODUCT_POSITION = 0;

/**
 * Where a product sits on the storefront: its store section and its category
 * (null for the section's uncategorized products). `products.sort_order` is a
 * position inside that one list and means nothing in another.
 */
type Placement = {
  id: number;
  storeCategory: (typeof products.$inferSelect)["storeCategory"];
  productCategoryId: number | null;
};

const listKey = (placement: Omit<Placement, "id">) =>
  `${placement.storeCategory}:${placement.productCategoryId ?? "none"}`;

/**
 * Call before a write that may change products' category or section, and
 * hand the result to `resetMovedProductPositions` after it, in the same transaction.
 */
export async function snapshotPlacements(
  tx: Tx,
  productIds: number[],
): Promise<Placement[]> {
  if (productIds.length === 0) return [];
  return tx
    .select({
      id: products.id,
      storeCategory: products.storeCategory,
      productCategoryId: products.productCategoryId,
    })
    .from(products)
    .where(inArray(products.id, productIds));
}

/**
 * Gives every product that changed list since `before` position 0 in the
 * list it is in now, the position a newly created product gets. Without this
 * a moved product keeps the number it had where it came from, which says
 * nothing about where it belongs here.
 *
 * At 0 it shows with the list's other unplaced products (featured first,
 * then newest) until someone places it in Vitrina. Products that did not
 * change list are left exactly where they were.
 */
export async function resetMovedProductPositions(
  tx: Tx,
  before: Placement[],
): Promise<void> {
  if (before.length === 0) return;
  const cameFrom = new Map(before.map((row) => [row.id, listKey(row)]));

  const now = await tx
    .select({
      id: products.id,
      storeCategory: products.storeCategory,
      productCategoryId: products.productCategoryId,
    })
    .from(products)
    .where(inArray(products.id, [...cameFrom.keys()]));
  const movedIds = now
    .filter((row) => cameFrom.get(row.id) !== listKey(row))
    .map((row) => row.id);
  if (movedIds.length === 0) return;

  await tx
    .update(products)
    .set({ sortOrder: NEW_PRODUCT_POSITION })
    .where(inArray(products.id, movedIds));
}
