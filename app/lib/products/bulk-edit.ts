import { DateTime } from "luxon";
import { z } from "zod";

import { formatDisplayDate, formatMoney } from "@/app/lib/formatters";
import { validatedDiscount } from "@/app/lib/orders/utils";
import {
  parseStoreDateTimeLocal,
  toStoreDateTimeLocal,
} from "@/app/lib/schedule-time";
import { isProductLowStock } from "@/app/lib/products/low-stock";
import { getProductEffectiveStock } from "@/app/lib/products/variants";
import type { BaseProductWithImages } from "@/app/lib/products/definitions";
import {
  getStoreCategoryBadgeLabel,
  type StoreCategory,
} from "@/app/lib/store/category";

/*
 * Everything the bulk tools on the admin products list share between the
 * browser and the server: the list row, the discount rules, the spreadsheet's
 * draft, its diff and its validation. Client-safe: never import `db` here.
 */

/** How many products one bulk action or one spreadsheet may carry. */
export const BULK_MAX_PRODUCTS = 500;

export const BULK_EDIT_PATH = "/dashboard/store/products/bulk-edit";
export const BULK_EDIT_IDS_PARAM = "ids";

export type DiscountUnit = "percentage" | "amount";
export type ProductStatus = "available" | "presale" | "sale";

export const PRODUCT_STATUS_LABELS: Record<ProductStatus, string> = {
  available: "Disponible",
  presale: "Preventa",
  sale: "En oferta",
};

export const PRODUCT_STATUS_OPTIONS = (
  Object.keys(PRODUCT_STATUS_LABELS) as ProductStatus[]
).map((value) => ({ value, label: PRODUCT_STATUS_LABELS[value] }));

/* ------------------------------------------------------------------ list */

export type CollectionOption = { id: number; name: string };
export type CampaignOption = { id: number; name: string };

/** A product as the admin list shows it. */
export type ProductListRow = BaseProductWithImages & {
  productCategoryName: string | null;
  collectionIds: number[];
  collectionNames: string[];
};

export type StockState = "low" | "out";

export const STOCK_STATE_OPTIONS: { value: StockState; label: string }[] = [
  { value: "low", label: "Stock bajo" },
  { value: "out", label: "Agotado" },
];

/** Value of the "no category" option in the category filter. */
export const NO_PRODUCT_CATEGORY = "none";

export type ProductListFilters = {
  search: string;
  productCategory: string[];
  collection: string[];
  status: string[];
  stock: string[];
};

export const EMPTY_PRODUCT_LIST_FILTERS: ProductListFilters = {
  search: "",
  productCategory: [],
  collection: [],
  status: [],
  stock: [],
};

export function matchesProductCategory(
  row: Pick<ProductListRow, "productCategoryId">,
  values: readonly string[],
): boolean {
  if (values.length === 0) return true;
  return values.includes(
    row.productCategoryId == null
      ? NO_PRODUCT_CATEGORY
      : String(row.productCategoryId),
  );
}

export function matchesCollection(
  row: Pick<ProductListRow, "collectionIds">,
  values: readonly string[],
): boolean {
  if (values.length === 0) return true;
  return row.collectionIds.some((id) => values.includes(String(id)));
}

/**
 * "Stock bajo" is the dashboard's alert, sold-out products included, so the
 * list a stock alert links to is the list this filter shows.
 */
export function matchesStockState(
  row: Pick<BaseProductWithImages, "stock" | "lowStockThreshold" | "variants">,
  values: readonly string[],
): boolean {
  if (values.length === 0) return true;
  return (
    (values.includes("low") && isProductLowStock(row)) ||
    (values.includes("out") && getProductEffectiveStock(row) === 0)
  );
}

export function matchesProductListFilters(
  row: ProductListRow,
  filters: ProductListFilters,
): boolean {
  const term = filters.search.trim().toLocaleLowerCase("es");
  if (term && !row.name.toLocaleLowerCase("es").includes(term)) return false;
  if (filters.status.length > 0 && !filters.status.includes(row.status))
    return false;
  return (
    matchesProductCategory(row, filters.productCategory) &&
    matchesCollection(row, filters.collection) &&
    matchesStockState(row, filters.stock)
  );
}

/**
 * Which store sections a selection spans. Categories belong to one section
 * and collections only exist in Tiendita, so some bulk actions need one.
 */
export function selectionSections(
  rows: readonly { storeCategory: StoreCategory }[],
): StoreCategory[] {
  return [...new Set(rows.map((row) => row.storeCategory))];
}

