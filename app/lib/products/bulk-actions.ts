"use server";

import { and, asc, eq, inArray, lte, max } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import type { z } from "zod";

import {
  bulkCampaignSchema,
  bulkCategorySchema,
  bulkCollectionSchema,
  bulkFeaturedSchema,
  bulkDiscountSchema,
  bulkIdsSchema,
  bulkPriceSchema,
  describeSheetError,
  discountProblem,
  fromWallTime,
  parseAvailableDateInput,
  sheetPatchSchema,
  toAvailableDateInput,
  toWallTime,
  validateProductPatch,
  validateVariantPatch,
  variantRowLabel,
  type BulkActionResult,
  type BulkCampaignInput,
  type BulkCategoryInput,
  type BulkCollectionInput,
  type BulkDiscountInput,
  type BulkFeaturedInput,
  type BulkIdsInput,
  type BulkPriceInput,
  type SheetCellError,
  type SheetPatch,
  type SheetSaveResult,
} from "@/app/lib/products/bulk-edit";
import {
  resetMovedProductPositions,
  snapshotPlacements,
} from "@/app/lib/products/category-position";
import { watchBundlePrices } from "@/app/lib/merch/bundles";
import { getVariantLabel } from "@/app/lib/products/variants";
import { getStoreCategoryBadgeLabel } from "@/app/lib/store/category";
import { getCurrentUserProfile } from "@/app/lib/users/helpers";
import { db } from "@/db";
import {
  merchCollectionProducts,
  merchCollections,
  productCategories,
  products,
  productVariants,
  storeCampaignProducts,
  storeCampaigns,
} from "@/db/schema";

/*
 * Bulk writes for the admin products list. Each action is admin-only,
 * validated, capped, and runs in one transaction with the selected rows
 * locked, so a selection is either updated whole or not at all.
 */

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const NO_PERMISSION = "No tenés permisos para realizar esta acción.";
const STALE_SELECTION =
  "Algunos productos seleccionados ya no existen. Recargá la página y volvé a elegirlos.";

/** Thrown inside a transaction to roll it back with a message for the admin. */
class BulkAbort extends Error {
  constructor(
    message: string,
    readonly errors?: SheetCellError[],
  ) {
    super(message);
  }
}

async function isAdmin() {
  const profile = await getCurrentUserProfile();
  return profile?.role === "admin";
}

function productCount(count: number): string {
  return count === 1 ? "1 producto" : `${count} productos`;
}

/**
 * Everything the single-product actions revalidate, plus the layouts the
 * category and collection actions do, since a bulk edit can touch all three.
 */
function revalidateProductSurfaces(slugs: string[]) {
  revalidatePath("/dashboard/store/products");
  revalidatePath("/dashboard/store/analytics");
  revalidatePath("/(site)/dashboard/store", "layout");
  revalidatePath("/store");
  revalidatePath("/supplies");
  revalidatePath("/(site)/(routes)/(storefront)/merch", "layout");
  revalidatePath("/(site)/(routes)/(storefront)", "layout");
  for (const slug of slugs) revalidatePath(`/store/products/${slug}`);
}

/**
 * Locks the selection in id order, which keeps overlapping bulk edits from
 * deadlocking. A product deleted since the list loaded fails the whole
 * action: the admin chose a set, and a different set must not be written.
 */
async function lockProducts(tx: Tx, ids: number[]) {
  const rows = await tx
    .select({
      id: products.id,
      name: products.name,
      slug: products.slug,
      storeCategory: products.storeCategory,
      price: products.price,
      discount: products.discount,
      discountUnit: products.discountUnit,
      discountStartsAt: products.discountStartsAt,
      discountEndsAt: products.discountEndsAt,
      availableDate: products.availableDate,
      status: products.status,
    })
    .from(products)
    .where(inArray(products.id, ids))
    .orderBy(asc(products.id))
    .for("update");
  if (rows.length !== ids.length) throw new BulkAbort(STALE_SELECTION);
  return rows;
}

type LockedProduct = Awaited<ReturnType<typeof lockProducts>>[number];

function namesOf(rows: { name: string }[]): string {
  const shown = rows
    .slice(0, 3)
    .map((row) => `"${row.name}"`)
    .join(", ");
  return rows.length > 3 ? `${shown} y ${rows.length - 3} más` : shown;
}

