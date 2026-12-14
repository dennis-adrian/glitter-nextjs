import "server-only";

import {
  resetMovedProductPositions,
  snapshotPlacements,
} from "@/app/lib/products/category-position";
import { and, count, eq, inArray, isNull, sql } from "drizzle-orm";
import { UTFile } from "uploadthing/server";

import { fetchPublicImage } from "@/app/lib/links/link-image";
import { isStoredImageUrl } from "@/app/lib/links/thumbnail";
import { watchBundlePrices } from "@/app/lib/merch/bundles";
import { deleteStoredFile } from "@/app/lib/uploadthing/storage";
import { utapi } from "@/app/server/uploadthing";
import { db } from "@/db";
import {
  productCategories,
  productImages,
  products,
  productVariants,
} from "@/db/schema";

import type {
  ImportCounts,
  ImportedProduct,
  ImportOptions,
  ImportReview,
  ImportRowInput,
} from "./definitions";
import { matchImageFiles } from "./images";
import {
  resolveRowSlug,
  reviewRows,
  type ExistingProduct,
  type ImportContext,
  type ReviewEntry,
} from "./rows";

/**
 * The product import's database work. Nothing here checks who is asking:
 * `./actions` authorizes first. Never make this a "use server" module.
 */

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = typeof db | Tx;

/** Thrown inside the import transaction to roll every row back. */
class StaleImportError extends Error {
  constructor(readonly review: ImportReview) {
    super("stale import");
  }
}

/** Thrown inside the import transaction when a new price breaks a combo. */
class BundlePriceImportError extends Error {}

async function loadContext(
  executor: Executor,
  rows: readonly ImportRowInput[],
  lock: boolean,
): Promise<ImportContext> {
  const slugs = [
    ...new Set(
      rows.flatMap((row) => {
        const slug = resolveRowSlug(row.values);
        return slug.ok ? [slug.value] : [];
      }),
    ),
  ];

  const categoryQuery = executor
    .select({
      id: productCategories.id,
      name: productCategories.name,
      storeCategory: productCategories.storeCategory,
    })
    .from(productCategories);
  // Categories before products, the order a category deletion takes its
  // locks in, so the two cannot deadlock. Holding them also means a category
  // the rows are about to reference cannot be deleted under the import: a
  // deletion already in flight is waited for, and the category it removed is
  // then simply not found, which turns up as a stale review.
  const categories = await (lock
    ? categoryQuery.for("key share")
    : categoryQuery);

  const existing = new Map<string, ExistingProduct>();
  if (slugs.length === 0) return { categories, existing };

  const columns = {
    id: products.id,
    name: products.name,
    slug: products.slug,
    description: products.description,
    price: products.price,
    discount: products.discount,
    discountUnit: products.discountUnit,
    unitCost: products.unitCost,
    stock: products.stock,
    storeCategory: products.storeCategory,
    productCategoryId: products.productCategoryId,
    status: products.status,
    isVisible: products.isVisible,
  };
  const query = executor
    .select(columns)
    .from(products)
    .where(inArray(products.slug, slugs));
  // Locked for the import, so what is compared is what gets overwritten.
  const found = await (lock ? query.for("update") : query);
  if (found.length === 0) return { categories, existing };

  const ids = found.map((product) => product.id);
  const [variantCounts, imageCounts] = await Promise.all([
    executor
      .select({ productId: productVariants.productId, total: count() })
      .from(productVariants)
      .where(inArray(productVariants.productId, ids))
      .groupBy(productVariants.productId),
    executor
      .select({ productId: productImages.productId, total: count() })
      .from(productImages)
      .where(inArray(productImages.productId, ids))
      .groupBy(productImages.productId),
  ]);
  const variants = new Map(variantCounts.map((r) => [r.productId, r.total]));
  const images = new Map(imageCounts.map((r) => [r.productId, r.total]));

  for (const product of found) {
    existing.set(product.slug, {
      ...product,
      hasVariants: (variants.get(product.id) ?? 0) > 0,
      imageCount: images.get(product.id) ?? 0,
    });
  }
  return { categories, existing };
}

function summarize(
  entries: ReviewEntry[],
  images: ImportReview["images"],
): ImportReview {
  const counts: ImportCounts = { new: 0, update: 0, unchanged: 0, error: 0 };
  for (const entry of entries) counts[entry.row.outcome] += 1;
  return {
    rows: entries.map((entry) => entry.row),
    counts,
    images,
    productsWithFiles: new Set(images.matched.map((match) => match.slug)).size,
  };
}

/**
 * What the rows would do, against the catalog as `executor` sees it. Files
 * are matched only to rows that will be imported: a photo of a row with
 * errors has no product to go to.
 */