export const MIXED_SECTIONS_REASON =
  "La selección mezcla productos de Tiendita y de Insumos. Elegí productos de una sola tienda para cambiar la categoría.";
export const COLLECTIONS_MERCH_ONLY_REASON =
  "Las colecciones son solo de Tiendita. Quitá de la selección los productos de Insumos.";

export function categoryActionBlockedReason(
  rows: readonly { storeCategory: StoreCategory }[],
): string | null {
  return selectionSections(rows).length > 1 ? MIXED_SECTIONS_REASON : null;
}

export const CAMPAIGNS_MERCH_ONLY_REASON =
  "Las campañas son solo de Tiendita. Quitá de la selección los productos de Insumos.";

export function campaignActionBlockedReason(
  rows: readonly { storeCategory: StoreCategory }[],
): string | null {
  return rows.some((row) => row.storeCategory !== "merch")
    ? CAMPAIGNS_MERCH_ONLY_REASON
    : null;
}

export function collectionActionBlockedReason(
  rows: readonly { storeCategory: StoreCategory }[],
): string | null {
  return rows.some((row) => row.storeCategory !== "merch")
    ? COLLECTIONS_MERCH_ONLY_REASON
    : null;
}

export function bulkEditHref(ids: readonly number[]): string {
  return `${BULK_EDIT_PATH}?${BULK_EDIT_IDS_PARAM}=${ids.join(",")}`;
}

/** Reads `?ids=1,2,3`: positive integers, de-duplicated, capped. */
export function parseBulkEditIds(
  value: string | string[] | undefined,
): number[] {
  const raw = (Array.isArray(value) ? value.join(",") : (value ?? "")).split(
    ",",
  );
  const ids = new Set<number>();
  for (const part of raw) {
    if (!/^\d+$/.test(part.trim())) continue;
    const id = Number(part);
    if (Number.isSafeInteger(id) && id > 0) ids.add(id);
    if (ids.size >= BULK_MAX_PRODUCTS) break;
  }
  return [...ids];
}

/* -------------------------------------------------------------- discounts */

export function discountedPrice(
  price: number,
  discount: number,
  unit: DiscountUnit,
): number {
  if (!discount) return price;
  const valid = validatedDiscount(price, discount, unit);
  return unit === "percentage" ? price * (1 - valid / 100) : price - valid;
}

/**
 * Why this discount cannot go on a product of this price, or null when it can.
 * A discount may never leave the product at Bs0 or below.
 */
export function discountProblem(
  price: number,
  discount: number,
  unit: DiscountUnit,
): string | null {
  if (!Number.isFinite(discount) || discount < 0)
    return "El descuento debe ser un número mayor o igual a 0.";
  if (discount === 0) return null;
  if (unit === "percentage" && discount >= 100)
    return "Un descuento de 100% o más deja el producto en Bs0.";
  if (unit === "amount" && discount >= price)
    return `Un descuento de ${formatMoney(discount)} deja en Bs0 un producto de ${formatMoney(price)}.`;
  return null;
}

export function formatDiscount(discount: number, unit: DiscountUnit): string {
  return unit === "percentage"
    ? `${discount.toLocaleString("es-BO", { maximumFractionDigits: 2 })}%`
    : formatMoney(discount);
}

/** `yyyy-MM-ddTHH:mm` on La Paz's clock, as a `datetime-local` input holds it. */
export function toWallTime(date: Date | null | undefined): string {
  return date ? toStoreDateTimeLocal(date) : "";
}

/** Null for an empty value; undefined for one that is not a date. */
export function fromWallTime(value: string): Date | null | undefined {
  const trimmed = value.trim();
  if (!trimmed) return null;
  return parseStoreDateTimeLocal(trimmed) ?? undefined;
}

/*
 * A presale's availability date is a day, not an instant. The product form
 * sends `yyyy-MM-dd` and the product actions store noon UTC of that day
 * (08:00 in La Paz), so it reads back as the same day on either clock. The
 * spreadsheet keeps to that exactly.
 */

/** The stored date as a `date` input holds it; empty when there is none. */
export function toAvailableDateInput(date: Date | null | undefined): string {
  return date ? toStoreDateTimeLocal(date).slice(0, 10) : "";
}

/** Null when the value is not a real `yyyy-MM-dd` day. */
export function parseAvailableDateInput(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  // Rejects days that do not exist, such as the 31st of June.
  if (!DateTime.fromISO(value, { zone: "utc" }).isValid) return null;
  return new Date(`${value}T12:00:00.000Z`);
}

