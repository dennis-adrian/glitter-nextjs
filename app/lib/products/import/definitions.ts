import type { StoreCategory } from "@/app/lib/store/category";

/**
 * The spreadsheet import of products. Client-safe: never import `db/schema`
 * or anything that reaches the database from here.
 */

export const IMPORT_FIELDS = [
  "name",
  "slug",
  "description",
  "price",
  "cost",
  "stock",
  "store",
  "category",
  "status",
  "visible",
  "imageUrl",
] as const;

export type ImportField = (typeof IMPORT_FIELDS)[number];

export const REQUIRED_IMPORT_FIELDS: readonly ImportField[] = ["name", "price"];

/**
 * The column header an admin writes for each field. These are what the
 * example file carries and what the help lists; `columns.ts` accepts other
 * spellings too.
 */
export const IMPORT_FIELD_HEADERS: Record<ImportField, string> = {
  name: "nombre",
  slug: "slug",
  description: "descripcion",
  price: "precio",
  cost: "costo",
  stock: "stock",
  store: "tienda",
  category: "categoria",
  status: "estado",
  visible: "visible",
  imageUrl: "imagen_url",
};

export const IMPORT_FIELD_LABELS: Record<ImportField, string> = {
  name: "Nombre",
  slug: "Slug (URL)",
  description: "Descripción",
  price: "Precio",
  cost: "Costo",
  stock: "Stock",
  store: "Tienda",
  category: "Categoría",
  status: "Estado",
  visible: "Visible",
  imageUrl: "URL de imagen",
};

export const IMPORT_FIELD_HELP: Record<ImportField, string> = {
  name: "Obligatorio.",
  slug: "Opcional. Si queda vacío, sale del nombre.",
  description: "Opcional.",
  price: "Obligatorio. En bolivianos: 120 o 120,50.",
  cost: "Opcional. Costo unitario en bolivianos.",
  stock: "Opcional. Número entero; vacío es 0.",
  store: "tiendita o insumos. Vacío es tiendita.",
  category: "Nombre de una categoría de esa tienda.",
  status: "disponible u oferta. Vacío es disponible.",
  visible: "sí o no.",
  imageUrl: "Enlace http o https a una imagen.",
};

/** A file larger than this is refused: nobody reviews 500 rows on screen. */
export const MAX_IMPORT_ROWS = 500;
/** UploadThing's `productImage` route takes this much per file. */
export const MAX_IMPORT_IMAGE_BYTES = 4 * 1024 * 1024;
export const MAX_IMPORT_IMAGE_FILES = 1500;
/** Server actions take 1 MB; the rows travel as JSON with room to spare. */
export const MAX_IMPORT_PAYLOAD_BYTES = 850 * 1024;

export const MAX_NAME_LENGTH = 200;
export const MAX_DESCRIPTION_LENGTH = 5000;
export const MAX_CELL_LENGTH = 6000;

/** One spreadsheet row, already keyed by field. `line` is its sheet row. */
export type ImportRowInput = {
  line: number;
  values: Partial<Record<ImportField, string>>;
};

export type ImportOptions = {
  /** New products are created hidden, whatever their `visible` cell says. */
  createHidden: boolean;
  /** A row whose slug already exists updates that product instead of failing. */
  updateExisting: boolean;
};

export type ImportOutcome = "new" | "update" | "unchanged" | "error";

export type ReviewedRow = {
  line: number;
  name: string;
  slug: string | null;
  outcome: ImportOutcome;
  /** Why the row is not imported. Empty unless `outcome` is `error`. */
  errors: string[];
  /** The row is imported, with something the admin should know. */
  warnings: string[];
  /** What an update changes, in words. */
  changes: string[];
  storeCategory: StoreCategory | null;
  categoryName: string | null;
  price: number | null;
  stock: number | null;
  /** Image files matched to this row by name. */
  fileCount: number;
  /** Whether its `imagen_url` will be copied on import. */
  copiesImageUrl: boolean;
};

export type ImageFileMatch = {
  fileName: string;
  slug: string;
  /** 1 for `slug.jpg`, 2 for `slug-2.jpg`. The lowest is the main image. */
  position: number;
};

export type ImageMatchResult = {
  matched: ImageFileMatch[];
  unmatched: string[];
};

export type ImportCounts = Record<ImportOutcome, number>;

export type ImportReview = {
  rows: ReviewedRow[];
  counts: ImportCounts;
  images: ImageMatchResult;
  /** How many distinct products the matched files belong to. */
  productsWithFiles: number;
};

export type ImportedProduct = {
  line: number;
  productId: number;
  slug: string;
  name: string;
  /** Set when its `imagen_url` still has to be copied. */
  imageUrl: string | null;
};

export type ImportResult =
  | {
      success: true;
      created: number;
      updated: number;
      products: ImportedProduct[];
      images: ImageMatchResult;
    }
  | {
      success: false;
      message: string;
      /** The fresh review, when what the admin confirmed no longer holds. */
      review?: ImportReview;
    };

export type ReviewResult =
  | { success: true; review: ImportReview }
  | { success: false; message: string };

export function formatBs(amount: number): string {
  return `Bs${Number.isInteger(amount) ? amount : amount.toFixed(2)}`;
}
