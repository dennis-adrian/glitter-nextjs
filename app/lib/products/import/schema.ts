import { z } from "zod";

import {
  IMPORT_FIELDS,
  MAX_CELL_LENGTH,
  MAX_IMPORT_IMAGE_FILES,
  MAX_IMPORT_ROWS,
} from "./definitions";

// Postgres refuses a NUL byte in text, which would fail the whole import.
const cell = z
  .string()
  .max(MAX_CELL_LENGTH)
  .refine(
    (value) => !value.includes("\u0000"),
    "La planilla tiene caracteres que no se pueden guardar.",
  );

const rowSchema = z.object({
  line: z.number().int().min(1).max(1_000_000),
  values: z
    .object(
      Object.fromEntries(
        IMPORT_FIELDS.map((field) => [field, cell.optional()]),
      ) as Record<(typeof IMPORT_FIELDS)[number], z.ZodOptional<typeof cell>>,
    )
    .strict(),
});

const fileName = z.string().min(1).max(255);

const optionsSchema = z.object({
  createHidden: z.boolean(),
  updateExisting: z.boolean(),
});

export const reviewInputSchema = z.object({
  rows: z
    .array(rowSchema)
    .min(1, "La planilla no tiene filas.")
    .max(
      MAX_IMPORT_ROWS,
      `La planilla pasa de ${MAX_IMPORT_ROWS} filas: partila en varias.`,
    ),
  options: optionsSchema,
  imageFileNames: z.array(fileName).max(MAX_IMPORT_IMAGE_FILES).default([]),
});

export type ReviewInput = z.input<typeof reviewInputSchema>;

export const importInputSchema = reviewInputSchema.extend({
  /** What the admin saw on the confirm button. */
  expected: z.object({
    create: z.number().int().min(0),
    update: z.number().int().min(0),
  }),
});

export type ImportInput = z.input<typeof importInputSchema>;

export const attachImagesInputSchema = z.object({
  /** The slugs this import wrote, as the import action returned them. */
  slugs: z.array(z.string().min(1).max(200)).min(1).max(MAX_IMPORT_ROWS),
  images: z
    .array(
      z.object({ imageId: z.number().int().positive(), fileName }),
    )
    .min(1)
    .max(10)
    .refine(
      (images) =>
        new Set(images.map((image) => image.fileName)).size === images.length,
      "Hay nombres de archivo repetidos.",
    ),
});

export type AttachImagesInput = z.input<typeof attachImagesInputSchema>;

export const copyImageUrlsInputSchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.number().int().positive(),
        url: z.string().min(1).max(2048),
      }),
    )
    .min(1)
    .max(5),
});

export type CopyImageUrlsInput = z.input<typeof copyImageUrlsInputSchema>;