export const AVAILABLE_DATE_REQUIRED =
  "Poné la fecha de disponibilidad en esta fila.";
export const AVAILABLE_DATE_PRESALE_ONLY = "Solo para productos en preventa.";
export const AVAILABLE_DATE_INVALID = "Esa fecha no es válida.";

export function windowProblem(startsAt: string, endsAt: string): string | null {
  const start = fromWallTime(startsAt);
  const end = fromWallTime(endsAt);
  if (start === undefined || end === undefined)
    return "La fecha de vigencia no es válida.";
  if (start && end && end <= start)
    return "La vigencia tiene que terminar después de empezar.";
  return null;
}

const WINDOW_DATE: Intl.DateTimeFormatOptions = {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
};

/** Null when the discount has no window. */
export function formatDiscountWindow(
  startsAt: Date | null | undefined,
  endsAt: Date | null | undefined,
): string | null {
  if (startsAt && endsAt)
    return `${formatDisplayDate(startsAt, WINDOW_DATE)} al ${formatDisplayDate(endsAt, WINDOW_DATE)}`;
  if (startsAt) return `Desde el ${formatDisplayDate(startsAt, WINDOW_DATE)}`;
  if (endsAt) return `Hasta el ${formatDisplayDate(endsAt, WINDOW_DATE)}`;
  return null;
}

/* ----------------------------------------------------- bulk action inputs */

const idsSchema = z
  .array(z.number().int().positive())
  .min(1, "No hay productos seleccionados.")
  .max(BULK_MAX_PRODUCTS, `Elegí hasta ${BULK_MAX_PRODUCTS} productos por vez.`)
  .transform((ids) => [...new Set(ids)]);

const priceSchema = z
  .number({ error: "Escribí un precio." })
  .finite("Escribí un precio.")
  .min(0, "El precio no puede ser negativo.")
  .max(1_000_000, "El precio es demasiado alto.");

const discountUnitSchema = z.enum(["percentage", "amount"]);
const wallTimeSchema = z
  .string()
  .trim()
  .max(32)
  .refine((value) => fromWallTime(value) !== undefined, {
    message: "La fecha de vigencia no es válida.",
  });

export const bulkPriceSchema = z.object({ ids: idsSchema, price: priceSchema });

export const bulkDiscountSchema = z
  .object({
    ids: idsSchema,
    discount: z
      .number({ error: "Escribí el descuento." })
      .finite("Escribí el descuento.")
      .positive("El descuento debe ser mayor a 0."),
    discountUnit: discountUnitSchema,
    /** Store wall time; empty leaves that side open. */
    startsAt: wallTimeSchema.default(""),
    endsAt: wallTimeSchema.default(""),
  })
  .superRefine((value, ctx) => {
    const problem = windowProblem(value.startsAt, value.endsAt);
    if (problem)
      ctx.addIssue({ code: "custom", message: problem, path: ["endsAt"] });
  });

export const bulkIdsSchema = z.object({ ids: idsSchema });

export const bulkCategorySchema = z.object({
  ids: idsSchema,
  /** Null clears the category. */
  productCategoryId: z.number().int().positive().nullable(),
});

export const bulkCollectionSchema = z.object({
  ids: idsSchema,
  collectionId: z.number().int().positive(),
  mode: z.enum(["add", "remove"]),
});

export const bulkCampaignSchema = z.object({
  ids: idsSchema,
  campaignId: z.number().int().positive(),
  mode: z.enum(["add", "remove"]),
});

export type BulkPriceInput = z.input<typeof bulkPriceSchema>;
export type BulkDiscountInput = z.input<typeof bulkDiscountSchema>;
export type BulkIdsInput = z.input<typeof bulkIdsSchema>;
export type BulkCategoryInput = z.input<typeof bulkCategorySchema>;
export type BulkCollectionInput = z.input<typeof bulkCollectionSchema>;
export type BulkCampaignInput = z.input<typeof bulkCampaignSchema>;

export type BulkActionResult = {
  success: boolean;
  message: string;
  /** Rows the action wrote. Zero whenever it failed. */
  changed: number;
};

/* ------------------------------------------------------------ spreadsheet */

export type SheetVariant = {
  id: number;
  productId: number;
  label: string;
  /** Null inherits the product's price. */
  price: number | null;
  stock: number;
};

