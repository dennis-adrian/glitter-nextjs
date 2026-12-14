"use server";

import { and, asc, eq, inArray, isNull, or } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import {
  resetMovedProductPositions,
  snapshotPlacements,
} from "@/app/lib/products/category-position";
import { ensureUniqueSlug, slugifyName } from "@/app/lib/products/slug";
import { syncMerchCollections } from "@/app/lib/merch/collections";
import {
  findBundleOrderProductReferences,
  findBundleProductReferences,
  findBundleVariantReferences,
  watchBundlePrices,
} from "@/app/lib/merch/bundles";
import {
  DISCOUNT_WINDOW_INVALID_DATE,
  DISCOUNT_WINDOW_ORDER_ERROR,
  isDiscountWindowOrdered,
  parseDiscountWindowBound,
  type DiscountWindowInput,
} from "@/app/lib/products/discount-window";
import {
  descriptionBlocksToPlainText,
  MAX_PRODUCT_DESCRIPTION_LENGTH,
  normalizeDescriptionBlocks,
} from "@/app/lib/products/description";
import { isLowStockLevel } from "@/app/lib/products/low-stock";
import { buildProductQuery } from "@/app/lib/products/queries";
import { validateProductRentalSettings } from "@/app/lib/rentals/validation";
import { blocksToSanitizedHtml } from "@/app/lib/rich-text/render";
import type { StoreCategory } from "@/app/lib/store/category";
import { getCurrentUserProfile } from "@/app/lib/users/helpers";
import { db } from "@/db";
import {
  cartBundleSelections,
  cartItems,
  orderItems,
  productCategories,
  productImages,
  productOptions,
  productOptionValues,
  products,
  productVariantOptionValues,
  productVariants,
} from "@/db/schema";

type ProductVariantInput = {
  id?: number;
  optionValues: string[];
  price?: number | null;
  unitCost?: number | null;
  stock: number;
  lowStockThreshold?: number | null;
  rentalStock?: number | null;
  imageUrl?: string | null;
  isVisible?: boolean;
  sortOrder?: number;
};

type ProductOptionInput = {
  id?: number;
  name: string;
  selectorDisplay?: "dropdown" | "image" | "button";
  values: {
    id?: number;
    value: string;
    sortOrder?: number;
  }[];
  sortOrder?: number;
};

type NewProductData = {
  collectionIds?: number[];
  name: string;
  description?: string | null;
  /**
   * The description as the rich editor's document. When given, the plain
   * text and the HTML are derived from it and `description` is ignored;
   * left out, the stored description is not touched.
   */
  descriptionJson?: unknown;
  price: number;
  unitCost?: number | null;
  stock?: number | null;
  lowStockThreshold?: number | null;
  storeCategory?: StoreCategory;
  /** The product's kind. Must belong to the product's own store section. */
  productCategoryId?: number | null;
  status?: "available" | "presale" | "sale";
  discount?: number | null;
  discountUnit?: "percentage" | "amount";
  /** `datetime-local` values are read as Bolivia time; null leaves a side open. */
  discountStartsAt?: DiscountWindowInput;
  discountEndsAt?: DiscountWindowInput;
  availableDate?: Date | string | null;
  isFeatured?: boolean;
  isNew?: boolean;
  isVisible?: boolean;
  isPurchasable?: boolean;
  isRentable?: boolean;
  rentalPrice?: number | null;
  rentalStockMode?: "shared" | "separate";
  rentalStock?: number | null;
  /** In gallery order: the first one is the cover. */
  imagePayloads?: ProductImagePayload[];
  variantOptions?: ProductOptionInput[];
  variants?: ProductVariantInput[];
};

type ProductImagePayload = {
  id: number;
  /** Alt text; left out, the stored one is kept. */
  alt?: string | null;
};

const MAX_IMAGE_ALT_LENGTH = 200;

type DescriptionFields = {
  description: string | null;
  descriptionJson: unknown[] | null;
  descriptionHtml: string | null;
};

/**
 * The three description columns from the editor's document, or none of them
 * when the caller sent no document.
 */
async function resolveDescriptionFields(
  descriptionJson: unknown,
): Promise<
  | { ok: true; fields: Partial<DescriptionFields> }
  | { ok: false; message: string }
> {
  if (descriptionJson === undefined) return { ok: true, fields: {} };

  const blocks = normalizeDescriptionBlocks(
    Array.isArray(descriptionJson) ? descriptionJson : [],
  );
  const text = descriptionBlocksToPlainText(blocks);
  if (!text) {
    return {
      ok: true,
      fields: {
        description: null,
        descriptionJson: null,
        descriptionHtml: null,
      },
    };
  }
  if (text.length > MAX_PRODUCT_DESCRIPTION_LENGTH) {
    return {
      ok: false,
      message: `La descripción no puede superar los ${MAX_PRODUCT_DESCRIPTION_LENGTH} caracteres.`,
    };
  }

  try {
    const html = await blocksToSanitizedHtml(
      blocks,
      "compact",
      "la descripción",
    );
    return {
      ok: true,
      fields: {
        description: text,
        descriptionJson: blocks,
        descriptionHtml: html,
      },
    };
  } catch (error) {
    console.error(error);
    return {
      ok: false,
      message: "La descripción tiene contenido que no se puede guardar.",
    };
  }
}

