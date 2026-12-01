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
import { eq, inArray, like } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import * as schema from "@/db/schema";

const state = vi.hoisted(() => ({
  db: undefined as unknown as NodePgDatabase<typeof schema>,
  role: "admin",
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/db", () => ({
  get db() {
    return state.db;
  },
}));
vi.mock("@/app/lib/users/helpers", () => ({
  getCurrentUserProfile: async () => ({ role: state.role }),
}));

import {
  deleteProductCategory,
  reorderProductCategories,
  saveProductCategory,
} from "./actions";
import {
  fetchProductCategories,
  fetchPublicProductCategories,
  fetchPublicProductCategoryBySlug,
} from "./queries";

// Only ever the disposable database `test:integration` names. `@/db` is
// mocked above, before anything imports it, so no code under test can reach
// the database `.env.local` points at.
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

// Rows this file creates carry the prefix, so it only ever removes its own.
const PREFIX = `pcat-${process.pid}-`;
const { productCategories, products } = schema;

describe.skipIf(!connectionString)("product categories", () => {
  // No pool without the opt-in: a bare `new Pool()` would fall back to the
  // PG* environment.
  const pool = connectionString ? new Pool({ connectionString }) : null;

  async function cleanup() {
    await state.db.delete(products).where(like(products.slug, `${PREFIX}%`));
    await state.db
      .delete(productCategories)
      .where(like(productCategories.slug, `${PREFIX.replace(/\d/g, "x")}%`));
  }
  // Letters only, so every generated slug passes the input schema.
  const slug = (name: string) => `${PREFIX.replace(/\d/g, "x")}${name}`;

  async function create(
    name: string,
    storeCategory: "merch" | "supplies" = "merch",
    isVisible = true,
  ) {
    const result = await saveProductCategory({
      name,
      slug: slug(name),
      storeCategory,
      imageUrl: "",
      isVisible,
    });
    expect(result.success, result.message).toBe(true);
    return result.categoryId!;
  }

  async function addProduct(
    name: string,
    productCategoryId: number,
    isVisible = true,
  ) {
    const [product] = await state.db
      .insert(products)
      .values({
        name,
        slug: `${PREFIX}${name}`,
        price: 10,
        productCategoryId,
        isVisible,
      })
      .returning({ id: products.id });
    return product.id;
  }

  const mine = async () =>
    (await fetchProductCategories("merch")).filter((category) =>
      category.slug.startsWith(slug("")),
    );

  beforeAll(() => {
    state.db = drizzle(pool!, { schema });
  });
  beforeEach(async () => {
    state.role = "admin";
    await cleanup();
  });
  afterAll(async () => {
    await cleanup();
    await pool?.end();
  });

  it("refuses anyone who is not an admin", async () => {
    state.role = "festival_admin";
    const result = await saveProductCategory({
      name: "Totebags",
      slug: slug("totebags"),
      storeCategory: "merch",
      imageUrl: "",
      isVisible: true,
    });
    expect(result.success).toBe(false);
    expect(await mine()).toHaveLength(0);
  });

  it("appends new categories and keeps a slug unique within its store only", async () => {
    await create("totebags");
    await create("stickers");
    expect((await mine()).map((category) => category.name)).toEqual([
      "totebags",
      "stickers",
    ]);

    // The same URL is fine in the other store section.
    await create("totebags", "supplies");

    const duplicate = await saveProductCategory({
      name: "Otra",
      slug: slug("totebags"),
      storeCategory: "merch",
      imageUrl: "",
      isVisible: true,
    });
    expect(duplicate).toMatchObject({
      success: false,
      message: "Ya hay una categoría con esa URL en esta tienda.",
    });
  });

  it("refuses to move a category to the other store, and keeps its products", async () => {
    const id = await create("totebags");
    const productId = await addProduct("bolso", id);

    const moved = await saveProductCategory({
      id,
      name: "Renombrada",
      slug: slug("totebags"),
      storeCategory: "supplies",
      imageUrl: "",
      isVisible: true,
    });
    expect(moved.success).toBe(false);

    const [category] = await state.db
      .select()
      .from(productCategories)
      .where(eq(productCategories.id, id));
    // Nothing of the rejected edit is saved, the new name included.
    expect(category).toMatchObject({
      storeCategory: "merch",
      name: "totebags",
    });
    const [product] = await state.db
      .select({ productCategoryId: products.productCategoryId })
      .from(products)
      .where(eq(products.id, productId));
    expect(product.productCategoryId).toBe(id);
  });

  it("saves a new order and rejects one built from a stale list", async () => {
    const a = await create("a");
    const b = await create("b");
    const c = await create("c");
    const otherIds = async () =>
      (await fetchProductCategories("merch"))
        .map((category) => category.id)
        .filter((id) => ![a, b, c].includes(id));

    // A reorder carries the whole section, and the suites running alongside
    // create and delete Tiendita categories of their own. One that lands
    // between reading the list and saving it makes the save stale, so it is
    // read again.
    let others = await otherIds();
    let reordered = { success: false, message: "" };
    for (let attempt = 0; attempt < 5 && !reordered.success; attempt += 1) {
      others = await otherIds();
      reordered = await reorderProductCategories({
        storeCategory: "merch",
        orderedIds: [...others, c, a, b],
      });
    }
    expect(reordered.success, reordered.message).toBe(true);
    expect((await mine()).map((category) => category.name)).toEqual([
      "c",
      "a",
      "b",
    ]);

    const stale = await reorderProductCategories({
      storeCategory: "merch",
      orderedIds: [...others, a, b],
    });
    expect(stale.success).toBe(false);
    expect((await mine()).map((category) => category.name)).toEqual([
      "c",
      "a",
      "b",
    ]);
  });

  it("offers the storefront only visible categories that hold a visible product", async () => {
    const withVisible = await create("con-visible");
    const onlyHidden = await create("solo-ocultos");
    await create("vacia");
    const hidden = await create("oculta", "merch", false);
    await addProduct("uno", withVisible);
    await addProduct("dos", withVisible, false);
    await addProduct("tres", onlyHidden, false);
    await addProduct("cuatro", hidden);

    const offered = (await fetchPublicProductCategories("merch")).filter(
      (category) => category.slug.startsWith(slug("")),
    );
    expect(offered.map((category) => category.name)).toEqual(["con-visible"]);
    // Only the visible product counts on the storefront.
    expect(offered[0].productCount).toBe(1);
    expect((await mine()).find((c) => c.id === withVisible)!.productCount).toBe(
      2,
    );

    expect(
      await fetchPublicProductCategoryBySlug("merch", slug("oculta")),
    ).toBeNull();
    expect(
      await fetchPublicProductCategoryBySlug("supplies", slug("con-visible")),
    ).toBeNull();
  });

  it("starts a deleted category's products over at position 0, leaving the uncategorized ones alone", async () => {
    // In Insumos: the ordering suite reorders every uncategorized Tiendita
    // product and must not find these among them.
    const category = await create("temporal", "supplies");
    const position = async (
      name: string,
      sortOrder: number,
      id: number | null,
    ) => {
      const [product] = await state.db
        .insert(products)
        .values({
          name,
          slug: `${PREFIX}${name}`,
          price: 10,
          productCategoryId: id,
          sortOrder,
          storeCategory: "supplies",
        })
        .returning({ id: products.id });
      return product.id;
    };
    // Positions inside the category, which mean nothing outside it.
    const second = await position("segundo", 5, category);
    const first = await position("primero", 3, category);
    const looseA = await position("suelto-a", 2, null);
    const looseB = await position("suelto-b", 4, null);

    const result = await deleteProductCategory(category);
    expect(result.success, result.message).toBe(true);

    const rows = await state.db
      .select({ id: products.id, sortOrder: products.sortOrder })
      .from(products)
      .where(inArray(products.id, [first, second, looseA, looseB]));
    const at = (id: number) => rows.find((row) => row.id === id)!.sortOrder;
    // The order already saved for uncategorized products is untouched.
    expect([at(looseA), at(looseB)]).toEqual([2, 4]);
    // The moved ones start over, like a newly created product.
    expect([at(first), at(second)]).toEqual([0, 0]);
  });

  it("leaves a deleted category's products in the store, uncategorized", async () => {
    const category = await create("temporal");
    const productId = await addProduct("huerfano", category);

    const result = await deleteProductCategory(category);
    expect(result.success, result.message).toBe(true);

    const [product] = await state.db
      .select({ productCategoryId: products.productCategoryId })
      .from(products)
      .where(eq(products.id, productId));
    expect(product.productCategoryId).toBeNull();
    expect(
      await state.db
        .select()
        .from(productCategories)
        .where(inArray(productCategories.id, [category])),
    ).toHaveLength(0);
  });
});
