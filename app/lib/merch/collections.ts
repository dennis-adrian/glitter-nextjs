import "server-only";

import { cache } from "react";
import { and, asc, desc, eq, inArray, max } from "drizzle-orm";
import { db } from "@/db";
import {
  festivals,
  merchCollections,
  merchCollectionProducts,
  products,
} from "@/db/schema";
import { getCurrentUserProfile } from "@/app/lib/users/helpers";
import { fetchPublicBundles } from "./bundles";
import type { MerchCollection } from "./definitions";

type ProductTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * A collection's products in page order: the manual position set in the
 * Showcase, then what the storefront showed before there was one, so a
 * collection nobody has ordered reads as it always did.
 */
export const collectionProductOrder = [
  asc(merchCollectionProducts.sortOrder),
  desc(products.isFeatured),
  desc(products.createdAt),
  desc(products.id),
];

export async function syncMerchCollections(
  tx: ProductTx,
  productId: number,
  collectionIds: number[] | undefined,
  storeCategory: string | undefined,
) {
  if (collectionIds === undefined && storeCategory !== "supplies") return;
  const ids =
    storeCategory === "supplies" ? [] : [...new Set(collectionIds ?? [])];
  if (ids.some((id) => !Number.isSafeInteger(id) || id <= 0)) {
    throw new Error("Invalid collection");
  }
  if (ids.length) {
    const existing = await tx
      .select({ id: merchCollections.id })
      .from(merchCollections)
      .where(inArray(merchCollections.id, ids));
    if (existing.length !== ids.length) throw new Error("Collection not found");
  }
  // Memberships that stay keep their row, and with it the product's position
  // in that collection. A collection it joins gets it at the end.
  const current = await tx
    .select({ collectionId: merchCollectionProducts.collectionId })
    .from(merchCollectionProducts)
    .where(eq(merchCollectionProducts.productId, productId));
  const currentIds = new Set(current.map((row) => row.collectionId));
  const removedIds = [...currentIds].filter((id) => !ids.includes(id));
  const addedIds = ids.filter((id) => !currentIds.has(id));
  if (removedIds.length) {
    await tx
      .delete(merchCollectionProducts)
      .where(
        and(
          eq(merchCollectionProducts.productId, productId),
          inArray(merchCollectionProducts.collectionId, removedIds),
        ),
      );
  }
  if (addedIds.length) {
    const last = await tx
      .select({
        collectionId: merchCollectionProducts.collectionId,
        value: max(merchCollectionProducts.sortOrder),
      })
      .from(merchCollectionProducts)
      .where(inArray(merchCollectionProducts.collectionId, addedIds))
      .groupBy(merchCollectionProducts.collectionId);
    const lastByCollection = new Map(
      last.map((row) => [row.collectionId, row.value]),
    );
    await tx.insert(merchCollectionProducts).values(
      addedIds.map((collectionId) => ({
        collectionId,
        productId,
        sortOrder: (lastByCollection.get(collectionId) ?? -1) + 1,
      })),
    );
  }
}

export async function fetchCollectionEditorData(productId?: number) {
  const profile = await getCurrentUserProfile();
  if (profile?.role !== "admin") throw new Error("Unauthorized");
  const [options, assigned] = await Promise.all([
    db
      .select({ id: merchCollections.id, name: merchCollections.name })
      .from(merchCollections)
      .orderBy(asc(merchCollections.sortOrder), desc(merchCollections.id)),
    productId === undefined
      ? Promise.resolve([])
      : db
          .select({ id: merchCollectionProducts.collectionId })
          .from(merchCollectionProducts)
          .where(eq(merchCollectionProducts.productId, productId)),
  ]);
  return { options, selectedIds: assigned.map(({ id }) => id) };
}

const collectionColumns = {
  id: merchCollections.id,
  name: merchCollections.name,
  slug: merchCollections.slug,
  description: merchCollections.description,
  imageUrl: merchCollections.imageUrl,
  campaignImageUrl: merchCollections.campaignImageUrl,
  campaignTextTone: merchCollections.campaignTextTone,
  showInHero: merchCollections.showInHero,
  sortOrder: merchCollections.sortOrder,
};

