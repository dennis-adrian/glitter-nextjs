import {
  getProductPriceAtPurchase,
  type DiscountedProduct,
} from "@/app/lib/orders/utils";
import type { BaseProductWithImages } from "@/app/lib/products/definitions";
import { matchesSearch, normalizeSearchText, searchWords } from "./catalog";

/**
 * What the store header's search needs to know about a product. The whole
 * merch catalog travels to the browser in this shape, so it stays small and
 * the results can appear on every keystroke without asking the server.
 * Client-safe.
 */
export type StoreSearchProduct = DiscountedProduct & {
  id: number;
  name: string;
  slug: string;
  imageUrl: string | null;
  /** Each visible variant's own price; null where it uses the product's. */
  variantPrices: (number | null)[];
  /** Set for a product that is only rented, not sold. */
  rentalPrice: number | null;
};

export type StoreSearchPrice = {
  amount: number;
  /** The price before the discount, when one applies right now. */
  original: number | null;
  /** Variants differ in price: `amount` is the lowest. */
  from: boolean;
  rental: boolean;
};

export const STORE_SEARCH_LIMIT = 6;

export function toStoreSearchProduct(
  product: BaseProductWithImages,
): StoreSearchProduct {
  const image =
    product.images.find((item) => item.isMain) ?? product.images.at(0);
  const variants = product.variants?.filter((item) => item.isVisible) ?? [];
  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    imageUrl: image?.imageUrl ?? product.imageUrl ?? null,
    price: product.price,
    discount: product.discount,
    discountUnit: product.discountUnit,
    discountStartsAt: product.discountStartsAt,
    discountEndsAt: product.discountEndsAt,
    variantPrices: variants.map((variant) => variant.price ?? null),
    rentalPrice:
      !product.isPurchasable && product.isRentable
        ? (product.rentalPrice ?? null)
        : null,
  };
}

/** The price to show beside a result, as the storefront cards work it out. */
export function storeSearchPrice(
  product: StoreSearchProduct,
  now: Date = new Date(),
): StoreSearchPrice {
  if (product.rentalPrice != null)
    return {
      amount: product.rentalPrice,
      original: null,
      from: false,
      rental: true,
    };

  // Each variant at what it sells for and what it lists at; a product
  // without variants is the one entry.
  const listed = product.variantPrices.length
    ? product.variantPrices.map((price) => price ?? product.price)
    : [product.price];
  const entries = (
    product.variantPrices.length ? product.variantPrices : [null]
  ).map((price, index) => ({
    amount: getProductPriceAtPurchase(
      product,
      price == null ? null : { price },
      now,
    ),
    listed: listed[index],
  }));
  const cheapest = entries.reduce((best, entry) =>
    entry.amount < best.amount ? entry : best,
  );
  return {
    amount: cheapest.amount,
    // Only when the price shown is a discounted one.
    original: cheapest.amount < cheapest.listed ? cheapest.listed : null,
    from: new Set(entries.map((entry) => entry.amount)).size > 1,
    rental: false,
  };
}

/**
 * Products that answer `query` by the catalog's own rule (`matchesSearch`):
 * every word typed is somewhere in the name, in any order. A name that
 * starts with exactly what was typed comes first, then one that starts with
 * its first word; the catalog's own order breaks ties.
 */
export function searchStoreProducts(
  products: StoreSearchProduct[],
  query: string,
  limit = STORE_SEARCH_LIMIT,
): { results: StoreSearchProduct[]; total: number } {
  const words = searchWords(query);
  if (words.length === 0) return { results: [], total: 0 };
  const phrase = words.join(" ");

  const rank = (name: string) => {
    const text = normalizeSearchText(name);
    if (text.startsWith(phrase)) return 0;
    return text.startsWith(words[0]) ? 1 : 2;
  };
  const matches = products
    .map((product, index) => ({ product, index }))
    .filter((match) => matchesSearch(match.product.name, words))
    .map((match) => ({ ...match, rank: rank(match.product.name) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index);
  return {
    results: matches.slice(0, limit).map((match) => match.product),
    total: matches.length,
  };
}