export type LowStockEntry = {
  productId: number;
  productName: string;
  variantId: number | null;
  variantLabel: string | null;
  stock: number;
};

type ProductTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function revalidateStorefrontPaths() {
  revalidatePath("/store");
  revalidatePath("/(site)/(routes)/(storefront)/merch", "layout");
  revalidatePath("/supplies");
}

const PRODUCT_CATEGORY_SECTION_ERROR =
  "La categoría de producto no pertenece a esta sección de la tienda.";

/** Thrown inside a product transaction to return its message to the form. */
function productInputError(message: string): Error {
  return new Error(message, { cause: "product_input" });
}

/**
 * Both sides of the discount window as instants. `undefined` keeps what the
 * product has; a string is a Bolivia wall-clock value.
 */
function parseDiscountWindow(data: {
  discountStartsAt?: DiscountWindowInput;
  discountEndsAt?: DiscountWindowInput;
}):
  | {
      ok: true;
      startsAt: Date | null | undefined;
      endsAt: Date | null | undefined;
    }
  | { ok: false; message: string } {
  const startsAt = parseDiscountWindowBound(data.discountStartsAt);
  const endsAt = parseDiscountWindowBound(data.discountEndsAt);
  if (!startsAt.ok || !endsAt.ok) {
    return { ok: false, message: DISCOUNT_WINDOW_INVALID_DATE };
  }
  return { ok: true, startsAt: startsAt.value, endsAt: endsAt.value };
}

/** The category has to exist and belong to the product's store section. */
async function assertProductCategoryInSection(
  tx: ProductTx,
  productCategoryId: number,
  storeCategory: StoreCategory,
) {
  const [category] = await tx
    .select({ storeCategory: productCategories.storeCategory })
    .from(productCategories)
    .where(eq(productCategories.id, productCategoryId));
  if (!category || category.storeCategory !== storeCategory) {
    throw productInputError(PRODUCT_CATEGORY_SECTION_ERROR);
  }
}

function normalizeAvailableDate(
  date: Date | string | null | undefined,
): Date | null | undefined {
  if (date === null || date === undefined) return date;
  const d =
    typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)
      ? new Date(`${date}T12:00:00.000Z`)
      : new Date(date);
  d.setUTCHours(12, 0, 0, 0);
  return d;
}

function getOptionValueKey(value: string): string {
  return value.trim().toLowerCase();
}

function getVariantCombinationKey(optionValues: string[]): string {
  return optionValues.map(getOptionValueKey).join("\u001f");
}

function normalizeVariantInputs(
  options: ProductOptionInput[] | undefined,
  variants: ProductVariantInput[] | undefined,
): {
  options: ProductOptionInput[];
  variants: ProductVariantInput[];
} {
  const normalizedOptions = (options ?? [])
    .map((option, optionIndex) => {
      const selectorDisplay: "dropdown" | "image" | "button" =
        option.selectorDisplay === "image" ||
        option.selectorDisplay === "button"
          ? option.selectorDisplay
          : "dropdown";
      const seenValues = new Set<string>();
      const values = option.values
        .map((value, valueIndex) => ({
          ...value,
          value: value.value.trim(),
          sortOrder: value.sortOrder ?? valueIndex,
        }))
        .filter((value) => {
          if (!value.value) return false;
          const key = getOptionValueKey(value.value);
          if (seenValues.has(key)) return false;
          seenValues.add(key);
          return true;
        });

      return {
        ...option,
        name: option.name.trim(),
        selectorDisplay,
        sortOrder: option.sortOrder ?? optionIndex,
        values,
      };
    })
    .filter((option) => option.name.length > 0 && option.values.length > 0);

  const optionCount = normalizedOptions.length;
  const seenVariants = new Set<string>();
  const normalizedVariants = (variants ?? [])
    .map((variant, index) => {
      const optionValues = variant.optionValues.map((value) => value.trim());
      return {
        ...variant,
        optionValues,
        price:
          variant.price == null || Number.isNaN(variant.price)
            ? null
            : Number(variant.price),
        unitCost:
          variant.unitCost == null || Number.isNaN(variant.unitCost)
            ? null
            : Number(variant.unitCost),
        lowStockThreshold: variant.lowStockThreshold ?? null,
        stock: Math.max(0, Math.trunc(variant.stock)),
        imageUrl: variant.imageUrl?.trim() || null,
        isVisible: variant.isVisible ?? true,
        sortOrder: variant.sortOrder ?? index,
      };
    })
    .filter((variant) => {
      if (
        optionCount === 0 ||
        variant.optionValues.length !== optionCount ||
        variant.optionValues.some((value) => value.length === 0)
      ) {
        return false;
      }

      const key = getVariantCombinationKey(variant.optionValues);
      if (seenVariants.has(key)) return false;
      seenVariants.add(key);
      return true;
    });

  return {
    options: normalizedVariants.length > 0 ? normalizedOptions : [],
    variants: normalizedVariants,
  };
}

