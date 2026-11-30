// @vitest-environment node

import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import * as schema from "@/db/schema";
import { productCategories, products } from "@/db/schema";
import { toStoreDateTimeLocal } from "@/app/lib/schedule-time";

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
  ? new Pool({ connectionString: testDatabaseUrl })
  : null;
const integrationDb = pool ? drizzle(pool, { schema }) : null;
const describeDatabase = integrationDb ? describe : describe.skip;

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/db", () => ({
  get db() {
    return integrationDb;
  },
}));
vi.mock("@/app/lib/users/helpers", () => ({
  getCurrentUserProfile: vi.fn().mockResolvedValue({ id: 1, role: "admin" }),
  getCurrentBaseProfile: vi.fn().mockResolvedValue(null),
}));

type Actions = typeof import("@/app/lib/products/actions");
let createProduct: Actions["createProduct"];
let updateProduct: Actions["updateProduct"];

describeDatabase("product category and discount window", () => {
  const db = integrationDb!;
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const productIds: number[] = [];
  let merchCategoryId: number;
  let suppliesCategoryId: number;

  const productInput = (name: string) => ({
    name: `${name} ${suffix}`,
    price: 100,
    stock: 5,
  });

  async function stored(id: number) {
    const [row] = await db.select().from(products).where(eq(products.id, id));
    return row;
  }

  async function create(data: Parameters<Actions["createProduct"]>[0]) {
    const result = await createProduct(data);
    if (result.success && "productId" in result && result.productId) {
      productIds.push(result.productId);
    }
    return result as { success: boolean; message: string; productId?: number };
  }

  beforeAll(async () => {
    ({ createProduct, updateProduct } =
      await import("@/app/lib/products/actions"));
    const rows = await db
      .insert(productCategories)
      .values([
        {
          name: `Merch ${suffix}`,
          slug: `merch-${suffix}`,
          storeCategory: "merch",
        },
        {
          name: `Insumos ${suffix}`,
          slug: `insumos-${suffix}`,
          storeCategory: "supplies",
        },
      ])
      .returning();
    merchCategoryId = rows[0].id;
    suppliesCategoryId = rows[1].id;
  });

  afterAll(async () => {
    if (productIds.length > 0) {
      await db.delete(products).where(inArray(products.id, productIds));
    }
    await db
      .delete(productCategories)
      .where(
        inArray(productCategories.id, [merchCategoryId, suppliesCategoryId]),
      );
    await pool?.end();
  });

  it("stores a category of the product's own section", async () => {
    const result = await create({
      ...productInput("Con categoría"),
      storeCategory: "merch",
      productCategoryId: merchCategoryId,
    });
    expect(result.success).toBe(true);
    expect((await stored(result.productId!)).productCategoryId).toBe(
      merchCategoryId,
    );
  });

  it("rejects a category from the other section on create", async () => {
    const result = await create({
      ...productInput("Cruzado"),
      storeCategory: "merch",
      productCategoryId: suppliesCategoryId,
    });
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/no pertenece a esta sección/);
    const rows = await db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.name, `Cruzado ${suffix}`));
    expect(rows).toHaveLength(0);
  });

  it("rejects a category from the other section on update and keeps the row", async () => {
    const created = await create({
      ...productInput("Edición"),
      storeCategory: "merch",
      productCategoryId: merchCategoryId,
    });
    const id = created.productId!;

    const sameSection = await updateProduct(id, {
      ...productInput("Edición"),
      productCategoryId: suppliesCategoryId,
    });
    expect(sameSection.success).toBe(false);
    expect(sameSection.message).toMatch(/no pertenece a esta sección/);

    // Moving the section while keeping the old category is the same mistake.
    const moved = await updateProduct(id, {
      ...productInput("Edición"),
      storeCategory: "supplies",
      productCategoryId: merchCategoryId,
    });
    expect(moved.success).toBe(false);

    const row = await stored(id);
    expect(row.storeCategory).toBe("merch");
    expect(row.productCategoryId).toBe(merchCategoryId);
  });

  it("clears the category when only the section changes", async () => {
    const created = await create({
      ...productInput("Mudanza"),
      storeCategory: "merch",
      productCategoryId: merchCategoryId,
    });
    const id = created.productId!;
    const result = await updateProduct(id, {
      ...productInput("Mudanza"),
      storeCategory: "supplies",
    });
    expect(result.success).toBe(true);
    const row = await stored(id);
    expect(row.storeCategory).toBe("supplies");
    expect(row.productCategoryId).toBeNull();
  });

  it("reads the window as Bolivia time and reopens a cleared side", async () => {
    const created = await create({
      ...productInput("Vigencia"),
      discount: 20,
      discountStartsAt: "2026-12-01T00:00",
      discountEndsAt: "2026-12-07T00:00",
    });
    expect(created.success).toBe(true);
    const id = created.productId!;
    let row = await stored(id);
    expect(row.discountStartsAt?.toISOString()).toBe(
      "2026-12-01T04:00:00.000Z",
    );
    expect(row.discountEndsAt?.toISOString()).toBe("2026-12-07T04:00:00.000Z");
    // What the edit form shows again is what was typed.
    expect(toStoreDateTimeLocal(row.discountStartsAt!)).toBe(
      "2026-12-01T00:00",
    );
    expect(toStoreDateTimeLocal(row.discountEndsAt!)).toBe("2026-12-07T00:00");

    const cleared = await updateProduct(id, {
      ...productInput("Vigencia"),
      discountStartsAt: null,
    });
    expect(cleared.success).toBe(true);
    row = await stored(id);
    expect(row.discountStartsAt).toBeNull();
    expect(row.discountEndsAt?.toISOString()).toBe("2026-12-07T04:00:00.000Z");
  });

  it("stops creating categories at what one reorder can carry", async () => {
    const { saveProductCategory } =
      await import("@/app/lib/product_categories/actions");
    const { MAX_PRODUCT_CATEGORIES_PER_SECTION } =
      await import("@/app/lib/product_categories/schema");
    const existing = await db
      .select({ id: productCategories.id })
      .from(productCategories)
      .where(eq(productCategories.storeCategory, "supplies"));
    const missing = MAX_PRODUCT_CATEGORIES_PER_SECTION - existing.length;
    const filler =
      missing > 0
        ? await db
            .insert(productCategories)
            .values(
              Array.from({ length: missing }, (_, index) => ({
                name: `Relleno ${index}`,
                slug: `relleno-${suffix}-${index}`,
                storeCategory: "supplies" as const,
              })),
            )
            .returning({ id: productCategories.id })
        : [];
    const input = {
      name: "Una más",
      slug: `una-mas-${suffix.replace(/[^a-z0-9]/g, "")}`,
      storeCategory: "supplies" as const,
      imageUrl: "",
      isVisible: true,
    };
    try {
      const full = await saveProductCategory(input);
      expect(full.success).toBe(false);
      expect(full.message).toMatch(/máximo/);

      // The other section has its own count.
      const other = await saveProductCategory({
        ...input,
        storeCategory: "merch",
      });
      expect(other.success).toBe(true);
      await db
        .delete(productCategories)
        .where(eq(productCategories.id, other.categoryId!));
    } finally {
      if (filler.length > 0) {
        await db.delete(productCategories).where(
          inArray(
            productCategories.id,
            filler.map((row) => row.id),
          ),
        );
      }
    }
  });

  it("rejects a window that ends before it starts", async () => {
    const backwards = await create({
      ...productInput("Al revés"),
      discountStartsAt: "2026-12-07T00:00",
      discountEndsAt: "2026-12-01T00:00",
    });
    expect(backwards.success).toBe(false);
    expect(backwards.message).toMatch(/terminar después/);

    const created = await create({
      ...productInput("Solo fin"),
      discountEndsAt: "2026-12-07T00:00",
    });
    // Only the start is sent; it is checked against the stored end.
    const late = await updateProduct(created.productId!, {
      ...productInput("Solo fin"),
      discountStartsAt: "2026-12-08T00:00",
    });
    expect(late.success).toBe(false);
    expect(late.message).toMatch(/terminar después/);
    expect((await stored(created.productId!)).discountStartsAt).toBeNull();

    const unreadable = await create({
      ...productInput("Ilegible"),
      discountEndsAt: "el domingo",
    });
    expect(unreadable.success).toBe(false);
  });
});
