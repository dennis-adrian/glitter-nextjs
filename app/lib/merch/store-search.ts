import {
  getProductPriceAtPurchase,
  type DiscountedProduct,
} from "@/app/lib/orders/utils";
import type { BaseProductWithImages } from "@/app/lib/products/definitions";
import { normalizeSearchText } from "./catalog";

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

  const discounted = getProductPriceAtPurchase(product, null, now);
  const prices = product.variantPrices.map((price) => price ?? discounted);
  const amount = prices.length ? Math.min(...prices) : discounted;
  return {
    amount,
    // Only when the shown price is the product's own discounted one.
    original:
      amount === discounted && discounted < product.price
        ? product.price
        : null,
    from: new Set(prices).size > 1,
    rental: false,
  };
}

/**
 * Products whose name contains `query`, ignoring case and accents. Names that
 * start with it come first; the catalog's own order breaks ties.
 */
export function searchStoreProducts(
  products: StoreSearchProduct[],
  query: string,
  limit = STORE_SEARCH_LIMIT,
): { results: StoreSearchProduct[]; total: number } {
  const wanted = normalizeSearchText(query.trim());
  if (!wanted) return { results: [], total: 0 };

  const matches = products
    .map((product, index) => ({
      product,
      index,
      at: normalizeSearchText(product.name).indexOf(wanted),
    }))
    .filter((match) => match.at !== -1)
    .sort(
      (a, b) => Number(a.at !== 0) - Number(b.at !== 0) || a.index - b.index,
    );
  return {
    results: matches.slice(0, limit).map((match) => match.product),
    total: matches.length,
  };
}
