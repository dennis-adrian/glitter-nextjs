import "server-only";

import { and, asc, count, desc, eq, inArray, isNull } from "drizzle-orm";

import { db } from "@/db";
import {
  merchCollectionProducts,
  merchCollections,
  products,
} from "@/db/schema";
import { collectionProductOrder } from "@/app/lib/merch/collections";
import { fetchProductCategories } from "@/app/lib/product_categories/queries";
import {
  STORE_CATEGORIES,
  STORE_CATEGORY_BADGE_LABELS,
  type StoreCategory,
} from "@/app/lib/store/category";
import { getCurrentUserProfile } from "@/app/lib/users/helpers";
import type {
  ShowcaseContext,
  ShowcaseContextGroup,
  ShowcaseProduct,
} from "./ordering-definitions";

/**
 * A category's effective order: the manual position, then what the storefront
 * showed before there was one, so an untouched category reads as it always did.
 */
export const categoryProductOrder = [
  asc(products.sortOrder),
  desc(products.isFeatured),
  desc(products.createdAt),
  desc(products.id),
];

async function assertAdmin() {
  const profile = await getCurrentUserProfile();
  if (profile?.role !== "admin") throw new Error("Unauthorized");
}

/** Everything the Showcase can order: each section's categories, then collections. */
export async function fetchShowcaseContextGroups(): Promise<
  ShowcaseContextGroup[]
> {
  await assertAdmin();
  const [categories, uncategorized, collections] = await Promise.all([
    fetchProductCategories(),
    db
      .select({ storeCategory: products.storeCategory, total: count() })
      .from(products)
      .where(isNull(products.productCategoryId))
      .groupBy(products.storeCategory),
    db
      .select({
        id: merchCollections.id,
        name: merchCollections.name,
        productCount: count(merchCollectionProducts.productId),
      })
      .from(merchCollections)
      .leftJoin(
        merchCollectionProducts,
        eq(merchCollectionProducts.collectionId, merchCollections.id),
      )
      .groupBy(merchCollections.id)
      .orderBy(asc(merchCollections.sortOrder), desc(merchCollections.id)),
  ]);

  const groups: ShowcaseContextGroup[] = STORE_CATEGORIES.map(
    (storeCategory: StoreCategory) => ({
      label: STORE_CATEGORY_BADGE_LABELS[storeCategory],
      options: [
        ...categories
          .filter((category) => category.storeCategory === storeCategory)
          .map((category) => ({
            context: {
              kind: "category" as const,
              storeCategory,
              productCategoryId: category.id,
            },
            label: category.name,
            productCount: category.productCount,
          })),
        {
          context: {
            kind: "category" as const,
            storeCategory,
            productCategoryId: null,
          },
          label: "Sin categoría",
          productCount:
            uncategorized.find((row) => row.storeCategory === storeCategory)
              ?.total ?? 0,
        },
      ],
    }),
  );
  if (collections.length)
    groups.push({
      label: "Colecciones",
      options: collections.map((collection) => ({
        context: { kind: "collection" as const, collectionId: collection.id },
        label: collection.name,
        productCount: collection.productCount,
      })),
    });
  return groups;
}

/**
 * Every product of the context in its effective order, hidden and sold-out
 * ones included: they keep a position for when they come back.
 */
export async function fetchShowcaseProducts(
  context: ShowcaseContext,
): Promise<ShowcaseProduct[]> {
  await assertAdmin();

  const orderedIds =
    context.kind === "collection"
      ? (
          await db
            .select({ id: products.id })
            .from(merchCollectionProducts)
            .innerJoin(
              products,
              eq(products.id, merchCollectionProducts.productId),
            )
            .where(
              eq(merchCollectionProducts.collectionId, context.collectionId),
            )
            .orderBy(...collectionProductOrder)
        ).map((row) => row.id)
      : (
          await db
            .select({ id: products.id })
            .from(products)
            .where(
              and(
                eq(products.storeCategory, context.storeCategory),
                context.productCategoryId === null
                  ? isNull(products.productCategoryId)
                  : eq(products.productCategoryId, context.productCategoryId),
              ),
            )
            .orderBy(...categoryProductOrder)
        ).map((row) => row.id);
  if (orderedIds.length === 0) return [];

  const rows = await db.query.products.findMany({
    where: inArray(products.id, orderedIds),
    columns: { id: true, name: true, isVisible: true, stock: true },
    with: {
      images: { columns: { imageUrl: true, isMain: true, id: true } },
      variants: { columns: { isVisible: true, stock: true } },
    },
  });
  const byId = new Map(rows.map((row) => [row.id, row]));

  return orderedIds.flatMap((id) => {
    const row = byId.get(id);
    if (!row) return [];
    const images = [...row.images].sort((a, b) => a.id - b.id);
    const image = images.find((entry) => entry.isMain) ?? images[0];
    // Same rule as `getProductEffectiveStock`: a product with variants sells
    // what its visible variants hold.
    const stock = row.variants.length
      ? row.variants
          .filter((variant) => variant.isVisible)
          .reduce((sum, variant) => sum + Math.max(variant.stock ?? 0, 0), 0)
      : (row.stock ?? 0);
    return [
      {
        id: row.id,
        name: row.name,
        imageUrl: image?.imageUrl ?? null,
        isVisible: row.isVisible,
        outOfStock: stock <= 0,
      },
    ];
  });
}