export type SheetProduct = {
  id: number;
  name: string;
  /** Its main image, to tell apart products with similar names. */
  imageUrl: string | null;
  storeCategory: StoreCategory;
  /** `yyyy-MM-dd`, empty when the product has none. "Preventa" needs one. */
  availableDate: string;
  isFeatured: boolean;
  productCategoryId: number | null;
  price: number;
  discount: number;
  discountUnit: DiscountUnit;
  /** Store wall time, empty when that side is open. */
  discountStartsAt: string;
  discountEndsAt: string;
  stock: number | null;
  status: ProductStatus;
  collectionIds: number[];
  variants: SheetVariant[];
};

export type SheetCategoryOption = {
  id: number;
  name: string;
  storeCategory: StoreCategory;
};

export type ProductDraft = {
  productCategoryId: number | null;
  price: string;
  discount: string;
  discountUnit: DiscountUnit;
  discountStartsAt: string;
  discountEndsAt: string;
  stock: string;
  status: ProductStatus;
  /** `yyyy-MM-dd` or empty. Only a row in presale can change it. */
  availableDate: string;
  isFeatured: boolean;
  collectionIds: number[];
};

export type VariantDraft = { price: string; stock: string };

export type SheetDraft = {
  products: Record<number, ProductDraft>;
  variants: Record<number, VariantDraft>;
};

export const PRODUCT_SHEET_FIELDS = [
  "category",
  "price",
  "discount",
  "window",
  "stock",
  "status",
  "availableDate",
  "featured",
  "collections",
] as const;
export type ProductSheetField = (typeof PRODUCT_SHEET_FIELDS)[number];
export type VariantSheetField = "price" | "stock";
export type SheetField = ProductSheetField;

export const SHEET_FIELD_LABELS: Record<ProductSheetField, string> = {
  category: "Categoría",
  price: "Precio",
  discount: "Descuento",
  window: "Vigencia",
  stock: "Stock",
  status: "Estado",
  availableDate: "Fecha de disponibilidad",
  featured: "Destacado",
  collections: "Colección",
};

export type SheetCellRef =
  | { kind: "product"; id: number; field: ProductSheetField }
  | { kind: "variant"; id: number; field: VariantSheetField };

export function sheetCellKey(cell: SheetCellRef): string {
  return `${cell.kind === "product" ? "p" : "v"}:${cell.id}:${cell.field}`;
}

export type SheetCellError = SheetCellRef & {
  /** What the row is called on screen, so the message can name it. */
  rowLabel: string;
  message: string;
};

export function describeSheetError(error: SheetCellError): string {
  return `${error.rowLabel}, ${SHEET_FIELD_LABELS[error.field].toLowerCase()}: ${error.message}`;
}

function numberToInput(value: number | null | undefined): string {
  return value == null ? "" : String(value);
}

export function toSheetDraft(products: readonly SheetProduct[]): SheetDraft {
  const draft: SheetDraft = { products: {}, variants: {} };
  for (const product of products) {
    draft.products[product.id] = {
      productCategoryId: product.productCategoryId,
      price: numberToInput(product.price),
      discount: product.discount ? numberToInput(product.discount) : "",
      discountUnit: product.discountUnit,
      discountStartsAt: product.discountStartsAt,
      discountEndsAt: product.discountEndsAt,
      stock: numberToInput(product.stock ?? 0),
      status: product.status,
      availableDate: product.availableDate,
      isFeatured: product.isFeatured,
      collectionIds: [...product.collectionIds].sort((a, b) => a - b),
    };
    for (const variant of product.variants) {
      draft.variants[variant.id] = {
        price: numberToInput(variant.price),
        stock: numberToInput(variant.stock),
      };
    }
  }
  return draft;
}

/** Accepts the comma a Spanish keyboard types for decimals. */
export function parseSheetNumber(value: string): number | null | undefined {
  const trimmed = value.trim().replace(",", ".");
  if (!trimmed) return null;
  if (!/^-?\d+(\.\d+)?$/.test(trimmed)) return undefined;
  return Number(trimmed);
}

/** "120" and "120.0" are the same cell; "abc" only equals itself. */
function sameNumberText(a: string, b: string): boolean {
  const left = parseSheetNumber(a);
  const right = parseSheetNumber(b);
  if (left === undefined || right === undefined) return a.trim() === b.trim();
  return left === right;
}

function sameIds(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((id) => set.has(id));
}

function discountIsZero(value: string): boolean {
  const parsed = parseSheetNumber(value);
  return parsed === null || parsed === 0;
}