export async function buildImportReview(
  executor: Executor,
  rows: readonly ImportRowInput[],
  options: ImportOptions,
  imageFileNames: readonly string[],
  { lock = false }: { lock?: boolean } = {},
): Promise<{ entries: ReviewEntry[]; review: ImportReview }> {
  const context = await loadContext(executor, rows, lock);

  // Whether a row has errors never depends on the files, so a first pass
  // without them says which slugs a file may be matched to.
  const importable = reviewRows(rows, context, options).flatMap((entry) =>
    entry.plan ? [entry.plan.slug] : [],
  );
  const images = matchImageFiles(imageFileNames, importable);
  const fileCounts = new Map<string, number>();
  for (const match of images.matched) {
    fileCounts.set(match.slug, (fileCounts.get(match.slug) ?? 0) + 1);
  }

  const entries = reviewRows(rows, context, options, fileCounts);
  return { entries, review: summarize(entries, images) };
}

export type RunImportResult =
  | {
      ok: true;
      created: number;
      updated: number;
      products: ImportedProduct[];
      images: ImportReview["images"];
    }
  | { ok: false; reason: "stale"; review: ImportReview }
  | { ok: false; reason: "bundle"; message: string }
  | { ok: false; reason: "nothing" };

/**
 * Writes every row without errors in one transaction: all of them or none.
 * Rows are reviewed again here, inside the transaction, from the submitted
 * cells. If that review no longer gives the counts the admin confirmed (a
 * product was created or edited meanwhile), nothing is written and the fresh
 * review goes back.
 */
export async function runProductImport(input: {
  rows: readonly ImportRowInput[];
  options: ImportOptions;
  imageFileNames: readonly string[];
  expected: { create: number; update: number };
}): Promise<RunImportResult> {
  try {
    return await db.transaction(async (tx) => {
      const { entries, review } = await buildImportReview(
        tx,
        input.rows,
        input.options,
        input.imageFileNames,
        { lock: true },
      );
      if (
        review.counts.new !== input.expected.create ||
        review.counts.update !== input.expected.update
      ) {
        throw new StaleImportError(review);
      }

      const planned = entries.filter((entry) => entry.plan !== null);
      if (planned.length === 0) return { ok: false, reason: "nothing" };

      const creates = planned.flatMap((entry) =>
        entry.plan?.kind === "create" ? [entry.plan] : [],
      );
      const createdIds = new Map<string, number>();
      if (creates.length > 0) {
        const inserted = await tx
          .insert(products)
          .values(creates.map((plan) => ({ ...plan.values, slug: plan.slug })))
          .returning({ id: products.id, slug: products.slug });
        for (const product of inserted)
          createdIds.set(product.slug, product.id);
      }

      const now = new Date();
      const placements = await snapshotPlacements(
        tx,
        planned.flatMap((entry) =>
          entry.plan?.kind === "update" &&
          entry.plan.patch.productCategoryId !== undefined
            ? [entry.plan.productId]
            : [],
        ),
      );
      // A new price must not leave a published combo costing more than its
      // products bought separately: the store would drop it.
      const bundleProblem = await watchBundlePrices(
        tx,
        planned.flatMap((entry) =>
          entry.plan?.kind === "update" && entry.plan.patch.price !== undefined
            ? [entry.plan.productId]
            : [],
        ),
      );
      for (const entry of planned) {
        const plan = entry.plan;
        if (plan?.kind !== "update") continue;
        if (Object.keys(plan.patch).length === 0) continue;
        await tx
          .update(products)
          .set({
            ...plan.patch,
            // A sheet carries plain text: the rich version written in the
            // form would otherwise keep showing the old description.
            ...(plan.patch.description !== undefined
              ? { descriptionJson: null, descriptionHtml: null }
              : {}),
            updatedAt: now,
          })
          .where(eq(products.id, plan.productId));
      }
      const bundleMessage = await bundleProblem();
      if (bundleMessage) throw new BundlePriceImportError(bundleMessage);
      // Updated products that changed category start over at position 0.
      await resetMovedProductPositions(tx, placements);

      const imported: ImportedProduct[] = planned.map((entry) => {
        const plan = entry.plan!;
        const productId =
          plan.kind === "create" ? createdIds.get(plan.slug) : plan.productId;
        if (productId === undefined) {
          throw new Error(`import: no id for the slug ${plan.slug}`);
        }
        return {
          line: entry.row.line,
          productId,
          slug: plan.slug,
          name: entry.row.name,
          imageUrl: entry.imageUrl,
        };
      });

      return {
        ok: true,
        created: review.counts.new,
        updated: review.counts.update,
        products: imported,
        images: review.images,
      };
    });
  } catch (error) {
    if (error instanceof StaleImportError) {
      return { ok: false, reason: "stale", review: error.review };
    }
    if (error instanceof BundlePriceImportError) {
      return { ok: false, reason: "bundle", message: error.message };
    }
    throw error;
  }
}

export type AttachImagesResult = {
  attached: number;
  /** Files that could not be attached, by name. */
  failed: string[];
};

/**
 * Hands uploaded images (pending rows the `productImage` upload route made)
 * to the products their file names point at. The first becomes the main
 * image when the product has none. Images are matched again here from their
 * names: the client's own pairing is never used.
 */