async function runBulkAction<S extends z.ZodType>(
  schema: S,
  input: unknown,
  failure: string,
  work: (
    tx: Tx,
    data: z.output<S>,
  ) => Promise<{ changed: number; message: string; slugs: string[] }>,
): Promise<BulkActionResult> {
  if (!(await isAdmin()))
    return { success: false, message: NO_PERMISSION, changed: 0 };

  const parsed = schema.safeParse(input);
  if (!parsed.success)
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Los datos no son válidos.",
      changed: 0,
    };

  try {
    const result = await db.transaction((tx) => work(tx, parsed.data));
    revalidateProductSurfaces(result.slugs);
    return { success: true, message: result.message, changed: result.changed };
  } catch (error) {
    if (error instanceof BulkAbort)
      return { success: false, message: error.message, changed: 0 };
    console.error("[products/bulk-actions]", error);
    return { success: false, message: failure, changed: 0 };
  }
}

/** Rolls the action back when its write would unpublish a bundle. */
async function abortOnBundleProblem(check: () => Promise<string | null>) {
  const problem = await check();
  if (problem) throw new BulkAbort(problem);
}

function slugsOf(rows: { slug: string }[]): string[] {
  return rows.map((row) => row.slug);
}

export async function bulkSetProductPrice(
  input: BulkPriceInput,
): Promise<BulkActionResult> {
  return runBulkAction(
    bulkPriceSchema,
    input,
    "No se pudo cambiar el precio.",
    async (tx, { ids, price }) => {
      const rows = await lockProducts(tx, ids);
      // A discount already on a product has to survive the new price.
      const broken = rows.filter((row) =>
        discountProblem(price, row.discount ?? 0, row.discountUnit),
      );
      if (broken.length > 0)
        throw new BulkAbort(
          `Con ese precio, el descuento que ya tiene ${namesOf(broken)} lo dejaría en Bs0. Quitá o cambiá ese descuento primero.`,
        );

      const bundleProblem = await watchBundlePrices(tx, ids);
      const updated = await tx
        .update(products)
        .set({ price, updatedAt: new Date() })
        .where(inArray(products.id, ids))
        .returning({ id: products.id });
      await abortOnBundleProblem(bundleProblem);
      return {
        changed: updated.length,
        message: `Precio actualizado en ${productCount(updated.length)}.`,
        slugs: slugsOf(rows),
      };
    },
  );
}

export async function bulkSetProductDiscount(
  input: BulkDiscountInput,
): Promise<BulkActionResult> {
  return runBulkAction(
    bulkDiscountSchema,
    input,
    "No se pudo aplicar el descuento.",
    async (tx, { ids, discount, discountUnit, startsAt, endsAt }) => {
      const rows = await lockProducts(tx, ids);
      const broken = rows.filter((row) =>
        discountProblem(row.price, discount, discountUnit),
      );
      if (broken.length > 0)
        throw new BulkAbort(
          `Ese descuento dejaría en Bs0 a ${namesOf(broken)}. Bajá el descuento o quitá esos productos de la selección.`,
        );
      // The discount comes off a variant's own price too. An amount that is
      // not below one would leave that variant without its discount, so it
      // is refused here instead of being found out at the till.
      if (discountUnit === "amount" && discount > 0) {
        const tooCheap = await tx
          .selectDistinct({ productId: productVariants.productId })
          .from(productVariants)
          .where(
            and(
              inArray(productVariants.productId, ids),
              lte(productVariants.price, discount),
            ),
          );
        const affected = new Set(tooCheap.map((row) => row.productId));
        if (affected.size > 0)
          throw new BulkAbort(
            `Ese descuento es igual o mayor que el precio de alguna variante de ${namesOf(rows.filter((row) => affected.has(row.id)))}. Bajá el descuento, usá un porcentaje o quitá esos productos de la selección.`,
          );
      }

      const bundleProblem = await watchBundlePrices(tx, ids);
      const updated = await tx
        .update(products)
        .set({
          discount,
          discountUnit,
          discountStartsAt: fromWallTime(startsAt) ?? null,
          discountEndsAt: fromWallTime(endsAt) ?? null,
          updatedAt: new Date(),
        })
        .where(inArray(products.id, ids))
        .returning({ id: products.id });
      await abortOnBundleProblem(bundleProblem);
      return {
        changed: updated.length,
        message: `Descuento aplicado a ${productCount(updated.length)}.`,
        slugs: slugsOf(rows),
      };
    },
  );
}