export function isProductFieldChanged(
  field: ProductSheetField,
  before: ProductDraft,
  after: ProductDraft,
): boolean {
  switch (field) {
    case "category":
      return before.productCategoryId !== after.productCategoryId;
    case "price":
      return !sameNumberText(before.price, after.price);
    case "discount":
      // Without a value the unit is not a difference anyone can see.
      if (discountIsZero(before.discount) && discountIsZero(after.discount))
        return false;
      return (
        !sameNumberText(before.discount, after.discount) ||
        before.discountUnit !== after.discountUnit
      );
    case "window":
      return (
        before.discountStartsAt !== after.discountStartsAt ||
        before.discountEndsAt !== after.discountEndsAt
      );
    case "stock":
      return !sameNumberText(before.stock, after.stock);
    case "status":
      return before.status !== after.status;
    case "availableDate":
      // The cell is locked outside presale, so nothing there is an edit.
      return (
        after.status === "presale" &&
        before.availableDate !== after.availableDate
      );
    case "featured":
      return before.isFeatured !== after.isFeatured;
    case "collections":
      return !sameIds(before.collectionIds, after.collectionIds);
  }
}

/** Every cell whose draft differs from the saved value, in screen order. */
export function changedSheetCells(
  products: readonly SheetProduct[],
  baseline: SheetDraft,
  draft: SheetDraft,
): SheetCellRef[] {
  const cells: SheetCellRef[] = [];
  for (const product of products) {
    const before = baseline.products[product.id];
    const after = draft.products[product.id];
    if (before && after) {
      for (const field of PRODUCT_SHEET_FIELDS) {
        if (isProductFieldChanged(field, before, after))
          cells.push({ kind: "product", id: product.id, field });
      }
    }
    for (const variant of product.variants) {
      const variantBefore = baseline.variants[variant.id];
      const variantAfter = draft.variants[variant.id];
      if (!variantBefore || !variantAfter) continue;
      if (!sameNumberText(variantBefore.price, variantAfter.price))
        cells.push({ kind: "variant", id: variant.id, field: "price" });
      if (!sameNumberText(variantBefore.stock, variantAfter.stock))
        cells.push({ kind: "variant", id: variant.id, field: "stock" });
    }
  }
  return cells;
}

const sheetProductPatchSchema = z.object({
  id: z.number().int().positive(),
  productCategoryId: z.number().int().positive().nullable().optional(),
  price: z.number().finite().optional(),
  discount: z
    .object({ value: z.number().finite(), unit: discountUnitSchema })
    .optional(),
  window: z
    .object({ startsAt: wallTimeSchema, endsAt: wallTimeSchema })
    .optional(),
  stock: z.number().finite().optional(),
  status: z.enum(["available", "presale", "sale"]).optional(),
  /** `yyyy-MM-dd`. Never sent empty: a presale cannot lose its date. */
  availableDate: z.string().trim().max(10).optional(),
  isFeatured: z.boolean().optional(),
  collectionIds: z.array(z.number().int().positive()).max(200).optional(),
});

const sheetVariantPatchSchema = z.object({
  id: z.number().int().positive(),
  productId: z.number().int().positive(),
  /** Null goes back to inheriting the product's price. */
  price: z.number().finite().nullable().optional(),
  stock: z.number().finite().optional(),
});

/** Only the cells that changed. */
export const sheetPatchSchema = z
  .object({
    products: z.array(sheetProductPatchSchema).max(BULK_MAX_PRODUCTS),
    variants: z.array(sheetVariantPatchSchema).max(BULK_MAX_PRODUCTS * 20),
  })
  .refine((patch) => patch.products.length + patch.variants.length > 0, {
    message: "No hay cambios para guardar.",
  });

export type SheetProductPatch = z.infer<typeof sheetProductPatchSchema>;
export type SheetVariantPatch = z.infer<typeof sheetVariantPatchSchema>;
export type SheetPatch = z.infer<typeof sheetPatchSchema>;

/** What a product row would hold once its patch is applied. */
export type ProductSheetState = {
  id: number;
  name: string;
  storeCategory: StoreCategory;
  hasVariants: boolean;
  status: ProductStatus;
  /** `yyyy-MM-dd`, empty when the product has none. */
  availableDate: string;
  price: number;
  discount: number;
  discountUnit: DiscountUnit;
  discountStartsAt: string;
  discountEndsAt: string;
};

export type SheetValidationContext = {
  /** Section of each known category. */
  categorySections: ReadonlyMap<number, StoreCategory>;
  collectionIds: ReadonlySet<number>;
};

