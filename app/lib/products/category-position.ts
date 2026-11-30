import "server-only";

import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNull,
  max,
  notInArray,
} from "drizzle-orm";

import { db } from "@/db";
import { products } from "@/db/schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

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
 * hand the result to `appendMovedProducts` after it, in the same transaction.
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
 * Puts every product that changed list since `before` at the end of the list
 * it is in now. Without this a moved product keeps the position number it
 * had where it came from and lands in the middle of an order someone saved.
 *
 * Products that moved together keep their order relative to each other;
 * products that did not move are left exactly where they were.
 */
export async function appendMovedProducts(
  tx: Tx,
  before: Placement[],
): Promise<void> {
  if (before.length === 0) return;
  const cameFrom = new Map(before.map((row) => [row.id, listKey(row)]));

  // In the order the storefront showed them.
  const now = await tx
    .select({
      id: products.id,
      storeCategory: products.storeCategory,
      productCategoryId: products.productCategoryId,
    })
    .from(products)
    .where(inArray(products.id, [...cameFrom.keys()]))
    .orderBy(
      asc(products.sortOrder),
      desc(products.isFeatured),
      desc(products.createdAt),
      desc(products.id),
    );
  const moved = now.filter((row) => cameFrom.get(row.id) !== listKey(row));
  if (moved.length === 0) return;

  const movedIds = moved.map((row) => row.id);
  const arrivals = new Map<string, Placement[]>();
  for (const row of moved) {
    const key = listKey(row);
    arrivals.set(key, [...(arrivals.get(key) ?? []), row]);
  }

  for (const group of arrivals.values()) {
    const { storeCategory, productCategoryId } = group[0];
    const [last] = await tx
      .select({ value: max(products.sortOrder) })
      .from(products)
      .where(
        and(
          eq(products.storeCategory, storeCategory),
          productCategoryId === null
            ? isNull(products.productCategoryId)
            : eq(products.productCategoryId, productCategoryId),
          // The arrivals' own old numbers say nothing about this list.
          notInArray(products.id, movedIds),
        ),
      );
    const first = (last?.value ?? -1) + 1;
    for (const [offset, row] of group.entries()) {
      await tx
        .update(products)
        .set({ sortOrder: first + offset })
        .where(eq(products.id, row.id));
    }
  }
}
