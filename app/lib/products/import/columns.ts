import {
  IMPORT_FIELDS,
  REQUIRED_IMPORT_FIELDS,
  type ImportField,
  type ImportRowInput,
} from "./definitions";

/**
 * Which spreadsheet column feeds which product field. Client-safe.
 */

/** One entry per spreadsheet column; null ignores the column. */
export type ColumnMapping = (ImportField | null)[];

/** Lowercase, no accents, and every run of anything else as one underscore. */
export function normalizeHeader(header: string): string {
  return header
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

const HEADER_ALIASES: Record<ImportField, string[]> = {
  nombre: ["nombre", "producto", "nombre_del_producto", "titulo", "name"],
  slug: ["slug", "url", "enlace", "identificador"],
  descripcion: ["descripcion", "detalle", "description"],
  precio: ["precio", "precio_bs", "precio_venta", "precio_de_venta", "price"],
  costo: ["costo", "costo_bs", "costo_unitario", "coste", "cost", "unit_cost"],
  stock: ["stock", "cantidad", "existencias", "inventario", "unidades"],
  tienda: ["tienda", "seccion", "store", "store_category"],
  categoria: ["categoria", "tipo", "category", "categoria_de_producto"],
  estado: ["estado", "status"],
  visible: ["visible", "publicado", "visibilidad", "is_visible"],
  imagen_url: [
    "imagen_url",
    "imagen",
    "url_imagen",
    "url_de_imagen",
    "foto",
    "foto_url",
    "image_url",
    "image",
  ],
};

const FIELD_BY_ALIAS = new Map<string, ImportField>(
  IMPORT_FIELDS.flatMap((field) =>
    HEADER_ALIASES[field].map((alias) => [alias, field] as const),
  ),
);

export function recognizeHeader(header: string): ImportField | null {
  return FIELD_BY_ALIAS.get(normalizeHeader(header)) ?? null;
}

/** The first column to claim a field keeps it; a later one is ignored. */
export function recognizeHeaders(headers: string[]): ColumnMapping {
  const taken = new Set<ImportField>();
  return headers.map((header) => {
    const field = recognizeHeader(header);
    if (!field || taken.has(field)) return null;
    taken.add(field);
    return field;
  });
}

/**
 * Points column `index` at `field`. A field feeds from one column only, so
 * whichever column had it before lets go.
 */
export function assignColumn(
  mapping: ColumnMapping,
  index: number,
  field: ImportField | null,
): ColumnMapping {
  return mapping.map((current, position) => {
    if (position === index) return field;
    return field !== null && current === field ? null : current;
  });
}

export function missingRequiredFields(mapping: ColumnMapping): ImportField[] {
  return REQUIRED_IMPORT_FIELDS.filter((field) => !mapping.includes(field));
}

/** The data records as rows keyed by field, ignored columns left out. */
export function buildImportRows(
  records: string[][],
  lines: number[],
  mapping: ColumnMapping,
): ImportRowInput[] {
  return records.map((record, position) => {
    const values: ImportRowInput["values"] = {};
    mapping.forEach((field, column) => {
      if (field) values[field] = record[column] ?? "";
    });
    return { line: lines[position] ?? position + 2, values };
  });
}
