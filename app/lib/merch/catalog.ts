import type { BaseProductWithImages } from "@/app/lib/products/definitions";
import { getProductPriceAtPurchase } from "@/app/lib/orders/utils";
import { getProductEffectiveStock } from "@/app/lib/products/variants";
import type { MerchCollection } from "./definitions";

export function merchPrice(product: BaseProductWithImages) {
  const variants =
    product.variants?.filter((variant) => variant.isVisible) ?? [];
  return variants.length
    ? Math.min(
        ...variants.map((variant) =>
          getProductPriceAtPurchase(product, variant),
        ),
      )
    : getProductPriceAtPurchase(product);
}

/** Lowercase and accent-free, so "plancha" finds "Plánchas". */
export const normalizeSearchText = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es");

/** The words of a search, normalized; empty for a blank one. */
export function searchWords(query: string): string[] {
  return normalizeSearchText(query).split(/\s+/).filter(Boolean);
}

/**
 * Whether `name` answers a search: every word typed appears somewhere in it,
 * in any order and as any part of a word. "pack al" finds "Pack de stickers
 * · Pequeñas alegrías"; so does "alegrias pack".
 */
export function matchesSearch(name: string, words: string[]): boolean {
  const text = normalizeSearchText(name);
  return words.every((word) => text.includes(word));
}

export function filterMerchCatalog(
  products: BaseProductWithImages[],
  collections: MerchCollection[],
  filters: {
    collection: string;
    query: string;
    sort: string;
    available: boolean;
    /**
     * The collection whose page this is. It is not in the URL there, so it
     * cannot come from `collection`; its saved order still has to apply.
     */
    pageCollection?: MerchCollection;
  },
) {
  const collection = collections.find(
    (item) =>
      item.slug === filters.collection ||
      String(item.id) === filters.collection,
  );
  const words = searchWords(filters.query);
  return products
    .filter(
      (product) =>
        product.isVisible &&
        product.storeCategory === "merch" &&
        (!filters.collection ||
          !!collection?.productIds.includes(product.id)) &&
        matchesSearch(product.name, words) &&
        (!filters.available ||
          (product.isPurchasable && getProductEffectiveStock(product) > 0)),
    )
    .sort(
      storefrontSort(
        filters.sort,
        (filters.pageCollection ?? collection)?.productIds,
      ),
    );
}

/**
 * The storefront's orders. "Destacados", the default, is featured first,
 * then newest.
 *
 * `manualOrder` puts the admin's manual order (`sortOrder`) ahead of that.
 * It is a position inside one product category, so only a list of a single
 * category may ask for it: across categories the numbers compare nothing.
 * Products nobody has placed all sit at 0 and keep the default.
 *
 * Inside a collection the default is the collection's own order instead:
 * `collectionOrder` is its `productIds`, which arrive in the order an admin
 * saved in Showcase (a product's position in its category says nothing about
 * where it belongs in a collection).
 */
export function storefrontSort(
  sort: string,
  collectionOrder?: number[],
  { manualOrder = false }: { manualOrder?: boolean } = {},
) {
  const position = collectionOrder
    ? new Map(collectionOrder.map((id, index) => [id, index]))
    : null;
  return (a: BaseProductWithImages, b: BaseProductWithImages) => {
    if (sort === "price-asc")
      return merchPrice(a) - merchPrice(b) || a.id - b.id;
    if (sort === "price-desc")
      return merchPrice(b) - merchPrice(a) || a.id - b.id;
    if (sort !== "newest" && position) {
      const inCollection =
        (position.get(a.id) ?? Infinity) - (position.get(b.id) ?? Infinity);
      if (inCollection) return inCollection;
    } else if (sort !== "newest") {
      const manual = manualOrder ? (a.sortOrder ?? 0) - (b.sortOrder ?? 0) : 0;
      if (manual) return manual;
      if (a.isFeatured !== b.isFeatured)
        return Number(b.isFeatured) - Number(a.isFeatured);
    }
    return (
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime() ||
      b.id - a.id
    );
  };
}

export const STOREFRONT_SORT_LABELS: Record<string, string> = {
  featured: "Destacados",
  newest: "Más nuevos",
  "price-asc": "Precio menor a mayor",
  "price-desc": "Precio mayor a menor",
};

/** An unknown `sort` in a shared link reads as the default. */
export function storefrontSortKey(value: string | null | undefined) {
  return value && value in STOREFRONT_SORT_LABELS ? value : "featured";
}