function validateNewProductRentalData(
  productData: NewProductData,
  normalizedVariants: ReturnType<typeof normalizeVariantInputs>,
): string | null {
  return validateProductRentalSettings({
    isPurchasable: productData.isPurchasable ?? true,
    isRentable: productData.isRentable ?? false,
    rentalPrice: productData.rentalPrice,
    rentalStockMode: productData.rentalStockMode ?? "shared",
    rentalStock: productData.rentalStock,
    hasVariants: normalizedVariants.variants.length > 0,
    variantRentalStocks: normalizedVariants.variants.map(
      (variant) => variant.rentalStock,
    ),
  });
}

function validateProductCostData(
  productData: NewProductData,
  normalizedVariants: ReturnType<typeof normalizeVariantInputs>,
): string | null {
  if (
    productData.unitCost != null &&
    (!Number.isFinite(productData.unitCost) || productData.unitCost < 0)
  ) {
    return "El costo unitario debe ser mayor o igual a 0.";
  }
  if (
    normalizedVariants.variants.some(
      (variant) =>
        variant.unitCost != null &&
        (!Number.isFinite(variant.unitCost) || variant.unitCost < 0),
    )
  ) {
    return "El costo de cada variante debe ser mayor o igual a 0.";
  }
  return null;
}

function validateProductLowStockData(
  productData: NewProductData,
  normalizedVariants: ReturnType<typeof normalizeVariantInputs>,
): string | null {
  if (
    productData.lowStockThreshold != null &&
    (!Number.isInteger(productData.lowStockThreshold) ||
      productData.lowStockThreshold < 0)
  ) {
    return "El límite de stock bajo debe ser un número entero mayor o igual a 0.";
  }
  if (
    normalizedVariants.variants.some(
      (variant) =>
        variant.lowStockThreshold != null &&
        (!Number.isInteger(variant.lowStockThreshold) ||
          variant.lowStockThreshold < 0),
    )
  ) {
    return "El límite de stock bajo de cada variante debe ser un número entero mayor o igual a 0.";
  }
  return null;
}

async function syncProductImages(
  tx: ProductTx,
  productId: number,
  imagePayloads: ProductImagePayload[],
) {
  for (const [index, img] of imagePayloads.entries()) {
    const updated = await tx
      .update(productImages)
      .set({
        productId,
        uploadStatus: "active",
        // The gallery order is the payload's, and its first photo the cover.
        isMain: index === 0,
        sortOrder: index,
        ...(img.alt !== undefined
          ? {
              description:
                img.alt?.trim().slice(0, MAX_IMAGE_ALT_LENGTH) || null,
            }
          : {}),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(productImages.id, img.id),
          or(
            isNull(productImages.productId),
            eq(productImages.productId, productId),
          ),
          inArray(productImages.uploadStatus, ["pending", "active"]),
        ),
      )
      .returning({ id: productImages.id });

    if (updated.length === 0) {
      throw new Error(
        "Image payload not found or not claimable for this product",
      );
    }
  }
}

async function assertVariantsCanBeDeleted(tx: ProductTx, variantIds: number[]) {
  if (variantIds.length === 0) return;

  const referencedCartItem = await tx
    .select({ id: cartItems.id })
    .from(cartItems)
    .where(inArray(cartItems.productVariantId, variantIds))
    .limit(1);

  const referencedCartBundle = await tx
    .select({ variantId: cartBundleSelections.productVariantId })
    .from(cartBundleSelections)
    .where(inArray(cartBundleSelections.productVariantId, variantIds))
    .limit(1);

  if (referencedCartItem.length > 0 || referencedCartBundle.length > 0) {
    throw new Error(
      "No se pueden eliminar variantes que todavía están en carritos activos.",
      { cause: "variant_in_active_cart" },
    );
  }

  if ((await findBundleVariantReferences(tx, variantIds)).length > 0) {
    throw new Error(
      "No se pueden eliminar variantes que forman parte de un combo. Quitalas del combo primero.",
      { cause: "variant_in_bundle" },
    );
  }

  const referencedOrderItem = await tx
    .select({ id: orderItems.id })
    .from(orderItems)
    .where(inArray(orderItems.productVariantId, variantIds))
    .limit(1);

  if (referencedOrderItem.length > 0) {
    throw new Error(
      "No se pueden eliminar variantes que ya fueron vendidas en pedidos.",
      { cause: "variant_in_order" },
    );
  }
}

