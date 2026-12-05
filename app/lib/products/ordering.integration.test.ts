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
  merchCollectionProducts,
  merchCollections,
  productCategories,
  products,
} from "@/db/schema";

/**
 * The Showcase's manual product order against a real database: one position
 * per product inside its category, one per collection it belongs to, a save
 * refused when the set on screen is no longer the set stored, and positions
 * that survive saving the collection or the product again.
 */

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
const state = vi.hoisted(() => ({
  db: undefined as unknown,
  role: "admin" as "admin" | "user",
}));
if (pool) state.db = drizzle(pool, { schema });
const db = state.db as ReturnType<typeof drizzle<typeof schema>>;

vi.mock("server-only", () => ({}));
vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  revalidatePath: vi.fn(),
}));
// App code only ever sees the disposable database.
vi.mock("@/db", () => ({
  get db() {
    return state.db;
  },
}));
vi.mock("@/app/lib/users/helpers", () => ({
  getCurrentUserProfile: async () => ({ role: state.role }),
}));

let saveCategoryProductOrder: (typeof import("./ordering"))["saveCategoryProductOrder"];
let saveCollectionProductOrder: (typeof import("./ordering"))["saveCollectionProductOrder"];
let fetchShowcaseProducts: (typeof import("./ordering-queries"))["fetchShowcaseProducts"];
let fetchShowcaseContextGroups: (typeof import("./ordering-queries"))["fetchShowcaseContextGroups"];
let fetchMerchCollections: (typeof import("@/app/lib/merch/collections"))["fetchMerchCollections"];
let syncMerchCollections: (typeof import("@/app/lib/merch/collections"))["syncMerchCollections"];
let saveMerchCollection: (typeof import("@/app/lib/merch/actions"))["saveMerchCollection"];

const describeDatabase = pool ? describe : describe.skip;

