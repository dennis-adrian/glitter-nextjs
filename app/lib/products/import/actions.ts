"use server";

import { revalidatePath } from "next/cache";

import { hasPgErrorCode } from "@/app/lib/errors/postgres";
import { getCurrentUserProfile } from "@/app/lib/users/helpers";
import { db } from "@/db";

import type { ImportResult, ReviewResult } from "./definitions";
import {
  attachImagesInputSchema,
  copyImageUrlsInputSchema,
  importInputSchema,
  reviewInputSchema,
  type AttachImagesInput,
  type CopyImageUrlsInput,
  type ImportInput,
  type ReviewInput,
} from "./schema";
import {
  attachImportImages,
  buildImportReview,
  copyImageUrlToProduct,
  runProductImport,
  type AttachImagesResult,
  type CopyImageUrlResult,
} from "./service";

const NO_PERMISSION = "No tenés permisos para importar productos.";

async function isAdmin() {
  const profile = await getCurrentUserProfile();
  return profile?.role === "admin";
}

function revalidateProductSurfaces() {
  revalidatePath("/dashboard/store/products");
  revalidatePath("/dashboard/store/analytics");
  revalidatePath("/store");
  revalidatePath("/(site)/(routes)/(storefront)/merch", "layout");
  revalidatePath("/supplies");
}

/** What the rows would do. Writes nothing. */
export async function reviewProductImport(
  input: ReviewInput,
): Promise<ReviewResult> {
  if (!(await isAdmin())) return { success: false, message: NO_PERMISSION };
  const parsed = reviewInputSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, message: parsed.error.issues[0].message };
  }

  try {
    const { review } = await buildImportReview(
      db,
      parsed.data.rows,
      parsed.data.options,
      parsed.data.imageFileNames,
    );
    return { success: true, review };
  } catch (error) {
    console.error("[reviewProductImport]", error);
    return { success: false, message: "No se pudo revisar la planilla." };
  }
}

/**
 * Creates and updates the products of every row without errors, all in one
 * transaction. Images are attached afterwards by the two actions below and
 * never undo this.
 */
export async function importProducts(
  input: ImportInput,
): Promise<ImportResult> {
  if (!(await isAdmin())) return { success: false, message: NO_PERMISSION };
  const parsed = importInputSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, message: parsed.error.issues[0].message };
  }

  try {
    const result = await runProductImport(parsed.data);
    if (!result.ok) {
      if (result.reason === "stale") {
        return {
          success: false,
          message:
            "El catálogo cambió desde la revisión y no se importó nada. Revisá el resultado de nuevo.",
          review: result.review,
        };
      }
      if (result.reason === "bundle") {
        return {
          success: false,
          message: `No se importó nada. ${result.message}`,
        };
      }
      return { success: false, message: "No hay filas para importar." };
    }

    revalidateProductSurfaces();
    for (const product of result.products) {
      revalidatePath(`/store/products/${product.slug}`);
    }
    return {
      success: true,
      created: result.created,
      updated: result.updated,
      products: result.products,
      images: result.images,
    };
  } catch (error) {
    console.error("[importProducts]", error);
    // Someone took one of the new slugs between the check and the insert.
    if (hasPgErrorCode(error, "23505")) {
      return {
        success: false,
        message:
          "Otro producto tomó uno de los slugs mientras importabas. No se importó nada: volvé a revisar.",
      };
    }
    return {
      success: false,
      message: "No se pudo importar. No se creó ni cambió ningún producto.",
    };
  }
}

/** Gives uploaded image files to the imported products they are named after. */
export async function attachImportedProductImages(
  input: AttachImagesInput,
): Promise<{ success: boolean; message?: string } & AttachImagesResult> {
  const names = Array.isArray(input?.images)
    ? input.images.map((image) => String(image?.fileName ?? ""))
    : [];
  if (!(await isAdmin())) {
    return {
      success: false,
      message: NO_PERMISSION,
      attached: 0,
      failed: names,
    };
  }
  const parsed = attachImagesInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: "Las imágenes enviadas no son válidas.",
      attached: 0,
      failed: names,
    };
  }

  try {
    const result = await attachImportImages(parsed.data);
    if (result.attached > 0) revalidateProductSurfaces();
    return { success: true, ...result };
  } catch (error) {
    console.error("[attachImportedProductImages]", error);
    return {
      success: false,
      message: "No se pudieron asociar las imágenes.",
      attached: 0,
      failed: names,
    };
  }
}

/** Copies each row's `imagen_url` into our storage, a few at a time. */
export async function copyImportedProductImageUrls(
  input: CopyImageUrlsInput,
): Promise<{
  success: boolean;
  message?: string;
  results: CopyImageUrlResult[];
}> {
  if (!(await isAdmin())) {
    return { success: false, message: NO_PERMISSION, results: [] };
  }
  const parsed = copyImageUrlsInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: "Los enlaces enviados no son válidos.",
      results: [],
    };
  }

  const results = await Promise.all(
    parsed.data.items.map((item) =>
      copyImageUrlToProduct(item.productId, item.url).catch(
        (error): CopyImageUrlResult => {
          console.error("[copyImportedProductImageUrls]", error);
          return {
            productId: item.productId,
            ok: false,
            reason: "No se pudo copiar la imagen.",
          };
        },
      ),
    ),
  );
  if (results.some((result) => result.ok)) revalidateProductSurfaces();
  return { success: true, results };
}