/**
 * The rules of one product row, run on the patch against the row it lands on.
 * The browser runs them before sending and the server runs them again, inside
 * the transaction, against the locked rows.
 */
export function validateProductPatch(
  current: ProductSheetState,
  patch: SheetProductPatch,
  context: SheetValidationContext,
): SheetCellError[] {
  const errors: SheetCellError[] = [];
  const fail = (field: ProductSheetField, message: string) =>
    errors.push({
      kind: "product",
      id: current.id,
      field,
      rowLabel: current.name,
      message,
    });

  if (patch.productCategoryId != null) {
    const section = context.categorySections.get(patch.productCategoryId);
    if (!section) fail("category", "Esa categoría ya no existe.");
    else if (section !== current.storeCategory)
      fail(
        "category",
        `Esa categoría es de ${getStoreCategoryBadgeLabel(section)} y el producto es de ${getStoreCategoryBadgeLabel(current.storeCategory)}.`,
      );
  }

  const price = patch.price ?? current.price;
  if (patch.price !== undefined && (patch.price < 0 || patch.price > 1_000_000))
    fail("price", "El precio debe estar entre Bs0 y Bs1.000.000.");

  const discount = patch.discount?.value ?? current.discount;
  const unit = patch.discount?.unit ?? current.discountUnit;
  if (patch.discount !== undefined || patch.price !== undefined) {
    const problem = discountProblem(price, discount, unit);
    // The cell that broke the rule is the one that gets the message.
    if (problem)
      fail(patch.discount !== undefined ? "discount" : "price", problem);
  }

  if (patch.window !== undefined) {
    const problem = windowProblem(patch.window.startsAt, patch.window.endsAt);
    if (problem) fail("window", problem);
  }

  if (patch.stock !== undefined) {
    if (current.hasVariants)
      fail(
        "stock",
        "Este producto usa variantes. Cambiá el stock en cada variante.",
      );
    else if (!Number.isInteger(patch.stock) || patch.stock < 0)
      fail("stock", "El stock debe ser un número entero mayor o igual a 0.");
  }

  // Preventa is valid when the row ends up with a date: the one it already
  // had, or one arriving in this same patch.
  const status = patch.status ?? current.status;
  if (patch.availableDate !== undefined) {
    if (status !== "presale")
      fail("availableDate", AVAILABLE_DATE_PRESALE_ONLY);
    else if (!parseAvailableDateInput(patch.availableDate))
      fail(
        "availableDate",
        patch.availableDate === ""
          ? AVAILABLE_DATE_REQUIRED
          : AVAILABLE_DATE_INVALID,
      );
  } else if (patch.status === "presale" && !current.availableDate) {
    fail("availableDate", AVAILABLE_DATE_REQUIRED);
  }

  if (patch.collectionIds !== undefined) {
    if (current.storeCategory !== "merch" && patch.collectionIds.length > 0)
      fail("collections", "Las colecciones son solo de Tiendita.");
    else if (patch.collectionIds.some((id) => !context.collectionIds.has(id)))
      fail("collections", "Una de las colecciones ya no existe.");
  }

  return errors;
}

export function validateVariantPatch(
  rowLabel: string,
  patch: SheetVariantPatch,
): SheetCellError[] {
  const errors: SheetCellError[] = [];
  if (patch.price != null && (patch.price < 0 || patch.price > 1_000_000))
    errors.push({
      kind: "variant",
      id: patch.id,
      field: "price",
      rowLabel,
      message: "El precio debe estar entre Bs0 y Bs1.000.000.",
    });
  if (
    patch.stock !== undefined &&
    (!Number.isInteger(patch.stock) || patch.stock < 0)
  )
    errors.push({
      kind: "variant",
      id: patch.id,
      field: "stock",
      rowLabel,
      message: "El stock debe ser un número entero mayor o igual a 0.",
    });
  return errors;
}

export function variantRowLabel(productName: string, label: string): string {
  return `${productName} (${label})`;
}

export function toProductSheetState(product: SheetProduct): ProductSheetState {
  return {
    id: product.id,
    name: product.name,
    storeCategory: product.storeCategory,
    hasVariants: product.variants.length > 0,
    status: product.status,
    availableDate: product.availableDate,
    price: product.price,
    discount: product.discount,
    discountUnit: product.discountUnit,
    discountStartsAt: product.discountStartsAt,
    discountEndsAt: product.discountEndsAt,
  };
}

const NOT_A_NUMBER = "Escribí un número.";

