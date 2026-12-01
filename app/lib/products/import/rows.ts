import {
  discountProblem,
  type DiscountUnit,
} from "@/app/lib/products/bulk-edit";
import { slugifyName } from "@/app/lib/products/slug";
import {
  STORE_CATEGORY_BADGE_LABELS,
  type StoreCategory,
} from "@/app/lib/store/category";

import {
  formatBs,
  MAX_DESCRIPTION_LENGTH,
  MAX_NAME_LENGTH,
  type ImportOptions,
  type ImportRowInput,
  type ReviewedRow,
} from "./definitions";

/**
 * What each spreadsheet row would do to the catalog. Pure: the caller loads
 * the categories and the products the rows' slugs already belong to, and the
 * same function serves the on-screen review and the import itself, so what
 * the admin confirmed is what gets written.
 *
 * It mirrors the product form's rules (`createProduct` in
 * `app/lib/products/actions.ts`): a name, a price of 0 or more, a cost of 0
 * or more, and a product category that belongs to the product's own store
 * section. Import only makes simple products: no variants, collections or
 * discounts.
 */

export type ProductStatus = "available" | "presale" | "sale";

export type CategoryRef = {
  id: number;
  name: string;
  storeCategory: StoreCategory;
};

export type ExistingProduct = {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  price: number;
  /** The discount it already has; import never writes one. */
  discount: number | null;
  discountUnit: DiscountUnit;
  unitCost: number | null;
  stock: number | null;
  storeCategory: StoreCategory;
  productCategoryId: number | null;
  status: ProductStatus;
  isVisible: boolean;
  hasVariants: boolean;
  imageCount: number;
};

export type ImportContext = {
  categories: CategoryRef[];
  /** Products that already own one of the file's slugs, by slug. */
  existing: Map<string, ExistingProduct>;
};

export type ProductWriteValues = {
  name: string;
  description: string | null;
  price: number;
  unitCost: number | null;
  stock: number;
  storeCategory: StoreCategory;
  productCategoryId: number | null;
  status: ProductStatus;
  isVisible: boolean;
};

export type RowPlan =
  | { kind: "create"; slug: string; values: ProductWriteValues }
  | {
      kind: "update";
      productId: number;
      slug: string;
      /** Only what changes. Empty when just images are added, or nothing. */
      patch: Partial<Omit<ProductWriteValues, "storeCategory">>;
    };

export type ReviewEntry = {
  row: ReviewedRow;
  /** Null when the row has errors. */
  plan: RowPlan | null;
  /** The `imagen_url` to copy after the import, when there is one to copy. */
  imageUrl: string | null;
};

const STATUS_LABELS: Record<ProductStatus, string> = {
  available: "disponible",
  presale: "preventa",
  sale: "oferta",
};

type Parsed<T> = { ok: true; value: T } | { ok: false; reason: string };

/** Lowercase, no accents, single spaces: how names and keywords compare. */
export function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Reads an amount the way people type it in a Bolivian spreadsheet: `120`,
 * `120,50`, `120.50`, `Bs 1.200,50`. With both separators the last one is the
 * decimal mark. A lone separator before exactly three digits (`1.200`) could
 * be twelve hundred or one and a fifth, so it is refused rather than guessed.
 */
export function parseAmount(raw: string, decimals = 2): Parsed<number> {
  const text = raw
    .replace(/[\s ]/g, "")
    .replace(/^bs\.?/i, "")
    .replace(/bs\.?$/i, "");
  if (!/^-?[\d.,]+$/.test(text) || !/\d/.test(text)) {
    return { ok: false, reason: "no es un número" };
  }
  if (text.startsWith("-")) {
    return { ok: false, reason: "no puede ser negativo" };
  }

  const lastDot = text.lastIndexOf(".");
  const lastComma = text.lastIndexOf(",");
  let integerPart = text;
  let decimalPart = "";

  if (lastDot >= 0 && lastComma >= 0) {
    const decimalAt = Math.max(lastDot, lastComma);
    const decimalMark = text[decimalAt];
    const groupMark = decimalMark === "." ? "," : ".";
    integerPart = text.slice(0, decimalAt);
    decimalPart = text.slice(decimalAt + 1);
    if (decimalPart.includes(groupMark) || integerPart.includes(decimalMark)) {
      return { ok: false, reason: "no es un número" };
    }
    if (!isGrouped(integerPart, groupMark)) {
      return { ok: false, reason: "no es un número" };
    }
    integerPart = integerPart.replaceAll(groupMark, "");
  } else if (lastDot >= 0 || lastComma >= 0) {
    const mark = lastDot >= 0 ? "." : ",";
    const parts = text.split(mark);
    if (parts.length > 2) {
      if (!isGrouped(text, mark))
        return { ok: false, reason: "no es un número" };
      integerPart = parts.join("");
    } else if (parts[1].length === 3 && parts[0] !== "0" && parts[0] !== "") {
      return {
        ok: false,
        reason: `es ambiguo (${text}): escribilo sin separador de miles`,
      };
    } else {
      [integerPart, decimalPart] = parts;
    }
  }

  if (integerPart === "" && decimalPart === "") {
    return { ok: false, reason: "no es un número" };
  }
  if (decimalPart.length > decimals) {
    return {
      ok: false,
      reason:
        decimals === 0
          ? "tiene que ser un número entero"
          : `admite hasta ${decimals} decimales`,
    };
  }
  const value = Number(`${integerPart || "0"}.${decimalPart || "0"}`);
  if (!Number.isFinite(value) || value > 9_999_999) {
    return { ok: false, reason: "no es un número válido" };
  }
  return { ok: true, value };
}

