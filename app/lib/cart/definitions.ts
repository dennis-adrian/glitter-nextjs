import { cartItems, carts } from "@/db/schema";
import { InferSelectModel } from "drizzle-orm";
import {
  BaseProductWithImages,
  ProductVariantWithSelections,
} from "@/app/lib/products/definitions";
import type {
  BundleSelectionInput,
  CartBundleLine,
} from "@/app/lib/merch/bundle-definitions";

export type BaseCart = InferSelectModel<typeof carts>;
export type BaseCartItem = InferSelectModel<typeof cartItems>;

export type CartItemWithProduct = BaseCartItem & {
  product: BaseProductWithImages;
  variant: ProductVariantWithSelections | null;
};

export type CartWithItems = BaseCart & {
  items: CartItemWithProduct[];
  /** Bundle offers, resolved against the current catalog and stock. */
  bundles: CartBundleLine[];
};

export type GuestCartItem = {
  lineKey: string;
  productId: number;
  productVariantId: number | null;
  productVariantLabel: string | null;
  quantity: number;
  product: BaseProductWithImages;
  variant: ProductVariantWithSelections | null;
};

/**
 * What the server currently charges for a guest line. A guest cart prices
 * from the product copy saved in the browser, so this is what brings that
 * copy up to date after an admin edits a price or a discount.
 */
export type GuestItemPricing = {
  price: number;
  discount: number | null;
  discountUnit: BaseProductWithImages["discountUnit"];
  discountStartsAt: Date | null;
  discountEndsAt: Date | null;
  /** The variant's own price; null without a variant or when it has none. */
  variantPrice: number | null;
};

/**
 * A bundle in a guest cart. Only `bundleId`, `bundleVersion`, `quantity` and
 * `selections` are sent to the server; the rest is a display snapshot that is
 * refreshed from the server whenever the cart is opened.
 */
export type GuestCartBundle = {
  lineKey: string;
  bundleId: number;
  bundleVersion: number;
  quantity: number;
  selections: BundleSelectionInput[];
  name: string;
  slug: string;
  imageUrl: string | null;
  unitPriceCents: number;
  separateUnitPriceCents: number;
  components: {
    /** Stock the line draws on; also caps the guest's individual adds. */
    productId: number;
    productVariantId: number | null;
    productName: string;
    variantLabel: string | null;
    quantity: number;
    imageUrl: string | null;
  }[];
  /**
   * Set when the last server resolution found the line cannot be bought
   * (unavailable, or its choices no longer resolve): like on the server, it
   * then takes no stock from the guest's individual adds.
   */
  blocked?: boolean;
};
