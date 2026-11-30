import { z } from "zod";

import { PRODUCT_CATEGORY_PARAM } from "@/app/lib/product_categories/definitions";
import {
  STORE_CATEGORY_SCOPE_PARAM,
  storeCategorySchema,
  type StoreCategory,
} from "@/app/lib/store/category";

/**
 * Manual product order for the storefront ("Vitrina"). Client-safe: never
 * import `db/schema` here.
 *
 * A product has one position per place it is listed: `products.sort_order`
 * inside its product category (or among the uncategorised products of its
 * store section), and `merch_collection_products.sort_order` inside each
 * collection it belongs to.
 */
export type VitrinaContext =
  | {
      kind: "category";
      storeCategory: StoreCategory;
      /** Null orders the section's products that have no category. */
      productCategoryId: number | null;
    }
  | { kind: "collection"; collectionId: number };

export type VitrinaProduct = {
  id: number;
  name: string;
  imageUrl: string | null;
  isVisible: boolean;
  outOfStock: boolean;
};

export type VitrinaContextOption = {
  context: VitrinaContext;
  label: string;
  productCount: number;
};

export type VitrinaContextGroup = {
  label: string;
  options: VitrinaContextOption[];
};

/** Query param for a collection on the Vitrina page. */
export const VITRINA_COLLECTION_PARAM = "coleccion";
/** `tipo` value for the products of a section that have no category. */
export const VITRINA_UNCATEGORIZED_VALUE = "sin-categoria";

export function vitrinaContextKey(context: VitrinaContext): string {
  return context.kind === "collection"
    ? `collection:${context.collectionId}`
    : `category:${context.storeCategory}:${context.productCategoryId ?? "none"}`;
}

export function vitrinaContextHref(context: VitrinaContext): string {
  const params = new URLSearchParams();
  if (context.kind === "collection") {
    params.set(VITRINA_COLLECTION_PARAM, String(context.collectionId));
  } else {
    params.set(STORE_CATEGORY_SCOPE_PARAM, context.storeCategory);
    params.set(
      PRODUCT_CATEGORY_PARAM,
      context.productCategoryId === null
        ? VITRINA_UNCATEGORIZED_VALUE
        : String(context.productCategoryId),
    );
  }
  return `/dashboard/store/vitrina?${params}`;
}

/** Every product of the context, in its new order. */
const orderedIdsSchema = z.array(z.number().int().positive()).min(1).max(1000);

export const categoryProductOrderSchema = z.object({
  storeCategory: storeCategorySchema,
  productCategoryId: z.number().int().positive().nullable(),
  orderedIds: orderedIdsSchema,
});
export type CategoryProductOrderInput = z.infer<
  typeof categoryProductOrderSchema
>;

export const collectionProductOrderSchema = z.object({
  collectionId: z.number().int().positive(),
  orderedIds: orderedIdsSchema,
});
export type CollectionProductOrderInput = z.infer<
  typeof collectionProductOrderSchema
>;

export type ProductOrderResult = {
  success: boolean;
  message: string;
  /** The context's products changed since the grid was loaded. */
  stale?: boolean;
};

type VitrinaSearchParams = Record<string, string | string[] | undefined>;

function firstValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function toPositiveInt(value: string | undefined): number | null {
  if (!value || !/^\d{1,9}$/.test(value)) return null;
  const parsed = Number(value);
  return parsed > 0 ? parsed : null;
}

/**
 * The context the URL asks for, when it is one the Vitrina offers; otherwise
 * the first one. Null only when there is nothing to offer.
 */
export function resolveVitrinaContext(
  searchParams: VitrinaSearchParams,
  groups: VitrinaContextGroup[],
): VitrinaContext | null {
  const options = groups.flatMap((group) => group.options);
  const collectionId = toPositiveInt(
    firstValue(searchParams[VITRINA_COLLECTION_PARAM]),
  );
  const type = firstValue(searchParams[PRODUCT_CATEGORY_PARAM]);
  const section = storeCategorySchema.safeParse(
    firstValue(searchParams[STORE_CATEGORY_SCOPE_PARAM]),
  );
  const categoryId = toPositiveInt(type);

  const wanted = options.find(({ context }) => {
    if (collectionId !== null)
      return (
        context.kind === "collection" && context.collectionId === collectionId
      );
    if (context.kind !== "category") return false;
    if (type === VITRINA_UNCATEGORIZED_VALUE)
      return (
        context.productCategoryId === null &&
        context.storeCategory === (section.success ? section.data : "merch")
      );
    // A category knows its own section; the section param is not needed.
    return categoryId !== null && context.productCategoryId === categoryId;
  });
  return (wanted ?? options[0])?.context ?? null;
}
