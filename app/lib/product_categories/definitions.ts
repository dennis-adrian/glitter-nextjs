import type { StoreCategory } from "@/app/lib/store/category";

/**
 * What a product is (totebag, sticker, llavero). Client-safe: never import
 * `db/schema` here.
 *
 * Three things are called "category" in this codebase. This one is the
 * product's kind. `StoreCategory` is the store section (Tiendita or Insumos),
 * and the participant categories live under `app/lib/categories`.
 */
export type ProductCategory = {
  id: number;
  name: string;
  slug: string;
  storeCategory: StoreCategory;
  imageUrl: string | null;
  isVisible: boolean;
  sortOrder: number;
};

export type ProductCategoryWithCount = ProductCategory & {
  /** Every product filed under it, hidden ones included. */
  productCount: number;
};

/**
 * Query param for a product category on store pages. `category` is taken: it
 * already carries the store section in the admin.
 */
export const PRODUCT_CATEGORY_PARAM = "tipo";