/**
 * Turns the draft into what gets sent: only changed cells, each parsed and
 * checked. With any error the patch must not be sent.
 */
export function buildSheetPatch(
  products: readonly SheetProduct[],
  baseline: SheetDraft,
  draft: SheetDraft,
  context: SheetValidationContext,
): { patch: SheetPatch; errors: SheetCellError[] } {
  const patch: SheetPatch = { products: [], variants: [] };
  const errors: SheetCellError[] = [];

  for (const product of products) {
    const before = baseline.products[product.id];
    const after = draft.products[product.id];
    if (before && after) {
      const entry: SheetProductPatch = { id: product.id };
      const fail = (field: ProductSheetField, message: string) =>
        errors.push({
          kind: "product",
          id: product.id,
          field,
          rowLabel: product.name,
          message,
        });
      const changed = (field: ProductSheetField) =>
        isProductFieldChanged(field, before, after);

      if (changed("category"))
        entry.productCategoryId = after.productCategoryId;
      if (changed("price")) {
        const price = parseSheetNumber(after.price);
        if (price == null)
          fail("price", price === null ? "Escribí un precio." : NOT_A_NUMBER);
        else entry.price = price;
      }
      if (changed("discount")) {
        const value = parseSheetNumber(after.discount);
        if (value === undefined) fail("discount", NOT_A_NUMBER);
        else entry.discount = { value: value ?? 0, unit: after.discountUnit };
      }
      if (changed("window"))
        entry.window = {
          startsAt: after.discountStartsAt,
          endsAt: after.discountEndsAt,
        };
      if (changed("stock")) {
        const stock = parseSheetNumber(after.stock);
        if (stock == null)
          fail("stock", stock === null ? "Escribí el stock." : NOT_A_NUMBER);
        else entry.stock = stock;
      }
      if (changed("status")) entry.status = after.status;
      if (changed("availableDate")) entry.availableDate = after.availableDate;
      if (changed("featured")) entry.isFeatured = after.isFeatured;
      if (changed("collections")) entry.collectionIds = after.collectionIds;

      if (Object.keys(entry).length > 1) {
        errors.push(
          ...validateProductPatch(toProductSheetState(product), entry, context),
        );
        patch.products.push(entry);
      }
    }

    for (const variant of product.variants) {
      const variantBefore = baseline.variants[variant.id];
      const variantAfter = draft.variants[variant.id];
      if (!variantBefore || !variantAfter) continue;
      const rowLabel = variantRowLabel(product.name, variant.label);
      const entry: SheetVariantPatch = {
        id: variant.id,
        productId: product.id,
      };
      if (!sameNumberText(variantBefore.price, variantAfter.price)) {
        const price = parseSheetNumber(variantAfter.price);
        if (price === undefined)
          errors.push({
            kind: "variant",
            id: variant.id,
            field: "price",
            rowLabel,
            message: NOT_A_NUMBER,
          });
        else entry.price = price;
      }
      if (!sameNumberText(variantBefore.stock, variantAfter.stock)) {
        const stock = parseSheetNumber(variantAfter.stock);
        if (stock == null)
          errors.push({
            kind: "variant",
            id: variant.id,
            field: "stock",
            rowLabel,
            message: stock === null ? "Escribí el stock." : NOT_A_NUMBER,
          });
        else entry.stock = stock;
      }
      if (Object.keys(entry).length > 2) {
        errors.push(...validateVariantPatch(rowLabel, entry));
        patch.variants.push(entry);
      }
    }
  }

  return { patch, errors };
}

export type SheetSaveResult = {
  success: boolean;
  message: string;
  /** Product and variant rows written. Zero whenever it failed. */
  changed: number;
  errors?: SheetCellError[];
};

/* ---------------------------------------------------------- list filters */

export type FilterOption = { value: string; label: string };

/** With both stores on screen, a category says which one it belongs to. */
export function productCategoryFilterOptions(
  categories: readonly SheetCategoryOption[],
  showSection: boolean,
): FilterOption[] {
  return [
    { value: NO_PRODUCT_CATEGORY, label: "Sin categoría" },
    ...categories.map((category) => ({
      value: String(category.id),
      label: showSection
        ? `${category.name} (${getStoreCategoryBadgeLabel(category.storeCategory)})`
        : category.name,
    })),
  ];
}

export function collectionFilterOptions(
  collections: readonly CollectionOption[],
): FilterOption[] {
  return collections.map((collection) => ({
    value: String(collection.id),
    label: collection.name,
  }));
}