function isGrouped(text: string, groupMark: string): boolean {
  const groups = text.split(groupMark);
  return (
    /^\d{1,3}$/.test(groups[0]) &&
    groups.slice(1).every((group) => /^\d{3}$/.test(group))
  );
}

export function parseStock(raw: string): Parsed<number> {
  const parsed = parseAmount(raw, 2);
  if (!parsed.ok) return parsed;
  if (!Number.isInteger(parsed.value)) {
    return { ok: false, reason: "tiene que ser un número entero" };
  }
  return parsed;
}

const STORE_WORDS: Record<string, StoreCategory> = {
  tiendita: "merch",
  merch: "merch",
  tienda: "merch",
  insumos: "supplies",
  insumo: "supplies",
  supplies: "supplies",
  "mercadito de insumos": "supplies",
};

export function parseStore(raw: string): Parsed<StoreCategory> {
  const store = STORE_WORDS[normalizeText(raw)];
  return store
    ? { ok: true, value: store }
    : { ok: false, reason: "tiene que ser tiendita o insumos" };
}

const STATUS_WORDS: Record<string, ProductStatus> = {
  disponible: "available",
  available: "available",
  oferta: "sale",
  "en oferta": "sale",
  sale: "sale",
  preventa: "presale",
  "pre venta": "presale",
  presale: "presale",
};

export function parseStatus(raw: string): Parsed<ProductStatus> {
  const status = STATUS_WORDS[normalizeText(raw).replaceAll("-", " ")];
  if (!status) {
    return { ok: false, reason: "tiene que ser disponible u oferta" };
  }
  if (status === "presale") {
    // The form asks a presale for its availability date, which has no column.
    return {
      ok: false,
      reason:
        "preventa necesita una fecha de disponibilidad, que la planilla no carga: importalo como disponible y editalo después",
    };
  }
  return { ok: true, value: status };
}

const YES = new Set(["si", "s", "yes", "y", "true", "verdadero", "1", "x"]);
const NO = new Set(["no", "n", "false", "falso", "0"]);

export function parseVisible(raw: string): Parsed<boolean> {
  const word = normalizeText(raw);
  if (YES.has(word)) return { ok: true, value: true };
  if (NO.has(word)) return { ok: true, value: false };
  return { ok: false, reason: "tiene que ser sí o no" };
}

