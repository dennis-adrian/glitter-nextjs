import "server-only";

import { and, asc, eq } from "drizzle-orm";

import { db } from "@/db";
import { productImages } from "@/db/schema";

type Executor = Pick<typeof db, "select" | "update">;

/**
 * Makes the first photo of the gallery the cover when the product has none.
 * The form reads the cover from the order and the store from `isMain`: a
 * product left without a main photo (its cover was deleted) must get the
 * same one in both, so the mark goes to the first photo, never to whichever
 * one arrived last.
 */
export async function ensureProductCover(
  executor: Executor,
  productId: number,
): Promise<void> {
  const photos = await executor
    .select({ id: productImages.id, isMain: productImages.isMain })
    .from(productImages)
    .where(
      and(
        eq(productImages.productId, productId),
        eq(productImages.uploadStatus, "active"),
      ),
    )
    .orderBy(asc(productImages.sortOrder), asc(productImages.id));
  if (photos.length === 0 || photos.some((photo) => photo.isMain)) return;

  await executor
    .update(productImages)
    .set({ isMain: true, updatedAt: new Date() })
    .where(eq(productImages.id, photos[0].id));
}
