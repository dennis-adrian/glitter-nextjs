import "server-only";

import { asc, desc, inArray } from "drizzle-orm";

import {
  toAvailableDateInput,
  toWallTime,
  type CollectionOption,
  type ProductListRow,
  type SheetProduct,
} from "@/app/lib/products/bulk-edit";
import type { BaseProductWithImages } from "@/app/lib/products/definitions";
import { getVariantLabel } from "@/app/lib/products/variants";
import type { ProductCategory } from "@/app/lib/product_categories/definitions";
import { db } from "@/db";
import {
  merchCollectionProducts,
  merchCollections,
  products,
} from "@/db/schema";

/** Reads for the admin products list and its spreadsheet. Admin pages only. */

export async function fetchCollectionOptions(): Promise<CollectionOption[]> {
  return db
    .select({ id: merchCollections.id, name: merchCollections.name })
    .from(merchCollections)
    .orderBy(asc(merchCollections.sortOrder), desc(merchCollections.id));
}

/** Collection ids per product, for every product that is in one. */
export async function fetchCollectionMemberships(
  productIds?: number[],
): Promise<Map<number, number[]>> {
  if (productIds && productIds.length === 0) return new Map();
  const rows = await db
    .select({
      productId: merchCollectionProducts.productId,
      collectionId: merchCollectionProducts.collectionId,
    })
    .from(merchCollectionProducts)
    .where(
      productIds
        ? inArray(merchCollectionProducts.productId, productIds)
        : undefined,
    );
  const memberships = new Map<number, number[]>();
  for (const row of rows) {
    const list = memberships.get(row.productId) ?? [];
    list.push(row.collectionId);
    memberships.set(row.productId, list);
  }
  return memberships;
}

export function toProductListRows(
  rows: BaseProductWithImages[],
  categories: Pick<ProductCategory, "id" | "name">[],
  collections: CollectionOption[],
  memberships: Map<number, number[]>,
): ProductListRow[] {
  const categoryNames = new Map(categories.map(({ id, name }) => [id, name]));
  const collectionNames = new Map(
    collections.map(({ id, name }) => [id, name]),
  );
  return rows.map((row) => {
    // A membership can outlive the list of collections by one request.
    const collectionIds = (memberships.get(row.id) ?? []).filter((id) =>
      collectionNames.has(id),
    );
    return {
      ...row,
      productCategoryName:
        row.productCategoryId == null
          ? null
          : (categoryNames.get(row.productCategoryId) ?? null),
      collectionIds,
      collectionNames: collectionIds.map((id) => collectionNames.get(id)!),
    };
  });
}

/** The spreadsheet's rows, in the order the ids were given. */
export async function fetchSheetProducts(
  ids: number[],
): Promise<SheetProduct[]> {
  if (ids.length === 0) return [];
  const [rows, memberships] = await Promise.all([
    db.query.products.findMany({
      where: inArray(products.id, ids),
      with: {
        images: { columns: { imageUrl: true, isMain: true, id: true } },
        variants: {
          with: { selections: { with: { option: true, optionValue: true } } },
          orderBy: (variants, { asc: orderAsc }) => [
            orderAsc(variants.sortOrder),
            orderAsc(variants.id),
          ],
        },
      },
    }),
    fetchCollectionMemberships(ids),
  ]);

  const position = new Map(ids.map((id, index) => [id, index]));
  return rows
    .sort((a, b) => position.get(a.id)! - position.get(b.id)!)
    .map((row) => ({
      id: row.id,
      name: row.name,
      // The main image, or the first uploaded when none is marked.
      imageUrl:
        (
          row.images.find((image) => image.isMain) ??
          [...row.images].sort((a, b) => a.id - b.id)[0]
        )?.imageUrl ?? null,
      storeCategory: row.storeCategory,
      availableDate: toAvailableDateInput(row.availableDate),
      isFeatured: row.isFeatured,
      productCategoryId: row.productCategoryId,
      price: row.price,
      discount: row.discount ?? 0,
      discountUnit: row.discountUnit,
      discountStartsAt: toWallTime(row.discountStartsAt),
      discountEndsAt: toWallTime(row.discountEndsAt),
      stock: row.stock,
      status: row.status,
      collectionIds: memberships.get(row.id) ?? [],
      variants: row.variants.map((variant) => ({
        id: variant.id,
        productId: row.id,
        label: getVariantLabel(variant) ?? `Variante ${variant.id}`,
        price: variant.price,
        stock: variant.stock,
      })),
    }));
}