describeDatabase("manual product order (Vitrina)", () => {
  const run = `ord${process.pid}${Date.now().toString(36)}`;
  let categoryId: number;
  let otherCategoryId: number;
  let collectionId: number;
  /** Oldest first: a < b < c < d. `other` lives in the second category. */
  let a: number, b: number, c: number, d: number, other: number;
  const createdProductIds: number[] = [];
  const createdCollectionIds: number[] = [];
  const createdCategoryIds: number[] = [];

  async function createProduct(
    label: string,
    minutesAgo: number,
    values: Partial<typeof products.$inferInsert> = {},
  ) {
    const [row] = await db
      .insert(products)
      .values({
        name: `${run} ${label}`,
        slug: `${run}-${label}`,
        price: 10,
        stock: 5,
        storeCategory: "merch",
        createdAt: new Date(Date.now() - minutesAgo * 60_000),
        ...values,
      })
      .returning({ id: products.id });
    createdProductIds.push(row.id);
    return row.id;
  }

  async function categoryPositions(id: number) {
    const rows = await db
      .select({ id: products.id, sortOrder: products.sortOrder })
      .from(products)
      .where(eq(products.productCategoryId, id))
      .orderBy(asc(products.sortOrder), asc(products.id));
    return rows.map((row) => [row.id, row.sortOrder]);
  }

  async function collectionPositions() {
    const rows = await db
      .select({
        id: merchCollectionProducts.productId,
        sortOrder: merchCollectionProducts.sortOrder,
      })
      .from(merchCollectionProducts)
      .where(eq(merchCollectionProducts.collectionId, collectionId))
      .orderBy(
        asc(merchCollectionProducts.sortOrder),
        asc(merchCollectionProducts.productId),
      );
    return rows.map((row) => [row.id, row.sortOrder]);
  }

  async function publicCollectionProductIds() {
    const collections = await fetchMerchCollections();
    return collections.find((item) => item.id === collectionId)?.productIds;
  }

  const collectionInput = () => ({
    id: collectionId,
    name: `${run} collection`,
    slug: `${run}-collection`,
    description: "",
    imageUrl: "",
    campaignImageUrl: "",
    campaignTextTone: "dark" as const,
    showInHero: false,
    festivalId: null,
    isVisible: true,
    sortOrder: 1,
  });

  beforeAll(async () => {
    ({ saveCategoryProductOrder, saveCollectionProductOrder } =
      await import("./ordering"));
    ({ fetchShowcaseProducts, fetchShowcaseContextGroups } =
      await import("./ordering-queries"));
    ({ fetchMerchCollections, syncMerchCollections } =
      await import("@/app/lib/merch/collections"));
    ({ saveMerchCollection } = await import("@/app/lib/merch/actions"));
  });

  beforeEach(async () => {
    state.role = "admin";
    const categories = await db
      .insert(productCategories)
      .values([
        { name: `${run} totes`, slug: `${run}-totes`, storeCategory: "merch" },
        { name: `${run} pins`, slug: `${run}-pins`, storeCategory: "merch" },
      ])
      .returning({ id: productCategories.id });
    [categoryId, otherCategoryId] = categories.map((row) => row.id);
    createdCategoryIds.push(categoryId, otherCategoryId);

    a = await createProduct("a", 40, { productCategoryId: categoryId });
    b = await createProduct("b", 30, { productCategoryId: categoryId });
    c = await createProduct("c", 20, { productCategoryId: categoryId });
    d = await createProduct("d", 10);
    other = await createProduct("other", 5, {
      productCategoryId: otherCategoryId,
    });

    const [collection] = await db
      .insert(merchCollections)
      .values({
        name: `${run} collection`,
        slug: `${run}-collection`,
        isVisible: true,
        sortOrder: 1,
      })
      .returning({ id: merchCollections.id });
    collectionId = collection.id;
    createdCollectionIds.push(collectionId);
    await db
      .insert(merchCollectionProducts)
      .values([a, b, c].map((productId) => ({ collectionId, productId })));
  });

  afterEach(async () => {
    if (createdCollectionIds.length)
      await db
        .delete(merchCollections)
        .where(inArray(merchCollections.id, createdCollectionIds));
    if (createdProductIds.length)
      await db.delete(products).where(inArray(products.id, createdProductIds));
    if (createdCategoryIds.length)
      await db
        .delete(productCategories)
        .where(inArray(productCategories.id, createdCategoryIds));
    createdCollectionIds.length = 0;
    createdProductIds.length = 0;
    createdCategoryIds.length = 0;
  });

  afterAll(async () => {
    await pool?.end();
  });

  const categoryContext = () => ({
    kind: "category" as const,
    storeCategory: "merch" as const,
    productCategoryId: categoryId,
  });

  it("shows an unordered category newest first and saves positions 0..n-1", async () => {
    expect(
      (await fetchShowcaseProducts(categoryContext())).map((item) => item.id),
    ).toEqual([c, b, a]);

    const result = await saveCategoryProductOrder({
      storeCategory: "merch",
      productCategoryId: categoryId,
      orderedIds: [b, c, a],
    });
    expect(result).toEqual({ success: true, message: "Orden guardado." });
    expect(await categoryPositions(categoryId)).toEqual([
      [b, 0],
      [c, 1],
      [a, 2],
    ]);
    expect(
      (await fetchShowcaseProducts(categoryContext())).map((item) => item.id),
    ).toEqual([b, c, a]);
    // The other category is not touched.
    expect(await categoryPositions(otherCategoryId)).toEqual([[other, 0]]);
  });

  it("flags hidden and sold-out products and counts each context", async () => {
    await db
      .update(products)
      .set({ isVisible: false, stock: 0 })
      .where(eq(products.id, b));
    const items = await fetchShowcaseProducts(categoryContext());
    expect(items.find((item) => item.id === b)).toMatchObject({
      isVisible: false,
      outOfStock: true,
    });
    expect(items.find((item) => item.id === a)).toMatchObject({
      isVisible: true,
      outOfStock: false,
    });

    const options = (await fetchShowcaseContextGroups()).flatMap(
      (group) => group.options,
    );
    expect(
      options.find(
        ({ context }) =>
          context.kind === "category" &&
          context.productCategoryId === categoryId,
      )?.productCount,
    ).toBe(3);
    expect(
      options.find(
        ({ context }) =>
          context.kind === "collection" &&
          context.collectionId === collectionId,
      )?.productCount,
    ).toBe(3);
    expect(
      options.some(
        ({ context }) =>
          context.kind === "category" &&
          context.storeCategory === "supplies" &&
          context.productCategoryId === null,
      ),
    ).toBe(true);
  });

  it("orders the uncategorised products of a section apart from its categories", async () => {
    const uncategorised = {
      kind: "category" as const,
      storeCategory: "merch" as const,
      productCategoryId: null,
    };
    // Every merch product without a category is in this list, and the other
    // suites running alongside create and delete theirs while this runs. So
    // a save can find the list changed under it (and is retried), and what
    // is checked afterwards is the order of the products still there.
    let reordered: number[] = [];
    let saved = false;
    for (let attempt = 0; attempt < 5 && !saved; attempt += 1) {
      const ids = (await fetchShowcaseProducts(uncategorised)).map(
        (item) => item.id,
      );
      expect(ids).toContain(d);
      expect(ids).not.toContain(a);

      reordered = [d, ...ids.filter((id) => id !== d)].reverse();
      saved = (
        await saveCategoryProductOrder({
          storeCategory: "merch",
          productCategoryId: null,
          orderedIds: reordered,
        })
      ).success;
    }
    expect(saved).toBe(true);
    expect(reordered.at(-1)).toBe(d);

    const after = (await fetchShowcaseProducts(uncategorised)).map(
      (item) => item.id,
    );
    expect(after).toContain(d);
    expect(after.filter((id) => reordered.includes(id))).toEqual(
      reordered.filter((id) => after.includes(id)),
    );
    expect(await categoryPositions(categoryId)).toEqual([
      [a, 0],
      [b, 0],
      [c, 0],
    ]);
  });

  it("rejects a category order whose set is stale and writes nothing", async () => {
    await saveCategoryProductOrder({
      storeCategory: "merch",
      productCategoryId: categoryId,
      orderedIds: [a, b, c],
    });
    const before = await categoryPositions(categoryId);

    const attempts = [
      // A product joined the category after the grid was loaded.
      { productCategoryId: categoryId, orderedIds: [c, b] },
      // One on screen has since moved to another category.
      { productCategoryId: categoryId, orderedIds: [c, b, a, other] },
      { productCategoryId: categoryId, orderedIds: [c, c, a] },
      // The category was deleted.
      { productCategoryId: 2_000_000_000, orderedIds: [c, b, a] },
    ];
    for (const attempt of attempts) {
      const result = await saveCategoryProductOrder({
        storeCategory: "merch",
        ...attempt,
      });
      expect(result).toMatchObject({ success: false, stale: true });
      expect(result.message).toContain("Recargá");
    }
    // The category belongs to the other section.
    expect(
      await saveCategoryProductOrder({
        storeCategory: "supplies",
        productCategoryId: categoryId,
        orderedIds: [c, b, a],
      }),
    ).toMatchObject({ success: false, stale: true });
    expect(await categoryPositions(categoryId)).toEqual(before);
  });

  it("saves a collection's order and publishes its products in it", async () => {
    // Nobody ordered it: featured first, then newest, as before.
    await db
      .update(products)
      .set({ isFeatured: true })
      .where(eq(products.id, a));
    expect(await publicCollectionProductIds()).toEqual([a, c, b]);

    expect(
      await saveCollectionProductOrder({ collectionId, orderedIds: [b, a, c] }),
    ).toEqual({ success: true, message: "Orden guardado." });
    expect(await collectionPositions()).toEqual([
      [b, 0],
      [a, 1],
      [c, 2],
    ]);
    expect(await publicCollectionProductIds()).toEqual([b, a, c]);
    expect(
      (await fetchShowcaseProducts({ kind: "collection", collectionId })).map(
        (item) => item.id,
      ),
    ).toEqual([b, a, c]);
    // A collection's order is its own: the category keeps its positions.
    expect(await categoryPositions(categoryId)).toEqual([
      [a, 0],
      [b, 0],
      [c, 0],
    ]);
  });

  it("rejects a collection order whose set is stale and writes nothing", async () => {
    await saveCollectionProductOrder({ collectionId, orderedIds: [c, b, a] });
    await db
      .insert(merchCollectionProducts)
      .values({ collectionId, productId: d, sortOrder: 3 });
    const before = await collectionPositions();

    for (const orderedIds of [
      [a, b, c],
      [a, b, c, d, other],
      [a, a, b, c],
    ]) {
      const result = await saveCollectionProductOrder({
        collectionId,
        orderedIds,
      });
      expect(result).toMatchObject({ success: false, stale: true });
    }
    expect(
      await saveCollectionProductOrder({
        collectionId: 2_000_000_000,
        orderedIds: [a, b, c, d],
      }),
    ).toMatchObject({ success: false, stale: true });
    expect(await collectionPositions()).toEqual(before);
  });

  it("keeps positions when the collection is saved again and appends new products", async () => {
    await saveCollectionProductOrder({ collectionId, orderedIds: [c, a, b] });

    // Same products, in whatever order the form sends them.
    expect(
      (
        await saveMerchCollection({
          ...collectionInput(),
          productIds: [a, b, c],
        })
      ).success,
    ).toBe(true);
    expect(await collectionPositions()).toEqual([
      [c, 0],
      [a, 1],
      [b, 2],
    ]);

    // One leaves, two join: the rest keep their place, the new ones go last.
    expect(
      (
        await saveMerchCollection({
          ...collectionInput(),
          productIds: [other, d, b, c],
        })
      ).success,
    ).toBe(true);
    expect(await collectionPositions()).toEqual([
      [c, 0],
      [b, 2],
      [other, 3],
      [d, 4],
    ]);
    expect(await publicCollectionProductIds()).toEqual([c, b, other, d]);
  });

  it("starts a new collection unordered", async () => {
    const created = await saveMerchCollection({
      ...collectionInput(),
      id: undefined,
      slug: `${run}-second`,
      productIds: [a, b, c],
    });
    expect(created.success).toBe(true);
    createdCollectionIds.push(created.collectionId!);
    const rows = await db
      .select({ sortOrder: merchCollectionProducts.sortOrder })
      .from(merchCollectionProducts)
      .where(eq(merchCollectionProducts.collectionId, created.collectionId!));
    expect(rows.map((row) => row.sortOrder)).toEqual([0, 0, 0]);
  });

  it("keeps a product's positions when its own collections are saved again", async () => {
    await saveCollectionProductOrder({ collectionId, orderedIds: [c, a, b] });
    const [second] = await db
      .insert(merchCollections)
      .values({ name: `${run} second`, slug: `${run}-second`, sortOrder: 2 })
      .returning({ id: merchCollections.id });
    createdCollectionIds.push(second.id);
    await db.insert(merchCollectionProducts).values([
      { collectionId: second.id, productId: b, sortOrder: 0 },
      { collectionId: second.id, productId: c, sortOrder: 1 },
    ]);

    // The product form saves `a` with one collection kept and one added.
    await db.transaction((tx) =>
      syncMerchCollections(tx, a, [collectionId, second.id], "merch"),
    );
    expect(await collectionPositions()).toEqual([
      [c, 0],
      [a, 1],
      [b, 2],
    ]);
    const joined = await db
      .select({
        id: merchCollectionProducts.productId,
        sortOrder: merchCollectionProducts.sortOrder,
      })
      .from(merchCollectionProducts)
      .where(eq(merchCollectionProducts.collectionId, second.id))
      .orderBy(asc(merchCollectionProducts.sortOrder));
    expect(joined.map((row) => [row.id, row.sortOrder])).toEqual([
      [b, 0],
      [c, 1],
      [a, 2],
    ]);

    await db.transaction((tx) =>
      syncMerchCollections(tx, a, [second.id], "merch"),
    );
    expect(await collectionPositions()).toEqual([
      [c, 0],
      [b, 2],
    ]);
  });

  it("refuses non-admins and malformed input", async () => {
    expect(
      (
        await saveCategoryProductOrder({
          storeCategory: "merch",
          productCategoryId: categoryId,
          orderedIds: [],
        })
      ).success,
    ).toBe(false);
    expect(
      (
        await saveCollectionProductOrder({
          collectionId,
          orderedIds: [a, -1, c],
        })
      ).success,
    ).toBe(false);

    state.role = "user";
    expect(
      await saveCategoryProductOrder({
        storeCategory: "merch",
        productCategoryId: categoryId,
        orderedIds: [b, c, a],
      }),
    ).toMatchObject({ success: false });
    expect(
      await saveCollectionProductOrder({ collectionId, orderedIds: [b, c, a] }),
    ).toMatchObject({ success: false });
    await expect(fetchShowcaseProducts(categoryContext())).rejects.toThrow(
      "Unauthorized",
    );
    expect(await categoryPositions(categoryId)).toEqual([
      [a, 0],
      [b, 0],
      [c, 0],
    ]);
    expect(await collectionPositions()).toEqual([
      [a, 0],
      [b, 0],
      [c, 0],
    ]);
  });
});