/** Only http and https, and only an address that parses. */
export function parseImageUrl(raw: string): string | null {
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** The slug a row asks for, or the one its name gives when it asks for none. */
export function resolveRowSlug(
  values: ImportRowInput["values"],
): Parsed<string> {
  const given = (values.slug ?? "").trim();
  if (given) {
    const slug = slugifyName(given);
    return slug
      ? { ok: true, value: slug }
      : { ok: false, reason: "El slug no tiene letras ni números." };
  }
  const slug = slugifyName(values.name ?? "");
  return slug
    ? { ok: true, value: slug }
    : {
        ok: false,
        reason:
          "No se pudo armar el slug desde el nombre: completá la columna slug.",
      };
}

function sameMoney(a: number | null, b: number | null): boolean {
  if (a === null || b === null) return a === b;
  return Math.round(a * 100) === Math.round(b * 100);
}

function joinLines(lines: number[]): string {
  if (lines.length === 2) return `${lines[0]} y ${lines[1]}`;
  return `${lines.slice(0, -1).join(", ")} y ${lines[lines.length - 1]}`;
}

export function reviewRows(
  rows: readonly ImportRowInput[],
  context: ImportContext,
  options: ImportOptions,
  /** How many image files were matched to each slug. */
  fileCounts: ReadonlyMap<string, number> = new Map(),
): ReviewEntry[] {
  const slugs = rows.map((row) => resolveRowSlug(row.values));
  const linesBySlug = new Map<string, number[]>();
  rows.forEach((row, index) => {
    const slug = slugs[index];
    if (!slug.ok) return;
    linesBySlug.set(slug.value, [
      ...(linesBySlug.get(slug.value) ?? []),
      row.line,
    ]);
  });
  const categoryNames = new Map(
    context.categories.map((category) => [category.id, category.name]),
  );

  return rows.map((input, index) => {
    const cell = (field: keyof ImportRowInput["values"]) =>
      (input.values[field] ?? "").trim();
    const errors: string[] = [];
    const warnings: string[] = [];

    const name = cell("name");
    if (!name) errors.push("Falta el nombre.");
    else if (name.length > MAX_NAME_LENGTH) {
      errors.push(`El nombre pasa de ${MAX_NAME_LENGTH} caracteres.`);
    }

    const slugResult = slugs[index];
    const slug = slugResult.ok ? slugResult.value : null;
    // Without a name there is nothing to derive from: one error is enough.
    if (!slugResult.ok && (name || cell("slug")))
      errors.push(slugResult.reason);
    const sharedWith = slug ? (linesBySlug.get(slug) ?? []) : [];
    if (slug && sharedWith.length > 1) {
      errors.push(
        `El slug «${slug}» se repite en las filas ${joinLines(sharedWith)}.`,
      );
    }

    const existing = slug ? context.existing.get(slug) : undefined;
    if (existing && !options.updateExisting) {
      errors.push(
        `Ya existe un producto con el slug «${existing.slug}». Activá «Actualizar los que ya existen» o cambiá el slug.`,
      );
    }

    let price: number | null = null;
    if (!cell("price")) errors.push("Falta el precio.");
    else {
      const parsed = parseAmount(cell("price"));
      if (parsed.ok) price = parsed.value;
      else errors.push(`El precio ${parsed.reason}.`);
    }

    let unitCost: number | null = null;
    if (cell("cost")) {
      const parsed = parseAmount(cell("cost"));
      if (parsed.ok) unitCost = parsed.value;
      else errors.push(`El costo ${parsed.reason}.`);
    }

    let stock: number | null = null;
    if (cell("stock")) {
      const parsed = parseStock(cell("stock"));
      if (parsed.ok) stock = parsed.value;
      else errors.push(`El stock ${parsed.reason}.`);
    }

    let storeFromFile: StoreCategory | null = null;
    if (cell("store")) {
      const parsed = parseStore(cell("store"));
      if (parsed.ok) storeFromFile = parsed.value;
      else errors.push(`La tienda ${parsed.reason}.`);
    }
    if (existing && storeFromFile && storeFromFile !== existing.storeCategory) {
      errors.push(
        `El producto ya está en ${STORE_CATEGORY_BADGE_LABELS[existing.storeCategory]}: la importación no mueve productos de una tienda a otra.`,
      );
    }
    const storeCategory: StoreCategory =
      existing?.storeCategory ?? storeFromFile ?? "merch";

    let categoryId: number | null = null;
    if (cell("category")) {
      const wanted = normalizeText(cell("category"));
      const found = context.categories.filter(
        (category) =>
          category.storeCategory === storeCategory &&
          normalizeText(category.name) === wanted,
      );
      const section = STORE_CATEGORY_BADGE_LABELS[storeCategory];
      if (found.length === 1) categoryId = found[0].id;
      else if (found.length === 0) {
        errors.push(
          `No existe la categoría «${cell("category")}» en ${section}.`,
        );
      } else {
        errors.push(
          `Hay más de una categoría «${cell("category")}» en ${section}: renombrá una para poder elegirla.`,
        );
      }
    }

    let status: ProductStatus | null = null;
    if (cell("status")) {
      const parsed = parseStatus(cell("status"));
      if (parsed.ok) status = parsed.value;
      else errors.push(`El estado ${parsed.reason}.`);
    }

    let visible: boolean | null = null;
    if (cell("visible")) {
      const parsed = parseVisible(cell("visible"));
      if (parsed.ok) visible = parsed.value;
      else errors.push(`Visible ${parsed.reason}.`);
    }

    const description = cell("description");
    if (description.length > MAX_DESCRIPTION_LENGTH) {
      errors.push(
        `La descripción pasa de ${MAX_DESCRIPTION_LENGTH} caracteres.`,
      );
    }

    const fileCount = slug ? (fileCounts.get(slug) ?? 0) : 0;
    let imageUrl: string | null = null;
    if (cell("imageUrl")) {
      const parsed = parseImageUrl(cell("imageUrl"));
      if (!parsed) {
        warnings.push(
          "imagen_url no es un enlace http o https: no se copia la imagen.",
        );
      } else if (fileCount > 0) {
        warnings.push("Tiene fotos subidas: se usan esas y no imagen_url.");
      } else if (existing && existing.imageCount > 0) {
        warnings.push("El producto ya tiene fotos: no se copia imagen_url.");
      } else {
        imageUrl = parsed;
      }
    }

    // The discount the product already has must survive the new price, as
    // the bulk price action and the planilla require.
    if (
      existing &&
      price !== null &&
      !sameMoney(price, existing.price) &&
      discountProblem(price, existing.discount ?? 0, existing.discountUnit)
    ) {
      errors.push(
        `Con el precio ${formatBs(price)}, el descuento que ya tiene el producto lo dejaría en Bs0. Quitá o cambiá ese descuento primero.`,
      );
    }

    const base = {
      line: input.line,
      name,
      slug,
      storeCategory,
      categoryName:
        categoryId !== null
          ? (categoryNames.get(categoryId) ?? null)
          : existing?.productCategoryId != null
            ? (categoryNames.get(existing.productCategoryId) ?? null)
            : null,
      price,
      stock: stock ?? (existing ? existing.stock : 0),
    };

    if (errors.length > 0 || slug === null || price === null) {
      return {
        row: {
          ...base,
          outcome: "error",
          errors,
          warnings: [],
          changes: [],
          fileCount: 0,
          copiesImageUrl: false,
        },
        plan: null,
        imageUrl: null,
      };
    }

    if (!existing) {
      return {
        row: {
          ...base,
          outcome: "new",
          errors,
          warnings,
          changes: [],
          fileCount,
          copiesImageUrl: imageUrl !== null,
        },
        plan: {
          kind: "create",
          slug,
          values: {
            name,
            description: description || null,
            price,
            unitCost,
            stock: stock ?? 0,
            storeCategory,
            productCategoryId: categoryId,
            status: status ?? "available",
            isVisible: options.createHidden ? false : (visible ?? true),
          },
        },
        imageUrl,
      };
    }

    // An update only touches what the row fills in: an empty cell keeps the
    // product's current value.
    const patch: Extract<RowPlan, { kind: "update" }>["patch"] = {};
    const changes: string[] = [];
    if (name !== existing.name) {
      patch.name = name;
      changes.push(`Nombre: «${existing.name}» → «${name}»`);
    }
    if (description && description !== (existing.description ?? "")) {
      patch.description = description;
      changes.push("Descripción");
    }
    if (!sameMoney(price, existing.price)) {
      patch.price = price;
      changes.push(`Precio: ${formatBs(existing.price)} → ${formatBs(price)}`);
    }
    if (unitCost !== null && !sameMoney(unitCost, existing.unitCost)) {
      patch.unitCost = unitCost;
      changes.push(
        `Costo: ${existing.unitCost === null ? "sin costo" : formatBs(existing.unitCost)} → ${formatBs(unitCost)}`,
      );
    }
    if (stock !== null) {
      if (existing.hasVariants) {
        warnings.push(
          "Tiene variantes: su stock se lleva por variante y no se toca.",
        );
      } else if (stock !== (existing.stock ?? 0)) {
        patch.stock = stock;
        changes.push(`Stock: ${existing.stock ?? 0} → ${stock}`);
      }
    }
    if (categoryId !== null && categoryId !== existing.productCategoryId) {
      patch.productCategoryId = categoryId;
      const before =
        existing.productCategoryId !== null
          ? (categoryNames.get(existing.productCategoryId) ?? "otra")
          : "sin categoría";
      changes.push(
        `Categoría: ${before} → ${categoryNames.get(categoryId) ?? ""}`,
      );
    }
    if (status !== null && status !== existing.status) {
      patch.status = status;
      changes.push(
        `Estado: ${STATUS_LABELS[existing.status]} → ${STATUS_LABELS[status]}`,
      );
    }
    if (visible !== null && visible !== existing.isVisible) {
      patch.isVisible = visible;
      changes.push(visible ? "Pasa a visible" : "Pasa a oculto");
    }
    if (fileCount > 0) {
      changes.push(fileCount === 1 ? "Suma 1 foto" : `Suma ${fileCount} fotos`);
    }
    if (imageUrl) changes.push("Suma la foto de imagen_url");

    return {
      row: {
        ...base,
        outcome: changes.length > 0 ? "update" : "unchanged",
        errors,
        warnings,
        changes,
        fileCount,
        copiesImageUrl: imageUrl !== null,
      },
      plan: { kind: "update", productId: existing.id, slug, patch },
      imageUrl,
    };
  });
}