export async function bulkRemoveProductDiscount(
  input: BulkIdsInput,
): Promise<BulkActionResult> {
  return runBulkAction(
    bulkIdsSchema,
    input,
    "No se pudo quitar el descuento.",
    async (tx, { ids }) => {
      const rows = await lockProducts(tx, ids);
      const updated = await tx
        .update(products)
        .set({
          discount: 0,
          discountStartsAt: null,
          discountEndsAt: null,
          updatedAt: new Date(),
        })
        .where(inArray(products.id, ids))
        .returning({ id: products.id });
      return {
        changed: updated.length,
        message: `Descuento quitado de ${productCount(updated.length)}.`,
        slugs: slugsOf(rows),
      };
    },
  );
}

export async function bulkSetProductCategory(
  input: BulkCategoryInput,
): Promise<BulkActionResult> {
  return runBulkAction(
    bulkCategorySchema,
    input,
    "No se pudo cambiar la categoría.",
    async (tx, { ids, productCategoryId }) => {
      // The category before the products: the order a category deletion
      // takes its locks in, so the two cannot deadlock.
      const [category] =
        productCategoryId === null
          ? []
          : await tx
              .select({
                id: productCategories.id,
                storeCategory: productCategories.storeCategory,
              })
              .from(productCategories)
              .where(eq(productCategories.id, productCategoryId))
              // Held until commit, so the category cannot be deleted under us.
              .for("share");
      if (productCategoryId !== null && !category)
        throw new BulkAbort("Esa categoría ya no existe.");
      const rows = await lockProducts(tx, ids);
      if (category) {
        const foreign = rows.filter(
          (row) => row.storeCategory !== category.storeCategory,
        );
        if (foreign.length > 0)
          throw new BulkAbort(
            `Esa categoría es de ${getStoreCategoryBadgeLabel(category.storeCategory)}, y ${namesOf(foreign)} no. Elegí productos de una sola tienda.`,
          );
      }

      const placements = await snapshotPlacements(tx, ids);
      const updated = await tx
        .update(products)
        .set({ productCategoryId, updatedAt: new Date() })
        .where(inArray(products.id, ids))
        .returning({ id: products.id });
      // The ones that actually changed category start over at position 0.
      await resetMovedProductPositions(tx, placements);
      return {
        changed: updated.length,
        message:
          productCategoryId === null
            ? `Categoría quitada de ${productCount(updated.length)}.`
            : `Categoría actualizada en ${productCount(updated.length)}.`,
        slugs: slugsOf(rows),
      };
    },
  );
}

/**
 * Featured products lead the storefront's default order, so this one shows
 * there as much as in the admin list.
 */
export async function bulkSetProductFeatured(
  input: BulkFeaturedInput,
): Promise<BulkActionResult> {
  return runBulkAction(
    bulkFeaturedSchema,
    input,
    "No se pudo cambiar el destacado.",
    async (tx, { ids, isFeatured }) => {
      const rows = await lockProducts(tx, ids);
      const updated = await tx
        .update(products)
        .set({ isFeatured, updatedAt: new Date() })
        .where(inArray(products.id, ids))
        .returning({ id: products.id });
      return {
        changed: updated.length,
        message: isFeatured
          ? `${productCount(updated.length)} ${updated.length === 1 ? "destacado" : "destacados"}.`
          : `Destacado quitado de ${productCount(updated.length)}.`,
        slugs: slugsOf(rows),
      };
    },
  );
}

/** New members go after the ones already in the collection. */
async function addToCollection(
  tx: Tx,
  collectionId: number,
  productIds: number[],
): Promise<number> {
  if (productIds.length === 0) return 0;
  const members = await tx
    .select({ productId: merchCollectionProducts.productId })
    .from(merchCollectionProducts)
    .where(
      and(
        eq(merchCollectionProducts.collectionId, collectionId),
        inArray(merchCollectionProducts.productId, productIds),
      ),
    );
  const held = new Set(members.map((member) => member.productId));
  const incoming = productIds.filter((id) => !held.has(id));
  if (incoming.length === 0) return 0;

  const [last] = await tx
    .select({ value: max(merchCollectionProducts.sortOrder) })
    .from(merchCollectionProducts)
    .where(eq(merchCollectionProducts.collectionId, collectionId));
  const start = (last?.value ?? -1) + 1;
  const inserted = await tx
    .insert(merchCollectionProducts)
    .values(
      incoming.map((productId, index) => ({
        collectionId,
        productId,
        sortOrder: start + index,
      })),
    )
    .onConflictDoNothing()
    .returning({ productId: merchCollectionProducts.productId });
  return inserted.length;
}