async function syncProductVariants(
  tx: ProductTx,
  productId: number,
  options: ProductOptionInput[],
  variants: ProductVariantInput[],
) {
  const existingOptions = await tx.query.productOptions.findMany({
    where: eq(productOptions.productId, productId),
    orderBy: [asc(productOptions.sortOrder), asc(productOptions.id)],
  });

  if (options.length === 0 || variants.length === 0) {
    const existingVariants = await tx.query.productVariants.findMany({
      where: eq(productVariants.productId, productId),
      columns: { id: true },
    });
    await assertVariantsCanBeDeleted(
      tx,
      existingVariants.map((variant) => variant.id),
    );
    await tx
      .delete(productVariants)
      .where(eq(productVariants.productId, productId));
    await tx
      .delete(productOptions)
      .where(eq(productOptions.productId, productId));
    return;
  }

  const existingVariants = await tx.query.productVariants.findMany({
    where: eq(productVariants.productId, productId),
  });
  const existingVariantIds = existingVariants.map((variant) => variant.id);

  if (existingVariantIds.length > 0) {
    await tx
      .delete(productVariantOptionValues)
      .where(inArray(productVariantOptionValues.variantId, existingVariantIds));
  }

  const optionValueIdByOptionIndexAndValue = new Map<string, number>();
  const keptOptionIds: number[] = [];

  for (const [optionIndex, option] of options.entries()) {
    const existingOption = option.id
      ? existingOptions.find((entry) => entry.id === option.id)
      : existingOptions[optionIndex];

    let optionId: number;
    const optionValues = {
      productId,
      name: option.name,
      selectorDisplay: option.selectorDisplay ?? "dropdown",
      sortOrder: option.sortOrder ?? optionIndex,
      updatedAt: new Date(),
    };

    if (existingOption) {
      const [updatedOption] = await tx
        .update(productOptions)
        .set(optionValues)
        .where(eq(productOptions.id, existingOption.id))
        .returning({ id: productOptions.id });
      optionId = updatedOption.id;
    } else {
      const [createdOption] = await tx
        .insert(productOptions)
        .values({
          ...optionValues,
          createdAt: new Date(),
        })
        .returning({ id: productOptions.id });
      optionId = createdOption.id;
    }

    keptOptionIds.push(optionId);

    await tx
      .delete(productOptionValues)
      .where(eq(productOptionValues.optionId, optionId));

    const insertedValues = await tx
      .insert(productOptionValues)
      .values(
        option.values.map((value, valueIndex) => ({
          optionId,
          value: value.value,
          sortOrder: value.sortOrder ?? valueIndex,
        })),
      )
      .returning({
        id: productOptionValues.id,
        value: productOptionValues.value,
      });

    for (const value of insertedValues) {
      optionValueIdByOptionIndexAndValue.set(
        `${optionIndex}:${getOptionValueKey(value.value)}`,
        value.id,
      );
    }
  }

  const staleOptionIds = existingOptions
    .map((option) => option.id)
    .filter((id) => !keptOptionIds.includes(id));
  if (staleOptionIds.length > 0) {
    await tx
      .delete(productOptions)
      .where(inArray(productOptions.id, staleOptionIds));
  }

  const keptVariantIds: number[] = [];

  for (const [index, variant] of variants.entries()) {
    const variantValues = {
      productId,
      price: variant.price,
      unitCost: variant.unitCost ?? null,
      stock: variant.stock,
      lowStockThreshold: variant.lowStockThreshold ?? null,
      rentalStock: variant.rentalStock ?? null,
      imageUrl: variant.imageUrl ?? null,
      isVisible: variant.isVisible ?? true,
      sortOrder: variant.sortOrder ?? index,
      updatedAt: new Date(),
    };

    const existingVariant = variant.id
      ? existingVariants.find((entry) => entry.id === variant.id)
      : undefined;

    let variantId: number;
    if (existingVariant) {
      const [updatedVariant] = await tx
        .update(productVariants)
        .set(variantValues)
        .where(eq(productVariants.id, existingVariant.id))
        .returning({ id: productVariants.id });
      variantId = updatedVariant.id;
    } else {
      const [createdVariant] = await tx
        .insert(productVariants)
        .values({
          ...variantValues,
          createdAt: new Date(),
        })
        .returning({ id: productVariants.id });
      variantId = createdVariant.id;
    }

    keptVariantIds.push(variantId);

    for (const [optionIndex, optionValue] of variant.optionValues.entries()) {
      const optionId = keptOptionIds[optionIndex];
      const optionValueId = optionValueIdByOptionIndexAndValue.get(
        `${optionIndex}:${getOptionValueKey(optionValue)}`,
      );
      if (!optionId || !optionValueId) {
        throw new Error(`Option value missing for ${optionValue}`);
      }

      await tx.insert(productVariantOptionValues).values({
        productId,
        variantId,
        optionId,
        optionValueId,
      });
    }
  }

  const staleVariantIds = existingVariantIds.filter(
    (id) => !keptVariantIds.includes(id),
  );
  if (staleVariantIds.length > 0) {
    await assertVariantsCanBeDeleted(tx, staleVariantIds);
    await tx
      .delete(productVariants)
      .where(inArray(productVariants.id, staleVariantIds));
  }
}

