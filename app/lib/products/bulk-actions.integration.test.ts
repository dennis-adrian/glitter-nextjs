// @vitest-environment node

import { asc, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import * as schema from "@/db/schema";
import {
  merchBundleComponents,
  merchBundles,
  merchCollectionProducts,
  merchCollections,
  productCategories,
  products,
  productVariants,
} from "@/db/schema";

const session = vi.hoisted(() => ({
  profile: null as null | { id: number; role: "admin" | "user" },
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  revalidatePath: vi.fn(),
}));
vi.mock("@/app/lib/users/helpers", () => ({
  getCurrentUserProfile: async () => session.profile,
  getCurrentBaseProfile: async () => session.profile,
}));

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

function isSafeTestDatabase(url: string): boolean {
  try {
    const databaseName = decodeURIComponent(new URL(url).pathname.slice(1));
    return /(^|[_-])(test|ci)([_-]|$)/i.test(databaseName);
  } catch {
    return false;
  }
}

if (testDatabaseUrl && !isSafeTestDatabase(testDatabaseUrl)) {
  throw new Error(
    "TEST_DATABASE_URL must target a database whose name contains 'test' or 'ci'.",
  );
}

const pool = testDatabaseUrl
  ? new Pool({ connectionString: testDatabaseUrl, max: 4 })
  : null;
const integrationDb = pool ? drizzle(pool, { schema }) : null;
const describeDatabase = integrationDb ? describe : describe.skip;

let actions: typeof import("@/app/lib/products/bulk-actions");

function db() {
  return integrationDb!;
}

type Fixture = {
  merchCategoryId: number;
  suppliesCategoryId: number;
  collectionId: number;
  otherCollectionId: number;
  /** Tiendita, Bs100. */
  toteId: number;
  /** Tiendita, Bs20. */
  stickerId: number;
  /** Insumos, Bs50. */
  paperId: number;
  /** Tiendita, Bs80, with two variants. */
  shirtId: number;
  shirtSmallId: number;
  shirtMediumId: number;
};

let fixture: Fixture;

async function createFixture(): Promise<Fixture> {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const [merchCategory, suppliesCategory] = await db()
    .insert(productCategories)
    .values([
      { name: "Bolsos", slug: `bulk-bolsos-${suffix}`, storeCategory: "merch" },
      {
        name: "Papeles",
        slug: `bulk-papeles-${suffix}`,
        storeCategory: "supplies",
      },
    ])
    .returning();
  const [collection, otherCollection] = await db()
    .insert(merchCollections)
    .values([
      { name: `Festicker ${suffix}`, slug: `bulk-festicker-${suffix}` },
      { name: `Navidad ${suffix}`, slug: `bulk-navidad-${suffix}` },
    ])
    .returning();
  const [tote, sticker, paper, shirt] = await db()
    .insert(products)
    .values([
      {
        name: `Totebag ${suffix}`,
        slug: `bulk-tote-${suffix}`,
        price: 100,
        stock: 10,
        storeCategory: "merch",
      },
      {
        name: `Sticker ${suffix}`,
        slug: `bulk-sticker-${suffix}`,
        price: 20,
        stock: 40,
        storeCategory: "merch",
      },
      {
        name: `Papel ${suffix}`,
        slug: `bulk-papel-${suffix}`,
        price: 50,
        stock: 5,
        storeCategory: "supplies",
      },
      {
        name: `Polera ${suffix}`,
        slug: `bulk-polera-${suffix}`,
        price: 80,
        stock: 0,
        storeCategory: "merch",
      },
    ])
    .returning();
  const [small, medium] = await db()
    .insert(productVariants)
    .values([
      { productId: shirt.id, stock: 3, sortOrder: 0 },
      { productId: shirt.id, stock: 4, price: 90, sortOrder: 1 },
    ])
    .returning();
  // The tote is already in the collection, at a position worth keeping.
  await db().insert(merchCollectionProducts).values({
    collectionId: collection.id,
    productId: tote.id,
    sortOrder: 7,
  });

  return {
    merchCategoryId: merchCategory.id,
    suppliesCategoryId: suppliesCategory.id,
    collectionId: collection.id,
    otherCollectionId: otherCollection.id,
    toteId: tote.id,
    stickerId: sticker.id,
    paperId: paper.id,
    shirtId: shirt.id,
    shirtSmallId: small.id,
    shirtMediumId: medium.id,
  };
}

async function productRows(ids: number[]) {
  const rows = await db()
    .select()
    .from(products)
    .where(inArray(products.id, ids));
  return new Map(rows.map((row) => [row.id, row]));
}

async function membersOf(collectionId: number) {
  return db()
    .select({
      productId: merchCollectionProducts.productId,
      sortOrder: merchCollectionProducts.sortOrder,
    })
    .from(merchCollectionProducts)
    .where(eq(merchCollectionProducts.collectionId, collectionId))
    .orderBy(asc(merchCollectionProducts.sortOrder));
}

describeDatabase("bulk product actions", () => {
  beforeAll(async () => {
    // Forced, not `??=`: `node --env-file-if-exists=.env.local` has already
    // set POSTGRES_URL, and the actions query `@/db`, not the fixture pool.
    process.env.POSTGRES_URL = testDatabaseUrl!;
    process.env.CLERK_SECRET_KEY ??= "integration-test";
    process.env.RESEND_API_KEY ??= "integration-test";
    process.env.UPLOADTHING_TOKEN ??= "integration-test";
    const { pool: appPool } = await import("@/db");
    const appPoolUrl = (
      appPool as unknown as { options: { connectionString?: string } }
    ).options.connectionString;
    if (appPoolUrl !== testDatabaseUrl) {
      throw new Error(
        "The app's database pool does not target TEST_DATABASE_URL; refusing to run the bulk actions against it.",
      );
    }
    actions = await import("@/app/lib/products/bulk-actions");
  });

  beforeEach(async () => {
    session.profile = { id: 1, role: "admin" };
    fixture = await createFixture();
  });

  afterEach(async () => {
    // Variants and collection memberships go with their products.
    await db()
      .delete(products)
      .where(
        inArray(products.id, [
          fixture.toteId,
          fixture.stickerId,
          fixture.paperId,
          fixture.shirtId,
        ]),
      );
    await db()
      .delete(merchCollections)
      .where(
        inArray(merchCollections.id, [
          fixture.collectionId,
          fixture.otherCollectionId,
        ]),
      );
    await db()
      .delete(productCategories)
      .where(
        inArray(productCategories.id, [
          fixture.merchCategoryId,
          fixture.suppliesCategoryId,
        ]),
      );
  });

  afterAll(async () => {
    await pool?.end();
    await (await import("@/db")).pool.end();
  });

  it("refuses anyone who is not an admin", async () => {
    session.profile = { id: 2, role: "user" };
    const ids = [fixture.toteId];
    const results = await Promise.all([
      actions.bulkSetProductPrice({ ids, price: 1 }),
      actions.bulkSetProductDiscount({
        ids,
        discount: 10,
        discountUnit: "percentage",
      }),
      actions.bulkRemoveProductDiscount({ ids }),
      actions.bulkSetProductCategory({ ids, productCategoryId: null }),
      actions.bulkSetProductFeatured({ ids, isFeatured: true }),
      actions.bulkUpdateProductCollection({
        ids,
        collectionId: fixture.collectionId,
        mode: "remove",
      }),
      actions.saveProductSheet({
        products: [{ id: fixture.toteId, price: 1 }],
        variants: [],
      }),
    ]);
    for (const result of results)
      expect(result).toMatchObject({ success: false, changed: 0 });

    session.profile = null;
    expect(await actions.bulkSetProductPrice({ ids, price: 1 })).toMatchObject({
      success: false,
      changed: 0,
    });

    const rows = await productRows(ids);
    expect(rows.get(fixture.toteId)?.price).toBe(100);
    expect(rows.get(fixture.toteId)?.isFeatured).toBe(false);
    expect(await membersOf(fixture.collectionId)).toHaveLength(1);
  });

  it("marks a selection from both stores as featured, then removes it", async () => {
    const ids = [fixture.toteId, fixture.paperId];
    expect(
      await actions.bulkSetProductFeatured({ ids, isFeatured: true }),
    ).toMatchObject({ success: true, changed: 2 });
    let rows = await productRows([...ids, fixture.stickerId]);
    expect(rows.get(fixture.toteId)?.isFeatured).toBe(true);
    expect(rows.get(fixture.paperId)?.isFeatured).toBe(true);
    // Not selected, not touched.
    expect(rows.get(fixture.stickerId)?.isFeatured).toBe(false);

    expect(
      await actions.bulkSetProductFeatured({ ids, isFeatured: false }),
    ).toMatchObject({ success: true, changed: 2 });
    rows = await productRows(ids);
    for (const row of rows.values()) expect(row.isFeatured).toBe(false);
  });

  it("features nothing when one selected product no longer exists", async () => {
    expect(
      await actions.bulkSetProductFeatured({
        ids: [fixture.toteId, 2_000_000_000],
        isFeatured: true,
      }),
    ).toMatchObject({ success: false, changed: 0 });
    expect(
      (await productRows([fixture.toteId])).get(fixture.toteId)?.isFeatured,
    ).toBe(false);
  });

  it("sets one price on the whole selection", async () => {
    const ids = [fixture.toteId, fixture.stickerId, fixture.paperId];
    const result = await actions.bulkSetProductPrice({ ids, price: 35.5 });
    expect(result).toMatchObject({ success: true, changed: 3 });
    const rows = await productRows(ids);
    expect([...rows.values()].map((row) => row.price)).toEqual([
      35.5, 35.5, 35.5,
    ]);
  });

  it("refuses a price that an existing discount would take to zero, for every product", async () => {
    await db()
      .update(products)
      .set({ discount: 15, discountUnit: "amount" })
      .where(eq(products.id, fixture.stickerId));

    const ids = [fixture.toteId, fixture.stickerId];
    const result = await actions.bulkSetProductPrice({ ids, price: 15 });
    expect(result).toMatchObject({ success: false, changed: 0 });
    expect(result.message).toContain("Sticker");

    const rows = await productRows(ids);
    expect(rows.get(fixture.toteId)?.price).toBe(100);
    expect(rows.get(fixture.stickerId)?.price).toBe(20);
  });

  it("stores a discount with its window, read as store time", async () => {
    const ids = [fixture.toteId, fixture.stickerId];
    const result = await actions.bulkSetProductDiscount({
      ids,
      discount: 20,
      discountUnit: "percentage",
      startsAt: "2026-12-01T00:00",
      endsAt: "2026-12-24T23:59",
    });
    expect(result).toMatchObject({ success: true, changed: 2 });

    const rows = await productRows(ids);
    for (const id of ids) {
      const row = rows.get(id)!;
      expect(row.discount).toBe(20);
      expect(row.discountUnit).toBe("percentage");
      // Midnight in La Paz is 04:00 UTC.
      expect(row.discountStartsAt?.toISOString()).toBe(
        "2026-12-01T04:00:00.000Z",
      );
      expect(row.discountEndsAt?.toISOString()).toBe(
        "2026-12-25T03:59:00.000Z",
      );
    }
  });

  it("stores an open-ended discount, and replaces a window with none", async () => {
    const ids = [fixture.toteId];
    await actions.bulkSetProductDiscount({
      ids,
      discount: 10,
      discountUnit: "amount",
      endsAt: "2026-12-24T23:59",
    });
    let row = (await productRows(ids)).get(fixture.toteId)!;
    expect(row.discountStartsAt).toBeNull();
    expect(row.discountEndsAt).not.toBeNull();

    await actions.bulkSetProductDiscount({
      ids,
      discount: 5,
      discountUnit: "amount",
    });
    row = (await productRows(ids)).get(fixture.toteId)!;
    expect(row.discount).toBe(5);
    expect(row.discountStartsAt).toBeNull();
    expect(row.discountEndsAt).toBeNull();
  });

  it("refuses a discount, even a scheduled one, that would take a published combo off the store", async () => {
    // Tote Bs100 + sticker Bs20 = Bs120 apart; the combo sells at Bs100.
    const [bundle] = await db()
      .insert(merchBundles)
      .values({
        name: `Kit ${fixture.toteId}`,
        slug: `bulk-kit-${fixture.toteId}`,
        price: 100,
        isVisible: true,
      })
      .returning();
    try {
      await db()
        .insert(merchBundleComponents)
        .values([
          { bundleId: bundle.id, productId: fixture.toteId, quantity: 1 },
          { bundleId: bundle.id, productId: fixture.stickerId, quantity: 1 },
        ]);
      const ids = [fixture.toteId, fixture.stickerId];

      // 30% off both is Bs84 apart: cheaper than the combo.
      for (const window of [
        {},
        { startsAt: "2099-01-01T00:00", endsAt: "2099-01-31T23:59" },
      ]) {
        const refused = await actions.bulkSetProductDiscount({
          ids,
          discount: 30,
          discountUnit: "percentage",
          ...window,
        });
        expect(refused.success).toBe(false);
        expect(refused.message).toContain(bundle.name);
        expect((await productRows(ids)).get(fixture.toteId)?.discount).toBe(0);
      }

      // 10% off is Bs108 apart: the combo still saves.
      expect(
        await actions.bulkSetProductDiscount({
          ids,
          discount: 10,
          discountUnit: "percentage",
        }),
      ).toMatchObject({ success: true, changed: 2 });

      // A price that undercuts it is refused the same way.
      const cheaper = await actions.bulkSetProductPrice({
        ids: [fixture.toteId],
        price: 60,
      });
      expect(cheaper.success).toBe(false);
      expect(cheaper.message).toContain(bundle.name);
    } finally {
      await db().delete(merchBundles).where(eq(merchBundles.id, bundle.id));
    }
  });

  it("refuses a discount that would take any selected product to zero", async () => {
    const ids = [fixture.toteId, fixture.stickerId];
    // Bs20 off: fine on the Bs100 tote, everything on the Bs20 sticker.
    const result = await actions.bulkSetProductDiscount({
      ids,
      discount: 20,
      discountUnit: "amount",
    });
    expect(result).toMatchObject({ success: false, changed: 0 });
    expect(result.message).toContain("Sticker");

    const rows = await productRows(ids);
    expect(rows.get(fixture.toteId)?.discount).toBe(0);
    expect(rows.get(fixture.stickerId)?.discount).toBe(0);
  });

  it("refuses a window that ends before it starts", async () => {
    const result = await actions.bulkSetProductDiscount({
      ids: [fixture.toteId],
      discount: 10,
      discountUnit: "percentage",
      startsAt: "2026-12-24T00:00",
      endsAt: "2026-12-01T00:00",
    });
    expect(result).toMatchObject({ success: false, changed: 0 });
  });

  it("removes the discount and its window", async () => {
    const ids = [fixture.toteId, fixture.stickerId];
    await actions.bulkSetProductDiscount({
      ids,
      discount: 10,
      discountUnit: "percentage",
      startsAt: "2026-12-01T00:00",
    });
    const result = await actions.bulkRemoveProductDiscount({ ids });
    expect(result).toMatchObject({ success: true, changed: 2 });
    for (const row of (await productRows(ids)).values()) {
      expect(row.discount).toBe(0);
      expect(row.discountStartsAt).toBeNull();
      expect(row.discountEndsAt).toBeNull();
    }
  });

  it("refuses a category for a selection that mixes both stores", async () => {
    const ids = [fixture.toteId, fixture.paperId];
    const result = await actions.bulkSetProductCategory({
      ids,
      productCategoryId: fixture.merchCategoryId,
    });
    expect(result).toMatchObject({ success: false, changed: 0 });
    expect(result.message).toContain("Papel");

    const rows = await productRows(ids);
    expect(rows.get(fixture.toteId)?.productCategoryId).toBeNull();
    expect(rows.get(fixture.paperId)?.productCategoryId).toBeNull();
  });

  it("refuses a category of the other store", async () => {
    const result = await actions.bulkSetProductCategory({
      ids: [fixture.toteId, fixture.stickerId],
      productCategoryId: fixture.suppliesCategoryId,
    });
    expect(result).toMatchObject({ success: false, changed: 0 });
  });

  it("sets a category of the products' own store, then clears it", async () => {
    const ids = [fixture.toteId, fixture.stickerId];
    expect(
      await actions.bulkSetProductCategory({
        ids,
        productCategoryId: fixture.merchCategoryId,
      }),
    ).toMatchObject({ success: true, changed: 2 });
    for (const row of (await productRows(ids)).values())
      expect(row.productCategoryId).toBe(fixture.merchCategoryId);

    // Clearing needs no single store: there is nothing to mismatch.
    const all = [...ids, fixture.paperId];
    expect(
      await actions.bulkSetProductCategory({
        ids: all,
        productCategoryId: null,
      }),
    ).toMatchObject({ success: true, changed: 3 });
    for (const row of (await productRows(all)).values())
      expect(row.productCategoryId).toBeNull();
  });

  it("adds to a collection after its current members, and counts only the new ones", async () => {
    const result = await actions.bulkUpdateProductCollection({
      ids: [fixture.toteId, fixture.stickerId, fixture.shirtId],
      collectionId: fixture.collectionId,
      mode: "add",
    });
    expect(result).toMatchObject({ success: true, changed: 2 });

    const members = await membersOf(fixture.collectionId);
    expect(members).toHaveLength(3);
    expect(members[0]).toEqual({ productId: fixture.toteId, sortOrder: 7 });
    expect(members.slice(1).map((member) => member.sortOrder)).toEqual([8, 9]);
  });

  it("removes from one collection and leaves the others alone", async () => {
    await db().insert(merchCollectionProducts).values({
      collectionId: fixture.otherCollectionId,
      productId: fixture.toteId,
    });
    const result = await actions.bulkUpdateProductCollection({
      ids: [fixture.toteId, fixture.stickerId],
      collectionId: fixture.collectionId,
      mode: "remove",
    });
    expect(result).toMatchObject({ success: true, changed: 1 });
    expect(await membersOf(fixture.collectionId)).toHaveLength(0);
    expect(await membersOf(fixture.otherCollectionId)).toHaveLength(1);
  });

  it("refuses collections for a selection with a product from Insumos", async () => {
    const result = await actions.bulkUpdateProductCollection({
      ids: [fixture.stickerId, fixture.paperId],
      collectionId: fixture.collectionId,
      mode: "add",
    });
    expect(result).toMatchObject({ success: false, changed: 0 });
    expect(await membersOf(fixture.collectionId)).toHaveLength(1);
  });

  it("writes nothing when one selected product no longer exists", async () => {
    const result = await actions.bulkSetProductPrice({
      ids: [fixture.toteId, 2_000_000_000],
      price: 1,
    });
    expect(result).toMatchObject({ success: false, changed: 0 });
    expect(
      (await productRows([fixture.toteId])).get(fixture.toteId)?.price,
    ).toBe(100);
  });

  it("refuses more products than the cap", async () => {
    const ids = Array.from({ length: 501 }, (_, index) => index + 1);
    expect(await actions.bulkSetProductPrice({ ids, price: 1 })).toMatchObject({
      success: false,
      changed: 0,
    });
  });

  describe("spreadsheet", () => {
    it("saves only the cells it is sent, across products, variants and collections", async () => {
      const result = await actions.saveProductSheet({
        products: [
          {
            id: fixture.toteId,
            productCategoryId: fixture.merchCategoryId,
            price: 110,
            discount: { value: 10, unit: "amount" },
            window: { startsAt: "2026-12-01T00:00", endsAt: "" },
            stock: 25,
            status: "sale",
            collectionIds: [fixture.collectionId, fixture.otherCollectionId],
          },
          { id: fixture.stickerId, stock: 0 },
        ],
        variants: [
          { id: fixture.shirtSmallId, productId: fixture.shirtId, stock: 9 },
          {
            id: fixture.shirtMediumId,
            productId: fixture.shirtId,
            price: null,
          },
        ],
      });
      expect(result).toMatchObject({ success: true, changed: 4 });

      const rows = await productRows([fixture.toteId, fixture.stickerId]);
      expect(rows.get(fixture.toteId)).toMatchObject({
        productCategoryId: fixture.merchCategoryId,
        price: 110,
        discount: 10,
        discountUnit: "amount",
        discountEndsAt: null,
        stock: 25,
        status: "sale",
      });
      expect(rows.get(fixture.toteId)?.discountStartsAt?.toISOString()).toBe(
        "2026-12-01T04:00:00.000Z",
      );
      // Untouched cells of a touched row stay as they were.
      expect(rows.get(fixture.stickerId)).toMatchObject({
        stock: 0,
        price: 20,
        status: "available",
      });

      const variants = await db()
        .select()
        .from(productVariants)
        .where(eq(productVariants.productId, fixture.shirtId))
        .orderBy(asc(productVariants.sortOrder));
      expect(variants.map(({ stock, price }) => ({ stock, price }))).toEqual([
        { stock: 9, price: null },
        { stock: 4, price: null },
      ]);

      // The membership it already had keeps its position.
      expect(await membersOf(fixture.collectionId)).toEqual([
        { productId: fixture.toteId, sortOrder: 7 },
      ]);
      expect(await membersOf(fixture.otherCollectionId)).toHaveLength(1);
    });

    it("saves nothing when one row is bad, and names the row and the field", async () => {
      const result = await actions.saveProductSheet({
        products: [
          { id: fixture.toteId, price: 150, stock: 99 },
          // Bs20 off a Bs20 product.
          { id: fixture.stickerId, discount: { value: 20, unit: "amount" } },
        ],
        variants: [
          { id: fixture.shirtSmallId, productId: fixture.shirtId, stock: 50 },
        ],
      });
      expect(result).toMatchObject({ success: false, changed: 0 });
      expect(result.errors).toHaveLength(1);
      expect(result.errors?.[0]).toMatchObject({
        kind: "product",
        id: fixture.stickerId,
        field: "discount",
      });
      expect(result.message).toMatch(/^Sticker .*, descuento: /);

      const rows = await productRows([fixture.toteId, fixture.stickerId]);
      expect(rows.get(fixture.toteId)).toMatchObject({ price: 100, stock: 10 });
      expect(rows.get(fixture.stickerId)?.discount).toBe(0);
      const [small] = await db()
        .select()
        .from(productVariants)
        .where(eq(productVariants.id, fixture.shirtSmallId));
      expect(small.stock).toBe(3);
    });

    it("rolls back the rows already written when a later write fails", async () => {
      // Passes every rule, then overflows the integer column: by then the
      // tote's row and the variant-less checks are done and its update ran.
      const result = await actions.saveProductSheet({
        products: [
          { id: fixture.toteId, price: 150 },
          { id: fixture.stickerId, stock: 30_000_000_000 },
        ],
        variants: [],
      });
      expect(result).toMatchObject({ success: false, changed: 0 });
      expect(result.errors).toBeUndefined();

      const rows = await productRows([fixture.toteId, fixture.stickerId]);
      expect(rows.get(fixture.toteId)?.price).toBe(100);
      expect(rows.get(fixture.stickerId)?.stock).toBe(40);
    });

    it("refuses a variant sent under the wrong product", async () => {
      const result = await actions.saveProductSheet({
        products: [{ id: fixture.toteId, price: 150 }],
        variants: [
          { id: fixture.shirtSmallId, productId: fixture.toteId, stock: 50 },
        ],
      });
      expect(result).toMatchObject({ success: false, changed: 0 });
      expect(
        (await productRows([fixture.toteId])).get(fixture.toteId)?.price,
      ).toBe(100);
    });

    it("refuses product stock on a product that has variants", async () => {
      const result = await actions.saveProductSheet({
        products: [{ id: fixture.shirtId, stock: 5 }],
        variants: [],
      });
      expect(result).toMatchObject({ success: false, changed: 0 });
      expect(result.errors?.[0]).toMatchObject({ field: "stock" });
    });

    it("refuses a category of the other store and collections outside Tiendita", async () => {
      const result = await actions.saveProductSheet({
        products: [
          { id: fixture.toteId, productCategoryId: fixture.suppliesCategoryId },
          { id: fixture.paperId, collectionIds: [fixture.collectionId] },
        ],
        variants: [],
      });
      expect(result).toMatchObject({ success: false, changed: 0 });
      expect(result.errors?.map((error) => error.field)).toEqual([
        "category",
        "collections",
      ]);
      expect(
        (await productRows([fixture.toteId])).get(fixture.toteId)
          ?.productCategoryId,
      ).toBeNull();
    });

    it("refuses presale on a product with no date, pointing at the date column", async () => {
      const result = await actions.saveProductSheet({
        products: [
          { id: fixture.toteId, status: "presale" },
          { id: fixture.stickerId, price: 25 },
        ],
        variants: [],
      });
      expect(result).toMatchObject({ success: false, changed: 0 });
      expect(result.errors).toHaveLength(1);
      expect(result.errors?.[0]).toMatchObject({
        id: fixture.toteId,
        field: "availableDate",
        message: "Poné la fecha de disponibilidad en esta fila.",
      });

      const rows = await productRows([fixture.toteId, fixture.stickerId]);
      expect(rows.get(fixture.toteId)?.status).toBe("available");
      expect(rows.get(fixture.stickerId)?.price).toBe(20);
    });

    it("saves presale and its availability date in one save", async () => {
      const result = await actions.saveProductSheet({
        products: [
          {
            id: fixture.toteId,
            status: "presale",
            availableDate: "2026-12-20",
            isFeatured: true,
          },
          {
            id: fixture.stickerId,
            status: "presale",
            availableDate: "2027-01-15",
          },
        ],
        variants: [],
      });
      expect(result).toMatchObject({ success: true, changed: 2 });

      const rows = await productRows([fixture.toteId, fixture.stickerId]);
      expect(rows.get(fixture.toteId)).toMatchObject({
        status: "presale",
        isFeatured: true,
      });
      // The day, at noon UTC: what the product form stores for the same date.
      expect(rows.get(fixture.toteId)?.availableDate?.toISOString()).toBe(
        "2026-12-20T12:00:00.000Z",
      );
      expect(rows.get(fixture.stickerId)?.availableDate?.toISOString()).toBe(
        "2027-01-15T12:00:00.000Z",
      );
    });

    it("accepts presale on a product whose date is already stored, and keeps it", async () => {
      const stored = new Date("2026-12-20T12:00:00.000Z");
      await db()
        .update(products)
        .set({ availableDate: stored })
        .where(eq(products.id, fixture.toteId));

      expect(
        await actions.saveProductSheet({
          products: [{ id: fixture.toteId, status: "presale" }],
          variants: [],
        }),
      ).toMatchObject({ success: true, changed: 1 });
      let row = (await productRows([fixture.toteId])).get(fixture.toteId)!;
      expect(row.status).toBe("presale");
      expect(row.availableDate?.toISOString()).toBe(stored.toISOString());

      // Leaving presale does not clear the date.
      await actions.saveProductSheet({
        products: [{ id: fixture.toteId, status: "available" }],
        variants: [],
      });
      row = (await productRows([fixture.toteId])).get(fixture.toteId)!;
      expect(row.status).toBe("available");
      expect(row.availableDate?.toISOString()).toBe(stored.toISOString());
    });

    it("refuses a date for a product that is not in presale, and a day that does not exist", async () => {
      const notPresale = await actions.saveProductSheet({
        products: [{ id: fixture.toteId, availableDate: "2026-12-20" }],
        variants: [],
      });
      expect(notPresale).toMatchObject({ success: false, changed: 0 });
      expect(notPresale.errors?.[0]).toMatchObject({ field: "availableDate" });

      const impossible = await actions.saveProductSheet({
        products: [
          {
            id: fixture.toteId,
            status: "presale",
            availableDate: "2026-02-30",
          },
        ],
        variants: [],
      });
      expect(impossible).toMatchObject({ success: false, changed: 0 });
      expect(impossible.errors?.[0]).toMatchObject({ field: "availableDate" });

      const row = (await productRows([fixture.toteId])).get(fixture.toteId)!;
      expect(row.status).toBe("available");
      expect(row.availableDate).toBeNull();
    });

    it("checks a price change against the discount stored in the database", async () => {
      await db()
        .update(products)
        .set({ discount: 60, discountUnit: "amount" })
        .where(eq(products.id, fixture.toteId));
      const result = await actions.saveProductSheet({
        products: [{ id: fixture.toteId, price: 50 }],
        variants: [],
      });
      expect(result).toMatchObject({ success: false, changed: 0 });
      expect(result.errors?.[0]).toMatchObject({ field: "price" });
    });

    it("refuses an empty patch and a repeated row", async () => {
      expect(
        await actions.saveProductSheet({ products: [], variants: [] }),
      ).toMatchObject({ success: false, changed: 0 });
      expect(
        await actions.saveProductSheet({
          products: [
            { id: fixture.toteId, price: 1 },
            { id: fixture.toteId, price: 2 },
          ],
          variants: [],
        }),
      ).toMatchObject({ success: false, changed: 0 });
      expect(
        (await productRows([fixture.toteId])).get(fixture.toteId)?.price,
      ).toBe(100);
    });
  });
});