export async function bulkUpdateProductCollection(
  input: BulkCollectionInput,
): Promise<BulkActionResult> {
  return runBulkAction(
    bulkCollectionSchema,
    input,
    "No se pudo actualizar la colección.",
    async (tx, { ids, collectionId, mode }) => {
      const rows = await lockProducts(tx, ids);
      const foreign = rows.filter((row) => row.storeCategory !== "merch");
      if (foreign.length > 0)
        throw new BulkAbort(
          `Las colecciones son solo de Tiendita, y ${namesOf(foreign)} es de Insumos.`,
        );
      const [collection] = await tx
        .select({ id: merchCollections.id, name: merchCollections.name })
        .from(merchCollections)
        .where(eq(merchCollections.id, collectionId))
        .for("update");
      if (!collection) throw new BulkAbort("Esa colección ya no existe.");

      if (mode === "add") {
        const added = await addToCollection(tx, collectionId, ids);
        return {
          changed: added,
          message:
            added === 0
              ? `Ya estaban todos en "${collection.name}".`
              : `${productCount(added)} agregado${added === 1 ? "" : "s"} a "${collection.name}".`,
          slugs: slugsOf(rows),
        };
      }

      const removed = await tx
        .delete(merchCollectionProducts)
        .where(
          and(
            eq(merchCollectionProducts.collectionId, collectionId),
            inArray(merchCollectionProducts.productId, ids),
          ),
        )
        .returning({ productId: merchCollectionProducts.productId });
      return {
        changed: removed.length,
        message:
          removed.length === 0
            ? `Ninguno estaba en "${collection.name}".`
            : `${productCount(removed.length)} quitado${removed.length === 1 ? "" : "s"} de "${collection.name}".`,
        slugs: slugsOf(rows),
      };
    },
  );
}

/**
 * Adds the selection to a campaign's product list, or takes it out. Only the
 * grouping changes: prices and discounts stay as they are.
 */
export async function bulkUpdateProductCampaign(
  input: BulkCampaignInput,
): Promise<BulkActionResult> {
  return runBulkAction(
    bulkCampaignSchema,
    input,
    "No se pudo actualizar la campaña.",
    async (tx, { ids, campaignId, mode }) => {
      const rows = await lockProducts(tx, ids);
      const foreign = rows.filter((row) => row.storeCategory !== "merch");
      if (foreign.length > 0)
        throw new BulkAbort(
          `Las campañas son solo de Tiendita, y ${namesOf(foreign)} es de Insumos.`,
        );
      const [campaign] = await tx
        .select({ id: storeCampaigns.id, name: storeCampaigns.name })
        .from(storeCampaigns)
        .where(eq(storeCampaigns.id, campaignId))
        .for("update");
      if (!campaign) throw new BulkAbort("Esa campaña ya no existe.");

      if (mode === "add") {
        const added = await tx
          .insert(storeCampaignProducts)
          .values(ids.map((productId) => ({ campaignId, productId })))
          .onConflictDoNothing()
          .returning({ productId: storeCampaignProducts.productId });
        return {
          changed: added.length,
          message:
            added.length === 0
              ? `Ya estaban todos en "${campaign.name}".`
              : `${productCount(added.length)} agregado${added.length === 1 ? "" : "s"} a "${campaign.name}".`,
          slugs: slugsOf(rows),
        };
      }

      const removed = await tx
        .delete(storeCampaignProducts)
        .where(
          and(
            eq(storeCampaignProducts.campaignId, campaignId),
            inArray(storeCampaignProducts.productId, ids),
          ),
        )
        .returning({ productId: storeCampaignProducts.productId });
      return {
        changed: removed.length,
        message:
          removed.length === 0
            ? `Ninguno estaba en "${campaign.name}".`
            : `${productCount(removed.length)} quitado${removed.length === 1 ? "" : "s"} de "${campaign.name}".`,
        slugs: slugsOf(rows),
      };
    },
  );
}

function toSheetState(row: LockedProduct, hasVariants: boolean) {
  return {
    id: row.id,
    name: row.name,
    storeCategory: row.storeCategory,
    hasVariants,
    status: row.status,
    availableDate: toAvailableDateInput(row.availableDate),
    price: row.price,
    discount: row.discount ?? 0,
    discountUnit: row.discountUnit,
    discountStartsAt: toWallTime(row.discountStartsAt),
    discountEndsAt: toWallTime(row.discountEndsAt),
  };
}