export async function createProduct(data: NewProductData) {
  const currentProfile = await getCurrentUserProfile();
  if (!currentProfile || currentProfile.role !== "admin") {
    return {
      success: false,
      message: "No tienes permisos para realizar esta acción.",
    };
  }

  const {
    imagePayloads = [],
    variantOptions,
    variants,
    collectionIds,
    descriptionJson,
    ...productData
  } = data;
  const descriptionFields = await resolveDescriptionFields(descriptionJson);
  if (!descriptionFields.ok) {
    return { success: false, message: descriptionFields.message };
  }
  const normalizedVariants = normalizeVariantInputs(variantOptions, variants);
  const costValidationError = validateProductCostData(
    productData,
    normalizedVariants,
  );
  if (costValidationError)
    return { success: false, message: costValidationError };
  const lowStockValidationError = validateProductLowStockData(
    productData,
    normalizedVariants,
  );
  if (lowStockValidationError)
    return { success: false, message: lowStockValidationError };
  const rentalValidationError = validateNewProductRentalData(
    productData,
    normalizedVariants,
  );
  if (rentalValidationError) {
    return { success: false, message: rentalValidationError };
  }
  if (normalizedVariants.variants.length > 0) {
    productData.stock = 0;
  }

  if (productData.availableDate) {
    productData.availableDate = normalizeAvailableDate(
      productData.availableDate,
    );
  }

  const discountWindow = parseDiscountWindow(productData);
  if (!discountWindow.ok) {
    return { success: false, message: discountWindow.message };
  }
  if (
    !isDiscountWindowOrdered(discountWindow.startsAt, discountWindow.endsAt)
  ) {
    return { success: false, message: DISCOUNT_WINDOW_ORDER_ERROR };
  }

  let createdSlug: string | undefined;
  let createdProductId: number | undefined;

  try {
    await db.transaction(async (tx) => {
      const insertData = {
        ...productData,
        ...descriptionFields.fields,
        availableDate:
          productData.availableDate != null
            ? normalizeAvailableDate(productData.availableDate)
            : productData.availableDate,
        discountStartsAt: discountWindow.startsAt,
        discountEndsAt: discountWindow.endsAt,
      } as Omit<typeof productData, "discountStartsAt" | "discountEndsAt"> &
        Partial<DescriptionFields> & {
          availableDate?: Date | null;
          discountStartsAt?: Date | null;
          discountEndsAt?: Date | null;
        };

      if (productData.productCategoryId != null) {
        await assertProductCategoryInSection(
          tx,
          productData.productCategoryId,
          productData.storeCategory ?? "merch",
        );
      }

      const baseSlug = slugifyName(productData.name);
      const slug = await ensureUniqueSlug(tx, baseSlug);
      const [product] = await tx
        .insert(products)
        .values({ ...insertData, slug })
        .returning();
      createdSlug = product.slug;
      createdProductId = product.id;

      await syncMerchCollections(
        tx,
        product.id,
        collectionIds,
        product.storeCategory,
      );

      await syncProductImages(tx, product.id, imagePayloads);
      await syncProductVariants(
        tx,
        product.id,
        normalizedVariants.options,
        normalizedVariants.variants,
      );
    });
  } catch (error) {
    console.error(error);
    if (
      error instanceof Error &&
      (error.cause === "variant_in_active_cart" ||
        error.cause === "variant_in_order" ||
        error.cause === "product_input")
    ) {
      return { success: false, message: error.message };
    }
    return { success: false, message: "No se pudo crear el producto." };
  }

  revalidatePath("/dashboard/store/products");
  revalidatePath("/dashboard/store/analytics");
  if (createdSlug) {
    revalidatePath(`/store/products/${createdSlug}`);
  }
  revalidateStorefrontPaths();
  return {
    success: true,
    message: "Producto creado correctamente.",
    productId: createdProductId,
  };
}