export async function fetchMerchCollections(): Promise<MerchCollection[]> {
  // Publication and ordering belong to the collection, independently of festivals.
  // `productIds` comes back in page order: see `collectionProductOrder`.
  const bundlesPromise = fetchPublicBundles();
  const rows = await db
    .select({ ...collectionColumns, productId: products.id })
    .from(merchCollectionProducts)
    .innerJoin(
      merchCollections,
      eq(merchCollections.id, merchCollectionProducts.collectionId),
    )
    .innerJoin(products, eq(products.id, merchCollectionProducts.productId))
    .where(
      and(
        eq(merchCollections.isVisible, true),
        eq(products.isVisible, true),
        eq(products.storeCategory, "merch"),
      ),
    )
    .orderBy(
      asc(merchCollections.sortOrder),
      desc(merchCollections.id),
      ...collectionProductOrder,
    );
  const bundles = await bundlesPromise;
  // Bundles make a collection nonempty even without visible products.
  const bundleCollectionIds = [
    ...new Set(bundles.flatMap((bundle) => bundle.collectionIds)),
  ];
  const listedIds = new Set(rows.map((row) => row.id));
  const bundleOnlyIds = bundleCollectionIds.filter((id) => !listedIds.has(id));
  const bundleOnlyRows = bundleOnlyIds.length
    ? await db
        .select(collectionColumns)
        .from(merchCollections)
        .where(
          and(
            eq(merchCollections.isVisible, true),
            inArray(merchCollections.id, bundleOnlyIds),
          ),
        )
    : [];

  const collections = new Map<number, MerchCollection>();
  const sortOrders = new Map<number, number>();
  for (const row of [
    ...rows,
    ...bundleOnlyRows.map((row) => ({ ...row, productId: null })),
  ]) {
    const collection = collections.get(row.id) ?? {
      id: row.id,
      name: row.name,
      slug: row.slug,
      description: row.description,
      imageUrl: row.imageUrl,
      campaignImageUrl: row.campaignImageUrl,
      campaignTextTone: row.campaignTextTone,
      showInHero: row.showInHero,
      productIds: [],
      bundleIds: bundles
        .filter((bundle) => bundle.collectionIds.includes(row.id))
        .map((bundle) => bundle.id),
    };
    if (row.productId != null) collection.productIds.push(row.productId);
    collections.set(row.id, collection);
    sortOrders.set(row.id, row.sortOrder);
  }
  return [...collections.values()].sort(
    (a, b) => sortOrders.get(a.id)! - sortOrders.get(b.id)! || b.id - a.id,
  );
}

export async function fetchCollectionManagement() {
  const profile = await getCurrentUserProfile();
  if (profile?.role !== "admin") throw new Error("Unauthorized");
  const [collections, memberships, festivalOptions, productOptions] =
    await Promise.all([
      db
        .select()
        .from(merchCollections)
        .orderBy(asc(merchCollections.sortOrder), desc(merchCollections.id)),
      db.select().from(merchCollectionProducts),
      db
        .select({ id: festivals.id, name: festivals.name })
        .from(festivals)
        .orderBy(desc(festivals.createdAt)),
      db
        .select({ id: products.id, name: products.name })
        .from(products)
        .where(eq(products.storeCategory, "merch"))
        .orderBy(asc(products.name)),
    ]);
  return {
    collections: collections.map((collection) => ({
      ...collection,
      productIds: memberships
        .filter((item) => item.collectionId === collection.id)
        .map((item) => item.productId),
    })),
    festivalOptions,
    productOptions,
  };
}

// Share the public visibility rules and deduplicate page/metadata reads.
export const fetchPublicMerchCollection = cache(async (slug: string) => {
  const collections = await fetchMerchCollections();
  return collections.find((collection) => collection.slug === slug) ?? null;
});