async function applySheetPatch(tx: Tx, patch: SheetPatch) {
  const productIds = [
    ...new Set([
      ...patch.products.map((entry) => entry.id),
      ...patch.variants.map((entry) => entry.productId),
    ]),
  ];
  // Categories before products, the order a category deletion takes its
  // locks in, so the two cannot deadlock. They are read again below, with
  // the collections, once the products are held.
  const assignedCategoryIds = [
    ...new Set(
      patch.products.flatMap((entry) =>
        entry.productCategoryId != null ? [entry.productCategoryId] : [],
      ),
    ),
  ];
  if (assignedCategoryIds.length > 0)
    await tx
      .select({ id: productCategories.id })
      .from(productCategories)
      .where(inArray(productCategories.id, assignedCategoryIds))
      .orderBy(asc(productCategories.id))
      .for("share");

  const rows = await lockProducts(tx, productIds);
  const rowById = new Map(rows.map((row) => [row.id, row]));

  // Every variant of the touched products: which products have variants
  // decides where stock is edited, and the patched ones must still exist.
  const variantRows = await tx.query.productVariants.findMany({
    where: inArray(productVariants.productId, productIds),
    with: { selections: { with: { option: true, optionValue: true } } },
  });
  const variantById = new Map(variantRows.map((row) => [row.id, row]));
  const productsWithVariants = new Set(variantRows.map((row) => row.productId));

  const categoryIds = [
    ...new Set(
      patch.products.flatMap((entry) =>
        entry.productCategoryId != null ? [entry.productCategoryId] : [],
      ),
    ),
  ];
  const collectionIds = [
    ...new Set(patch.products.flatMap((entry) => entry.collectionIds ?? [])),
  ];
  const [categories, collections] = await Promise.all([
    categoryIds.length
      ? tx
          .select({
            id: productCategories.id,
            storeCategory: productCategories.storeCategory,
          })
          .from(productCategories)
          .where(inArray(productCategories.id, categoryIds))
          .for("share")
      : [],
    collectionIds.length
      ? tx
          .select({ id: merchCollections.id })
          .from(merchCollections)
          .where(inArray(merchCollections.id, collectionIds))
          .orderBy(asc(merchCollections.id))
          .for("update")
      : [],
  ]);
  const context = {
    categorySections: new Map(
      categories.map((category) => [category.id, category.storeCategory]),
    ),
    collectionIds: new Set(collections.map((collection) => collection.id)),
  };

  // Every row is checked before any is written, so the admin gets the whole
  // list of problems at once and nothing is saved while one remains.
  const errors: SheetCellError[] = [];
  for (const entry of patch.products) {
    const row = rowById.get(entry.id)!;
    errors.push(
      ...validateProductPatch(
        toSheetState(row, productsWithVariants.has(row.id)),
        entry,
        context,
      ),
    );
  }
  for (const entry of patch.variants) {
    const variant = variantById.get(entry.id);
    if (!variant || variant.productId !== entry.productId)
      throw new BulkAbort(
        "Una variante cambió o ya no existe. Recargá la página y probá de nuevo.",
      );
    errors.push(
      ...validateVariantPatch(
        variantRowLabel(
          rowById.get(entry.productId)!.name,
          getVariantLabel(variant) ?? `Variante ${variant.id}`,
        ),
        entry,
      ),
    );
  }
  if (errors.length > 0)
    throw new BulkAbort(
      errors.length === 1
        ? describeSheetError(errors[0])
        : `Hay ${errors.length} celdas con problemas. No se guardó nada. La primera: ${describeSheetError(errors[0])}`,
      errors,
    );

  const now = new Date();
  const written = new Set<number>();
  // Products whose shopper price can move with this save: their own price or
  // discount, or a variant's price.
  const bundleProblem = await watchBundlePrices(tx, [
    ...new Set([
      ...patch.products
        .filter(
          (entry) =>
            entry.price !== undefined ||
            entry.discount !== undefined ||
            entry.window !== undefined,
        )
        .map((entry) => entry.id),
      ...patch.variants
        .filter((entry) => entry.price !== undefined)
        .map((entry) => entry.productId),
    ]),
  ]);
  const placements = await snapshotPlacements(
    tx,
    patch.products
      .filter((entry) => entry.productCategoryId !== undefined)
      .map((entry) => entry.id),
  );
  for (const entry of patch.products) {
    await tx
      .update(products)
      .set({
        ...(entry.productCategoryId !== undefined && {
          productCategoryId: entry.productCategoryId,
        }),
        ...(entry.price !== undefined && { price: entry.price }),
        ...(entry.discount !== undefined && {
          discount: entry.discount.value,
          discountUnit: entry.discount.unit,
        }),
        ...(entry.window !== undefined && {
          discountStartsAt: fromWallTime(entry.window.startsAt) ?? null,
          discountEndsAt: fromWallTime(entry.window.endsAt) ?? null,
        }),
        // The same write as the list's inline stock edit: the column and
        // `updatedAt`, on a product that has no variants.
        ...(entry.stock !== undefined && { stock: entry.stock }),
        ...(entry.status !== undefined && { status: entry.status }),
        // Stored as the product form stores it: noon UTC of that day.
        ...(entry.availableDate !== undefined && {
          availableDate: parseAvailableDateInput(entry.availableDate),
        }),
        ...(entry.isFeatured !== undefined && {
          isFeatured: entry.isFeatured,
        }),
        updatedAt: now,
      })
      .where(eq(products.id, entry.id));
    written.add(entry.id);

    if (entry.collectionIds !== undefined) {
      const wanted = new Set(entry.collectionIds);
      const current = await tx
        .select({ collectionId: merchCollectionProducts.collectionId })
        .from(merchCollectionProducts)
        .where(eq(merchCollectionProducts.productId, entry.id));
      const held = new Set(current.map((row) => row.collectionId));
      const dropped = [...held].filter((id) => !wanted.has(id));
      if (dropped.length > 0)
        await tx
          .delete(merchCollectionProducts)
          .where(
            and(
              eq(merchCollectionProducts.productId, entry.id),
              inArray(merchCollectionProducts.collectionId, dropped),
            ),
          );
      // Kept memberships keep their place in the collection.
      for (const collectionId of wanted) {
        if (!held.has(collectionId))
          await addToCollection(tx, collectionId, [entry.id]);
      }
    }
  }

  // Products whose category changed start over at position 0.
  await resetMovedProductPositions(tx, placements);

  let variantsWritten = 0;
  for (const entry of patch.variants) {
    if (entry.price === undefined && entry.stock === undefined) continue;
    await tx
      .update(productVariants)
      .set({
        ...(entry.price !== undefined && { price: entry.price }),
        ...(entry.stock !== undefined && { stock: entry.stock }),
        updatedAt: now,
      })
      .where(eq(productVariants.id, entry.id));
    variantsWritten += 1;
  }
  // A product whose variants changed was edited too, as far as "last
  // updated" goes.
  const parentsOnly = [
    ...new Set(patch.variants.map((entry) => entry.productId)),
  ].filter((id) => !written.has(id));
  if (parentsOnly.length > 0)
    await tx
      .update(products)
      .set({ updatedAt: now })
      .where(inArray(products.id, parentsOnly));

  await abortOnBundleProblem(bundleProblem);

  return { changed: written.size + variantsWritten, slugs: slugsOf(rows) };
}