export async function updateProduct(id: number, data: NewProductData) {
  const currentProfile = await getCurrentUserProfile();
  if (!currentProfile || currentProfile.role !== "admin") {
    return {
      success: false,
      message: "No tienes permisos para realizar esta acción.",
    };
  }

  const {
    imagePayloads = [],
    variantOptions,
    variants,
    collectionIds,
    descriptionJson,
    ...productData
  } = data;
  const descriptionFields = await resolveDescriptionFields(descriptionJson);
  if (!descriptionFields.ok) {
    return { success: false, message: descriptionFields.message };
  }
  const normalizedVariants = normalizeVariantInputs(variantOptions, variants);
  const costValidationError = validateProductCostData(
    productData,
    normalizedVariants,
  );
  if (costValidationError)
    return { success: false, message: costValidationError };
  const lowStockValidationError = validateProductLowStockData(
    productData,
    normalizedVariants,
  );
  if (lowStockValidationError)
    return { success: false, message: lowStockValidationError };
  const rentalValidationError = validateNewProductRentalData(
    productData,
    normalizedVariants,
  );
  if (rentalValidationError) {
    return { success: false, message: rentalValidationError };
  }
  if (normalizedVariants.variants.length > 0) {
    productData.stock = 0;
  }

  if (productData.availableDate) {
    productData.availableDate = normalizeAvailableDate(
      productData.availableDate,
    );
  }

  const discountWindow = parseDiscountWindow(productData);
  if (!discountWindow.ok) {
    return { success: false, message: discountWindow.message };
  }

  let previousSlug: string | undefined;
  let nextSlug: string | undefined;

  try {
    await db.transaction(async (tx) => {
      // Locked before it is read: the category check and the stored side of
      // the discount window below must hold until this update commits, so a
      // concurrent edit cannot move the product to the other section in
      // between.
      await tx
        .select({ id: products.id })
        .from(products)
        .where(eq(products.id, id))
        .for("update");
      const existing = await tx.query.products.findFirst({
        where: eq(products.id, id),
      });
      if (!existing) {
        throw new Error("Product not found");
      }
      previousSlug = existing.slug;

      const updateData = {
        ...productData,
        ...descriptionFields.fields,
        availableDate:
          productData.availableDate != null
            ? normalizeAvailableDate(productData.availableDate)
            : productData.availableDate,
        discountStartsAt: discountWindow.startsAt,
        discountEndsAt: discountWindow.endsAt,
        updatedAt: new Date(),
      } as Omit<typeof productData, "discountStartsAt" | "discountEndsAt"> &
        Partial<DescriptionFields> & {
          availableDate?: Date | null;
          discountStartsAt?: Date | null;
          discountEndsAt?: Date | null;
          updatedAt: Date;
          slug?: string;
        };

      // A side this update leaves alone is checked against the stored one.
      const nextStartsAt =
        discountWindow.startsAt === undefined
          ? existing.discountStartsAt
          : discountWindow.startsAt;
      const nextEndsAt =
        discountWindow.endsAt === undefined
          ? existing.discountEndsAt
          : discountWindow.endsAt;
      if (!isDiscountWindowOrdered(nextStartsAt, nextEndsAt)) {
        throw productInputError(DISCOUNT_WINDOW_ORDER_ERROR);
      }

      const nextStoreCategory =
        productData.storeCategory ?? existing.storeCategory;
      if (productData.productCategoryId === undefined) {
        // Moving a product to the other section leaves its category behind.
        if (
          existing.productCategoryId != null &&
          nextStoreCategory !== existing.storeCategory
        ) {
          updateData.productCategoryId = null;
        }
      } else if (productData.productCategoryId !== null) {
        await assertProductCategoryInSection(
          tx,
          productData.productCategoryId,
          nextStoreCategory,
        );
      }

      if (productData.name !== existing.name) {
        const baseSlug = slugifyName(productData.name);
        nextSlug = await ensureUniqueSlug(tx, baseSlug, id, id);
        updateData.slug = nextSlug;
      }

      const placement = await snapshotPlacements(tx, [id]);
      const bundleProblem = await watchBundlePrices(tx, [id]);
      await tx.update(products).set(updateData).where(eq(products.id, id));
      // A product that changed category or section starts over at position 0.
      await resetMovedProductPositions(tx, placement);
      await syncMerchCollections(
        tx,
        id,
        collectionIds,
        productData.storeCategory ?? existing.storeCategory,
      );
      await syncProductImages(tx, id, imagePayloads);
      await syncProductVariants(
        tx,
        id,
        normalizedVariants.options,
        normalizedVariants.variants,
      );
      // After the variants too: their prices count toward a bundle's.
      const bundleMessage = await bundleProblem();
      if (bundleMessage) throw productInputError(bundleMessage);
    });
  } catch (error) {
    console.error(error);
    if (
      error instanceof Error &&
      (error.cause === "variant_in_active_cart" ||
        error.cause === "variant_in_order" ||
        error.cause === "variant_in_bundle" ||
        error.cause === "product_input")
    ) {
      return { success: false, message: error.message };
    }
    return { success: false, message: "No se pudo actualizar el producto." };
  }

  revalidatePath("/dashboard/store/products");
  revalidatePath("/dashboard/store/analytics");
  if (previousSlug) {
    revalidatePath(`/store/products/${previousSlug}`);
  }
  if (nextSlug && nextSlug !== previousSlug) {
    revalidatePath(`/store/products/${nextSlug}`);
  }
  revalidateStorefrontPaths();
  return { success: true, message: "Producto actualizado correctamente." };
}