export async function attachImportImages(input: {
  slugs: readonly string[];
  images: readonly { imageId: number; fileName: string }[];
}): Promise<AttachImagesResult> {
  const owners = await db
    .select({ id: products.id, slug: products.slug })
    .from(products)
    .where(inArray(products.slug, [...new Set(input.slugs)]));
  const productIdBySlug = new Map(owners.map((p) => [p.slug, p.id]));
  const imageIdByName = new Map(
    input.images.map((image) => [image.fileName, image.imageId]),
  );

  const { matched, unmatched } = matchImageFiles(
    input.images.map((image) => image.fileName),
    productIdBySlug.keys(),
  );
  const failed = [...unmatched];
  let attached = 0;

  await db.transaction(async (tx) => {
    const productIds = [
      ...new Set(matched.map((match) => productIdBySlug.get(match.slug)!)),
    ];
    const withMain = new Set<number>();
    if (productIds.length > 0) {
      const mains = await tx
        .select({ productId: productImages.productId })
        .from(productImages)
        .where(
          and(
            inArray(productImages.productId, productIds),
            eq(productImages.isMain, true),
          ),
        );
      for (const main of mains) {
        if (main.productId !== null) withMain.add(main.productId);
      }
    }

    // `matched` is sorted by slug and position, so each product's lowest
    // numbered file comes first.
    for (const match of matched) {
      const productId = productIdBySlug.get(match.slug)!;
      const isMain = !withMain.has(productId);
      const updated = await tx
        .update(productImages)
        .set({
          productId,
          uploadStatus: "active",
          isMain,
          sortOrder: nextImageSortOrder(productId),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(productImages.id, imageIdByName.get(match.fileName)!),
            // Only an image nobody owns yet: never one of another product.
            isNull(productImages.productId),
            eq(productImages.uploadStatus, "pending"),
          ),
        )
        .returning({
          id: productImages.id,
          productId: productImages.productId,
        });
      if (updated.length === 0) {
        failed.push(match.fileName);
        continue;
      }
      attached += 1;
      if (isMain) withMain.add(productId);
    }
  });

  return { attached, failed };
}

/** After the product's last photo, so an import never reorders a gallery. */
function nextImageSortOrder(productId: number) {
  return sql<number>`(select coalesce(max(pi.sort_order), -1) + 1 from product_images pi where pi.product_id = ${productId})`;
}

export type CopyImageUrlResult = {
  productId: number;
  ok: boolean;
  /** Why the copy failed, in words for the admin. */
  reason?: string;
};

/**
 * Copies the image at `url` to UploadThing and gives it to the product, as
 * its main image when it has none. Never throws: a failed copy is a warning
 * on its row, and the product stays imported.
 *
 * This server fetches the image through `fetchPublicImage`, which refuses any
 * address that is not a public web server, allows 4 MB and only image types,
 * and then hands the bytes to UploadThing as a file. `utapi.uploadFilesFromUrl`
 * is deliberately not used: it would fetch the address with none of those
 * checks (see `app/lib/links/thumbnail.ts`).
 */
export async function copyImageUrlToProduct(
  productId: number,
  url: string,
): Promise<CopyImageUrlResult> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { productId, ok: false, reason: "El enlace no es válido." };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { productId, ok: false, reason: "El enlace no es http ni https." };
  }

  const [product] = await db
    .select({ id: products.id })
    .from(products)
    .where(eq(products.id, productId));
  if (!product) {
    return { productId, ok: false, reason: "El producto ya no existe." };
  }

  let storedUrl: string;
  try {
    const image = await fetchPublicImage(parsed.toString());
    const uploaded = await utapi.uploadFiles(
      new UTFile(
        [new Uint8Array(image.body)],
        `producto-${productId}.${image.extension}`,
        { type: image.type },
      ),
    );
    const candidate = uploaded.data?.ufsUrl ?? uploaded.data?.url;
    if (uploaded.error || !candidate || !isStoredImageUrl(candidate)) {
      console.warn("product import: image copy failed", {
        productId,
        code: uploaded.error?.code ?? "unknown",
      });
      return {
        productId,
        ok: false,
        reason: "No se pudo guardar la imagen en nuestro almacenamiento.",
      };
    }
    storedUrl = candidate;
  } catch (error) {
    console.warn("product import: image not read", {
      productId,
      reason: error instanceof Error ? error.message : "unknown",
    });
    return {
      productId,
      ok: false,
      reason:
        "No se pudo leer la imagen del enlace (tiene que ser una imagen pública de hasta 4 MB).",
    };
  }

  try {
    await db.transaction(async (tx) => {
      const [main] = await tx
        .select({ id: productImages.id })
        .from(productImages)
        .where(
          and(
            eq(productImages.productId, productId),
            eq(productImages.isMain, true),
          ),
        )
        .limit(1);
      await tx.insert(productImages).values({
        productId,
        imageUrl: storedUrl,
        uploadStatus: "active",
        isMain: !main,
        sortOrder: nextImageSortOrder(productId),
      });
    });
  } catch (error) {
    console.error("product import: image row not saved", error);
    // The file has no row pointing at it: take it back out of storage.
    await deleteStoredFile(storedUrl).catch(() => undefined);
    return {
      productId,
      ok: false,
      reason: "No se pudo asociar la imagen al producto.",
    };
  }
  return { productId, ok: true };
}
