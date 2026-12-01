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

import {
  resetMovedProductPositions,
  snapshotPlacements,
} from "./category-position";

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

describe.skipIf(!connectionString)("resetMovedProductPositions", () => {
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

  /** Moves products the way every caller does: snapshot, write, reset. */
  async function move(
    ids: number[],
    change: Partial<typeof products.$inferInsert>,
  ) {
    await state.db.transaction(async (tx) => {
      const before = await snapshotPlacements(tx, ids);
      await tx.update(products).set(change).where(inArray(products.id, ids));
      await resetMovedProductPositions(tx, before);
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

  it("gives products that changed category position 0, like a new product", async () => {
    const a1 = await add("a1", categoryA, 3);
    const a2 = await add("a2", categoryA, 5);
    const b = [
      await add("b1", categoryB, 0),
      await add("b2", categoryB, 1),
      await add("b3", categoryB, 2),
    ];

    await move([a1, a2], { productCategoryId: categoryB });

    // The order saved for B is untouched.
    expect(await positions(b)).toEqual([0, 1, 2]);
    expect(await positions([a1, a2])).toEqual([0, 0]);
  });

  it("leaves a product alone when its category was set to the one it has", async () => {
    const stays = await add("stays", categoryB, 4);
    const arrives = await add("arrives", categoryA, 6);

    await move([stays, arrives], { productCategoryId: categoryB });

    expect(await positions([stays, arrives])).toEqual([4, 0]);
  });

  it("treats losing a category as a move to the uncategorized list", async () => {
    const loose = await add("loose", null, 4);
    const product = await add("product", categoryA, 7);

    await move([product], { productCategoryId: null });

    expect(await positions([loose, product])).toEqual([4, 0]);
  });

  it("does nothing for a write that changed no category", async () => {
    const product = await add("product", categoryA, 7);

    await move([product], { price: 25 });

    expect(await positions([product])).toEqual([7]);
  });
});