export async function deleteProduct(id: number) {
  const currentProfile = await getCurrentUserProfile();
  if (!currentProfile || currentProfile.role !== "admin") {
    return {
      success: false,
      message: "No tienes permisos para realizar esta acción.",
    };
  }

  let deletedSlug: string | undefined;
  try {
    const blockedMessage = await db.transaction(async (tx) => {
      // Locked before the checks, so a bundle edit or checkout that references
      // this product either commits first (and is seen) or waits for the delete.
      const [row] = await tx
        .select({ slug: products.slug })
        .from(products)
        .where(eq(products.id, id))
        .for("update");

      const [bundleReference] = await findBundleProductReferences(tx, [id]);
      if (bundleReference) {
        return `Este producto forma parte del combo "${bundleReference.bundleName}". Quitalo del combo antes de eliminarlo.`;
      }
      // Its order lines would cascade away while their bundle keeps its total.
      const [bundleOrderReference] = await findBundleOrderProductReferences(
        tx,
        [id],
      );
      if (bundleOrderReference) {
        return "Este producto se vendió dentro de un combo y esos pedidos lo necesitan. Ocultalo de la tienda en lugar de eliminarlo.";
      }

      await tx.delete(products).where(eq(products.id, id));
      deletedSlug = row?.slug;
      return null;
    });
    if (blockedMessage) {
      return { success: false, message: blockedMessage };
    }
  } catch (error) {
    console.error(error);
    return { success: false, message: "No se pudo eliminar el producto." };
  }

  revalidatePath("/dashboard/store/products");
  revalidatePath("/dashboard/store/analytics");
  if (deletedSlug) {
    revalidatePath(`/store/products/${deletedSlug}`);
  }
  revalidateStorefrontPaths();
  return { success: true, message: "Producto eliminado correctamente." };
}

export async function toggleProductVisibility(
  id: number,
  isVisible: boolean,
): Promise<{ success: boolean; message: string }> {
  const currentProfile = await getCurrentUserProfile();
  if (!currentProfile || currentProfile.role !== "admin") {
    return {
      success: false,
      message: "No tienes permisos para realizar esta acción.",
    };
  }

  try {
    const [updated] = await db
      .update(products)
      .set({ isVisible, updatedAt: new Date() })
      .where(eq(products.id, id))
      .returning({ slug: products.slug });

    if (!updated) {
      return { success: false, message: "Producto no encontrado." };
    }

    revalidatePath(`/store/products/${updated.slug}`);
  } catch (error) {
    console.error(error);
    return { success: false, message: "No se pudo actualizar la visibilidad." };
  }

  revalidatePath("/dashboard/store/products");
  revalidateStorefrontPaths();
  return {
    success: true,
    message: isVisible ? "Producto visible." : "Producto oculto.",
  };
}

export async function updateProductStock(
  id: number,
  stock: number | null,
): Promise<{ success: boolean; message: string }> {
  const currentProfile = await getCurrentUserProfile();
  if (!currentProfile || currentProfile.role !== "admin") {
    return {
      success: false,
      message: "No tienes permisos para realizar esta acción.",
    };
  }

  try {
    const variantCount = await db
      .select({ id: productVariants.id })
      .from(productVariants)
      .where(eq(productVariants.productId, id))
      .limit(1);
    if (variantCount.length > 0) {
      return {
        success: false,
        message:
          "Este producto usa variantes. Edita el stock desde sus variantes.",
      };
    }

    let validatedStock: number | null = stock;
    if (stock !== null) {
      if (!Number.isFinite(stock) || !Number.isInteger(stock) || stock < 0) {
        return {
          success: false,
          message: "El stock debe ser un numero entero mayor o igual a 0.",
        };
      }
      validatedStock = stock;
    }

    const [updated] = await db
      .update(products)
      .set({ stock: validatedStock, updatedAt: new Date() })
      .where(eq(products.id, id))
      .returning({ slug: products.slug });

    if (!updated) {
      return { success: false, message: "Producto no encontrado." };
    }

    revalidatePath(`/store/products/${updated.slug}`);
    revalidatePath("/dashboard/store/products");
    revalidatePath("/dashboard/store/analytics");
    revalidateStorefrontPaths();
    return { success: true, message: "Stock actualizado." };
  } catch (error) {
    console.error(error);
    return { success: false, message: "No se pudo actualizar el stock." };
  }
}

