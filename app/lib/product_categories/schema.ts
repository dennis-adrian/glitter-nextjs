import { z } from "zod";

import { isAllowedProgramArtworkUrl } from "@/app/lib/programs/artwork";
import { storeCategorySchema } from "@/app/lib/store/category";

/**
 * How many categories one store section holds. Creating stops here and a
 * reorder carries at most this many, so every list that can exist can be
 * reordered.
 */
export const MAX_PRODUCT_CATEGORIES_PER_SECTION = 500;

export const productCategoryInputSchema = z.object({
  id: z.number().int().positive().optional(),
  name: z.string().trim().min(1, "Escribí un nombre.").max(80),
  slug: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .regex(
      /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/,
      "Usá una URL con letras minúsculas, números y guiones; empezá con una letra.",
    ),
  storeCategory: storeCategorySchema,
  imageUrl: z
    .string()
    .trim()
    .refine(
      (value) => !value || isAllowedProgramArtworkUrl(value),
      "Subí una imagen o usá una URL de imagen permitida.",
    )
    .default(""),
  isVisible: z.boolean(),
});

export type ProductCategoryInput = z.infer<typeof productCategoryInputSchema>;

export const productCategoryOrderSchema = z.object({
  storeCategory: storeCategorySchema,
  /** Every category of the section, in its new order. */
  orderedIds: z
    .array(z.number().int().positive())
    .min(1)
    .max(MAX_PRODUCT_CATEGORIES_PER_SECTION),
});

export type ProductCategoryOrderInput = z.infer<
  typeof productCategoryOrderSchema
>;
