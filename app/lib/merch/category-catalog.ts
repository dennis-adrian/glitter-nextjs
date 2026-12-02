import { getProductPriceAtPurchase } from "@/app/lib/orders/utils";
import type { BaseProductWithImages } from "@/app/lib/products/definitions";
import {
  getProductEffectiveRentalStock,
  getProductEffectiveStock,
} from "@/app/lib/products/variants";
import type { StoreCategory } from "@/app/lib/store/category";
import { storefrontSort, storefrontSortKey } from "./catalog";
import type { MerchCollection } from "./definitions";

/*
 * Filters of a product category page (`/merch/category/[slug]` and its
 * Insumos twin). Client-safe. Everything lives in the URL so a filtered page
 * can be shared.
 */

export const STORE_SECTION_PATHS: Record<StoreCategory, string> = {
  merch: "/merch",
  supplies: "/supplies",
};

export function storeCategoryPath(section: StoreCategory, slug: string) {
  return `${STORE_SECTION_PATHS[section]}/category/${encodeURIComponent(slug)}`;
}

export type CategoryFilters = {
  /** A collection's slug, or "" for all of them. */
  collection: string;
  sale: boolean;
  available: boolean;
  presale: boolean;
  sort: string;
};

/** The on/off filters, by their URL param. */
export const CATEGORY_TOGGLES = ["sale", "available", "presale"] as const;
export type CategoryToggle = (typeof CATEGORY_TOGGLES)[number];

export const CATEGORY_TOGGLE_LABELS: Record<CategoryToggle, string> = {
  sale: "Solo en oferta",
  available: "Con stock",
  presale: "Preventa",
};

export function parseCategoryFilters(params: {
  get(name: string): string | null;
}): CategoryFilters {
  return {
    collection: params.get("collection") ?? "",
    sale: params.get("sale") === "1",
    available: params.get("available") === "1",
    presale: params.get("presale") === "1",
    sort: storefrontSortKey(params.get("sort")),
  };
}

/** The filters as a query string, without the defaults. */
export function categoryFilterQuery(filters: CategoryFilters) {
  const query = new URLSearchParams();
  if (filters.collection) query.set("collection", filters.collection);
  for (const toggle of CATEGORY_TOGGLES) {
    if (filters[toggle]) query.set(toggle, "1");
  }
  if (filters.sort !== "featured") query.set("sort", filters.sort);
  return query.toString();
}

export function categoryFilterUrl(basePath: string, filters: CategoryFilters) {
  const query = categoryFilterQuery(filters);
  return query ? `${basePath}?${query}` : basePath;
}

export function hasActiveCategoryFilters(filters: CategoryFilters) {
  return (
    !!filters.collection || CATEGORY_TOGGLES.some((toggle) => filters[toggle])
  );
}

/**
 * On sale when the price a shopper pays is below the listed one, for the
 * product or for any variant on show (comparing only the cheapest would let
 * a variant with its own lower price hide the discount on the others). It
 * asks the shared price helpers, so whatever decides that a discount applies
 * decides this too.
 */
export function isProductOnSale(product: BaseProductWithImages) {
  const variants =
    product.variants?.filter((variant) => variant.isVisible) ?? [];
  if (!variants.length)
    return product.price - getProductPriceAtPurchase(product) > 0.001;
  return variants.some(
    (variant) =>
      (variant.price ?? product.price) -
        getProductPriceAtPurchase(product, variant) >
      0.001,
  );
}

/** Something can be taken home today, bought or rented. */
export function isProductInStock(product: BaseProductWithImages) {
  return (
    (product.isPurchasable && getProductEffectiveStock(product) > 0) ||
    (product.isRentable &&
      product.rentalPrice != null &&
      getProductEffectiveRentalStock(product) > 0)
  );
}

const TOGGLE_TESTS: Record<
  CategoryToggle,
  (product: BaseProductWithImages) => boolean
> = {
  sale: isProductOnSale,
  available: isProductInStock,
  presale: (product) => product.status === "presale",
};

function matches(
  product: BaseProductWithImages,
  collections: MerchCollection[],
  filters: CategoryFilters,
) {
  if (filters.collection) {
    const collection = collections.find(
      (item) => item.slug === filters.collection,
    );
    // A collection that is gone matches nothing, instead of everything.
    if (!collection?.productIds.includes(product.id)) return false;
  }
  return CATEGORY_TOGGLES.every(
    (toggle) => !filters[toggle] || TOGGLE_TESTS[toggle](product),
  );
}

/**
 * `products` are one category's, which is what lets its manual order apply.
 * With `givenOrder` the featured order is the one they came in instead (a
 * search's best matches first); `sort` keeps them stable.
 */
export function filterCategoryCatalog(
  products: BaseProductWithImages[],
  collections: MerchCollection[],
  filters: CategoryFilters,
  { givenOrder = false }: { givenOrder?: boolean } = {},
) {
  const matching = products.filter((product) =>
    matches(product, collections, filters),
  );
  if (givenOrder && filters.sort === "featured") return matching;
  return matching.sort(
    storefrontSort(filters.sort, undefined, { manualOrder: true }),
  );
}

export type CategoryFacets = {
  /** Collections with at least one product of this category. */
  collections: { slug: string; name: string; count: number }[];
  toggles: Record<CategoryToggle, number>;
};

/**
 * How many products each filter would leave, given the others that are on:
 * the number next to an option is what choosing it shows.
 */
export function categoryFacets(
  products: BaseProductWithImages[],
  collections: MerchCollection[],
  filters: CategoryFilters,
): CategoryFacets {
  const count = (changed: Partial<CategoryFilters>) => {
    const next = { ...filters, ...changed };
    return products.filter((product) => matches(product, collections, next))
      .length;
  };
  const ids = new Set(products.map((product) => product.id));
  return {
    collections: collections
      .filter((collection) => collection.productIds.some((id) => ids.has(id)))
      .map((collection) => ({
        slug: collection.slug,
        name: collection.name,
        count: count({ collection: collection.slug }),
      })),
    toggles: {
      sale: count({ sale: true }),
      available: count({ available: true }),
      presale: count({ presale: true }),
    },
  };
}

export function productCountLabel(count: number) {
  return count === 1 ? "1 producto" : `${count} productos`;
}
