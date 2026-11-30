import "server-only";

import { and, asc, count, eq } from "drizzle-orm";

import { db } from "@/db";
import { productCategories, products } from "@/db/schema";
import type { StoreCategory } from "@/app/lib/store/category";
import type {
  ProductCategory,
  ProductCategoryWithCount,
} from "./definitions";

const columns = {
  id: productCategories.id,
  name: productCategories.name,
  slug: productCategories.slug,
  storeCategory: productCategories.storeCategory,
  imageUrl: productCategories.imageUrl,
  isVisible: productCategories.isVisible,
  sortOrder: productCategories.sortOrder,
};

const inOrder = [
  asc(productCategories.sortOrder),
  asc(productCategories.name),
  asc(productCategories.id),
];

/** Every category, for the admin. One section, or both when none is given. */
export async function fetchProductCategories(
  storeCategory?: StoreCategory,
): Promise<ProductCategoryWithCount[]> {
  return db
    .select({ ...columns, productCount: count(products.id) })
    .from(productCategories)
    .leftJoin(products, eq(products.productCategoryId, productCategories.id))
    .where(
      storeCategory
        ? eq(productCategories.storeCategory, storeCategory)
        : undefined,
    )
    .groupBy(productCategories.id)
    .orderBy(asc(productCategories.storeCategory), ...inOrder);
}

/**
 * What a storefront section offers: visible categories that hold at least one
 * visible product, so the bar never leads to an empty page.
 */
export async function fetchPublicProductCategories(
  storeCategory: StoreCategory,
): Promise<ProductCategoryWithCount[]> {
  return db
    .select({ ...columns, productCount: count(products.id) })
    .from(productCategories)
    .innerJoin(
      products,
      and(
        eq(products.productCategoryId, productCategories.id),
        eq(products.isVisible, true),
        eq(products.storeCategory, storeCategory),
      ),
    )
    .where(
      and(
        eq(productCategories.storeCategory, storeCategory),
        eq(productCategories.isVisible, true),
      ),
    )
    .groupBy(productCategories.id)
    .orderBy(...inOrder);
}

export async function fetchProductCategoryById(
  id: number,
): Promise<ProductCategory | null> {
  const [category] = await db
    .select(columns)
    .from(productCategories)
    .where(eq(productCategories.id, id));
  return category ?? null;
}

export async function fetchPublicProductCategoryBySlug(
  storeCategory: StoreCategory,
  slug: string,
): Promise<ProductCategory | null> {
  const [category] = await db
    .select(columns)
    .from(productCategories)
    .where(
      and(
        eq(productCategories.storeCategory, storeCategory),
        eq(productCategories.slug, slug),
        eq(productCategories.isVisible, true),
      ),
    );
  return category ?? null;
}
