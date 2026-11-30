// @vitest-environment node
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { inArray, like } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import * as schema from "@/db/schema";

const state = vi.hoisted(() => ({
  db: undefined as unknown as NodePgDatabase<typeof schema>,
}));
vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({
  get db() {
    return state.db;
  },
}));

import { appendMovedProducts, snapshotPlacements } from "./category-position";

// Only ever the disposable database `test:integration` names. `@/db` is
// mocked above, before anything imports it.
const connectionString = process.env.TEST_DATABASE_URL;

function isSafeTestDatabase(url: string): boolean {
  try {
    const databaseName = decodeURIComponent(new URL(url).pathname.slice(1));
    return /(^|[_-])(test|ci)([_-]|$)/i.test(databaseName);
  } catch {
    return false;
  }
}

if (connectionString && !isSafeTestDatabase(connectionString)) {
  throw new Error(
    "TEST_DATABASE_URL must target a database whose name contains 'test' or 'ci'.",
  );
}

const PREFIX = `catpos-${process.pid}-`;
const { productCategories, products } = schema;

describe.skipIf(!connectionString)("appendMovedProducts", () => {
  const pool = connectionString ? new Pool({ connectionString }) : null;
  let categoryA: number;
  let categoryB: number;

  async function cleanup() {
    await state.db.delete(products).where(like(products.slug, `${PREFIX}%`));
    await state.db
      .delete(productCategories)
      .where(like(productCategories.slug, `${PREFIX}%`));
  }

  async function add(
    name: string,
    productCategoryId: number | null,
    sortOrder: number,
  ) {
    const [product] = await state.db
      .insert(products)
      .values({
        name,
        slug: `${PREFIX}${name}`,
        price: 10,
        productCategoryId,
        sortOrder,
        // Insumos throughout: the ordering suite reorders every uncategorized
        // Tiendita product and must not find this file's among them.
        storeCategory: "supplies",
      })
      .returning({ id: products.id });
    return product.id;
  }

  /** Moves products the way every caller does: snapshot, write, append. */
  async function move(
    ids: number[],
    change: Partial<typeof products.$inferInsert>,
  ) {
    await state.db.transaction(async (tx) => {
      const before = await snapshotPlacements(tx, ids);
      await tx.update(products).set(change).where(inArray(products.id, ids));
      await appendMovedProducts(tx, before);
    });
  }

  async function positions(ids: number[]) {
    const rows = await state.db
      .select({ id: products.id, sortOrder: products.sortOrder })
      .from(products)
      .where(inArray(products.id, ids));
    return ids.map((id) => rows.find((row) => row.id === id)!.sortOrder);
  }

  beforeAll(() => {
    state.db = drizzle(pool!, { schema });
  });
  beforeEach(async () => {
    await cleanup();
    const created = await state.db
      .insert(productCategories)
      .values([
        { name: "A", slug: `${PREFIX}a`, storeCategory: "supplies" },
        { name: "B", slug: `${PREFIX}b`, storeCategory: "supplies" },
      ])
      .returning({ id: productCategories.id, name: productCategories.name });
    categoryA = created.find((category) => category.name === "A")!.id;
    categoryB = created.find((category) => category.name === "B")!.id;
  });
  afterAll(async () => {
    await cleanup();
    await pool?.end();
  });

  it("puts products that changed category after the ones already there, in their own order", async () => {
    const a2 = await add("a2", categoryA, 1);
    const a1 = await add("a1", categoryA, 0);
    const b = [
      await add("b1", categoryB, 0),
      await add("b2", categoryB, 1),
      await add("b3", categoryB, 2),
    ];

    await move([a2, a1], { productCategoryId: categoryB });

    // The order saved for B is untouched, and the arrivals follow it.
    expect(await positions(b)).toEqual([0, 1, 2]);
    expect(await positions([a1, a2])).toEqual([3, 4]);
  });

  it("leaves a product alone when its category was set to the one it has", async () => {
    const stays = await add("stays", categoryB, 0);
    const other = await add("other", categoryB, 1);
    const arrives = await add("arrives", categoryA, 0);

    await move([stays, arrives], { productCategoryId: categoryB });

    expect(await positions([stays, other, arrives])).toEqual([0, 1, 2]);
  });

  it("starts an empty category at the first position", async () => {
    const first = await add("first", categoryA, 7);
    const second = await add("second", categoryA, 9);

    await move([first, second], { productCategoryId: categoryB });

    expect(await positions([first, second])).toEqual([0, 1]);
  });

  it("treats losing a category as a move to the uncategorized list", async () => {
    const loose = await add("loose", null, 4);
    const product = await add("product", categoryA, 0);

    await move([product], { productCategoryId: null });

    // After every uncategorized product of the store, this file's included.
    const [kept, moved] = await positions([loose, product]);
    expect(kept).toBe(4);
    expect(moved).toBeGreaterThan(4);
  });
});