/**
 * Saves the spreadsheet: only the changed cells arrive, and they land in one
 * transaction. One bad cell rolls back all of them and comes back named.
 */
export async function saveProductSheet(
  input: SheetPatch,
): Promise<SheetSaveResult> {
  if (!(await isAdmin()))
    return { success: false, message: NO_PERMISSION, changed: 0 };

  const parsed = sheetPatchSchema.safeParse(input);
  if (!parsed.success)
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Los cambios no son válidos.",
      changed: 0,
    };
  const patch = parsed.data;
  const productIds = patch.products.map((entry) => entry.id);
  const variantIds = patch.variants.map((entry) => entry.id);
  if (
    new Set(productIds).size !== productIds.length ||
    new Set(variantIds).size !== variantIds.length
  )
    return {
      success: false,
      message: "Los cambios traen una fila repetida. Recargá la página.",
      changed: 0,
    };

  try {
    const result = await db.transaction((tx) => applySheetPatch(tx, patch));
    revalidateProductSurfaces(result.slugs);
    return {
      success: true,
      message:
        result.changed === 1
          ? "Se guardó 1 fila."
          : `Se guardaron ${result.changed} filas.`,
      changed: result.changed,
    };
  } catch (error) {
    if (error instanceof BulkAbort)
      return {
        success: false,
        message: error.message,
        changed: 0,
        errors: error.errors,
      };
    console.error("[products/bulk-actions] saveProductSheet", error);
    return {
      success: false,
      message: "No se pudieron guardar los cambios.",
      changed: 0,
    };
  }
}