/**
 * The category filter a link asked for with `?tipo=`: a category id, or a
 * slug, which the storefront uses and which is only unique within a section.
 */
export function resolveProductCategoryParam(
  value: string | string[] | undefined,
  categories: readonly (SheetCategoryOption & { slug: string })[],
): string[] {
  const first = (Array.isArray(value) ? value[0] : value)?.trim();
  if (!first) return [];
  if (first === NO_PRODUCT_CATEGORY) return [NO_PRODUCT_CATEGORY];
  return categories
    .filter(
      (category) => String(category.id) === first || category.slug === first,
    )
    .map((category) => String(category.id));
}

export type ProductListInitialFilters = Pick<
  ProductListFilters,
  "productCategory" | "stock"
>;

/* -------------------------------------------------- spreadsheet, after save */

/**
 * The rows as they stand once a draft has been saved, so the sheet can go on
 * from there without reloading. Only call it with a draft that validated.
 */
export function applyDraftToProducts(
  products: readonly SheetProduct[],
  draft: SheetDraft,
): SheetProduct[] {
  return products.map((product) => {
    const row = draft.products[product.id];
    if (!row) return product;
    return {
      ...product,
      productCategoryId: row.productCategoryId,
      price: parseSheetNumber(row.price) ?? product.price,
      discount: parseSheetNumber(row.discount) ?? 0,
      discountUnit: row.discountUnit,
      discountStartsAt: row.discountStartsAt,
      discountEndsAt: row.discountEndsAt,
      stock:
        product.variants.length > 0
          ? product.stock
          : (parseSheetNumber(row.stock) ?? product.stock),
      status: row.status,
      // A row outside presale keeps the date it had stored.
      availableDate:
        row.status === "presale" ? row.availableDate : product.availableDate,
      isFeatured: row.isFeatured,
      collectionIds: row.collectionIds,
      variants: product.variants.map((variant) => {
        const variantRow = draft.variants[variant.id];
        if (!variantRow) return variant;
        return {
          ...variant,
          price: parseSheetNumber(variantRow.price) ?? null,
          stock: parseSheetNumber(variantRow.stock) ?? variant.stock,
        };
      }),
    };
  });
}

/* ------------------------------------------------- spreadsheet, keyboard */

/** Columns of the sheet's grid, left to right, after the product name. */
export const SHEET_COLUMNS = PRODUCT_SHEET_FIELDS;

/**
 * The cell an arrow key lands on: the next one in that direction that holds
 * a control, skipping the blanks a variant row leaves. Null at the edge.
 */
export function nextSheetCell(
  hasCell: (row: number, column: number) => boolean,
  size: { rows: number; columns: number },
  from: { row: number; column: number },
  step: { row: number; column: number },
): { row: number; column: number } | null {
  let row = from.row + step.row;
  let column = from.column + step.column;
  while (row >= 0 && row < size.rows && column >= 0 && column < size.columns) {
    if (hasCell(row, column)) return { row, column };
    row += step.row;
    column += step.column;
  }
  return null;
}

/* ------------------------------------------- spreadsheet, column fill */

export const FEATURED_OPTIONS = [
  { value: "yes", label: "Destacado" },
  { value: "no", label: "Sin destacar" },
] as const;

/**
 * What a row's draft becomes when a cell changes. Leaving presale puts the
 * availability date back to the saved one: the cell locks, and a date typed
 * while it was open must not ride along unseen.
 */
export function applyProductDraftPatch(
  row: ProductDraft,
  baseline: ProductDraft | undefined,
  patch: Partial<ProductDraft>,
): ProductDraft {
  const next = { ...row, ...patch };
  if (next.status !== "presale" && baseline)
    next.availableDate = baseline.availableDate;
  return next;
}

/**
 * "Apply to the whole column". An availability date only lands on the rows
 * in presale, the only ones whose cell is open.
 */
export function fillSheetColumn(
  draft: SheetDraft,
  baseline: SheetDraft,
  patch: Partial<ProductDraft>,
): SheetDraft {
  const products: SheetDraft["products"] = {};
  for (const [key, row] of Object.entries(draft.products)) {
    const id = Number(key);
    const skip = "availableDate" in patch && row.status !== "presale";
    products[id] = skip
      ? row
      : applyProductDraftPatch(row, baseline.products[id], patch);
  }
  return { ...draft, products };
}

export const bulkFeaturedSchema = z.object({
  ids: idsSchema,
  isFeatured: z.boolean(),
});
export type BulkFeaturedInput = z.input<typeof bulkFeaturedSchema>;
