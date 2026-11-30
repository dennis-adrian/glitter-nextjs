import { toCsv } from "./csv";
import { IMPORT_FIELD_HEADERS, IMPORT_FIELDS } from "./definitions";

/** The downloadable example: one row of each kind the import understands. */
const EXAMPLE_ROWS: string[][] = [
  IMPORT_FIELDS.map((field) => IMPORT_FIELD_HEADERS[field]),
  [
    "Totebag negra",
    "totebag-negra",
    "Bolsa de lona con estampa serigrafiada. 38 x 42 cm.",
    "120",
    "45,50",
    "30",
    "tiendita",
    "",
    "disponible",
    "no",
    "",
  ],
  [
    "Sticker holográfico, pack x 5",
    "",
    "Cinco stickers de vinilo con laminado holográfico.",
    "25",
    "",
    "100",
    "tiendita",
    "",
    "oferta",
    "sí",
    "https://ejemplo.com/fotos/sticker-holografico.jpg",
  ],
  [
    "Rollo de papel kraft 10 m",
    "papel-kraft-10m",
    "",
    "38,50",
    "20",
    "12",
    "insumos",
    "",
    "",
    "",
    "",
  ],
];

export const EXAMPLE_FILE_NAME = "productos-ejemplo.csv";

export function buildExampleCsv(): string {
  return toCsv(EXAMPLE_ROWS);
}