export async function bulkToggleProductVisibility(
  ids: number[],
  isVisible: boolean,
): Promise<{ success: boolean; message: string; slugs: string[] }> {
  if (ids.length === 0) {
    return {
      success: true,
      message: "No hay productos seleccionados.",
      slugs: [],
    };
  }

  const currentProfile = await getCurrentUserProfile();
  if (!currentProfile || currentProfile.role !== "admin") {
    return {
      success: false,
      message: "No tienes permisos para realizar esta acción.",
      slugs: [],
    };
  }

  let slugs: string[] = [];
  let updatedCount = 0;
  try {
    const updatedRows = await db
      .update(products)
      .set({ isVisible, updatedAt: new Date() })
      .where(inArray(products.id, ids))
      .returning({ id: products.id, slug: products.slug });

    if (updatedRows.length === 0) {
      return {
        success: false,
        message: "No se encontraron productos para actualizar.",
        slugs: [],
      };
    }

    slugs = updatedRows.map((row) => row.slug);
    updatedCount = updatedRows.length;
  } catch (error) {
    console.error(error);
    return {
      success: false,
      message: "No se pudo actualizar la visibilidad.",
      slugs: [],
    };
  }

  revalidatePath("/dashboard/store/products");
  revalidateStorefrontPaths();
  for (const slug of slugs) {
    revalidatePath(`/store/products/${slug}`);
  }

  return {
    success: true,
    message: isVisible
      ? `${updatedCount} productos visibles.`
      : `${updatedCount} productos ocultos.`,
    slugs,
  };
}

export async function bulkDeleteProducts(
  ids: number[],
): Promise<{ success: boolean; message: string }> {
  if (ids.length === 0) {
    return { success: true, message: "No hay productos seleccionados." };
  }

  const currentProfile = await getCurrentUserProfile();
  if (!currentProfile || currentProfile.role !== "admin") {
    return {
      success: false,
      message: "No tienes permisos para realizar esta acción.",
    };
  }

  let deletedSlugs: string[] = [];
  let deletedCount = 0;
  try {
    const blockedMessage = await db.transaction(async (tx) => {
      // Same lock-then-check as deleteProduct; id order keeps overlapping bulk
      // deletes from deadlocking.
      await tx
        .select({ id: products.id })
        .from(products)
        .where(inArray(products.id, ids))
        .orderBy(asc(products.id))
        .for("update");

      const [bundleReference] = await findBundleProductReferences(tx, ids);
      if (bundleReference) {
        return `Un producto seleccionado forma parte del combo "${bundleReference.bundleName}". Quitalo del combo antes de eliminarlo.`;
      }
      const [bundleOrderReference] = await findBundleOrderProductReferences(
        tx,
        ids,
      );
      if (bundleOrderReference) {
        return "Un producto seleccionado se vendió dentro de un combo y esos pedidos lo necesitan. Ocultalo de la tienda en lugar de eliminarlo.";
      }

      const deletedRows = await tx
        .delete(products)
        .where(inArray(products.id, ids))
        .returning({ slug: products.slug });
      deletedSlugs = deletedRows.map((row) => row.slug);
      deletedCount = deletedRows.length;
      return null;
    });
    if (blockedMessage) {
      return { success: false, message: blockedMessage };
    }
  } catch (error) {
    console.error(error);
    return { success: false, message: "No se pudo eliminar los productos." };
  }

  revalidatePath("/dashboard/store/products");
  revalidatePath("/dashboard/store/analytics");
  for (const slug of deletedSlugs) {
    revalidatePath(`/store/products/${slug}`);
  }
  revalidateStorefrontPaths();
  return { success: true, message: `${deletedCount} productos eliminados.` };
}

export async function fetchLowStockProducts({
  storeCategory,
}: {
  /** Low stock is current inventory, so it filters the product's own category. */
  storeCategory?: StoreCategory;
} = {}): Promise<LowStockEntry[]> {
  const currentProfile = await getCurrentUserProfile();
  if (!currentProfile || currentProfile.role !== "admin") return [];

  try {
    const allProducts = await db.query.products.findMany({
      ...buildProductQuery({ storeCategory }),
      orderBy: [asc(products.name)],
    });

    const entries: LowStockEntry[] = [];
    for (const product of allProducts) {
      if ((product.variants?.length ?? 0) > 0) {
        for (const variant of product.variants ?? []) {
          if (variant.isVisible && isLowStockLevel(variant)) {
            const label = variant.selections
              .map(
                (selection) =>
                  `${selection.option.name}: ${selection.optionValue.value}`,
              )
              .join(" / ");
            entries.push({
              productId: product.id,
              productName: product.name,
              variantId: variant.id,
              variantLabel: label || null,
              stock: variant.stock,
            });
          }
        }
      } else if (
        isLowStockLevel({
          stock: product.stock ?? 0,
          lowStockThreshold: product.lowStockThreshold,
        })
      ) {
        entries.push({
          productId: product.id,
          productName: product.name,
          variantId: null,
          variantLabel: null,
          stock: product.stock ?? 0,
        });
      }
    }

    return entries.sort((a, b) => a.stock - b.stock);
  } catch (error) {
    console.error(error);
    return [];
  }
}
