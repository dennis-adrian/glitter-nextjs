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
import { eq, like } from "drizzle-orm";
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

import { bulkUpdateProductCampaign } from "@/app/lib/products/bulk-actions";
import { deleteCampaign, removeCampaignProduct, saveCampaign } from "./actions";
import {
  fetchActiveCampaignsAt,
  fetchCampaignById,
  fetchCampaigns,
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
const PREFIX = `camp-${process.pid}-`;
const {
  productCategories,
  products,
  storeCampaignBanners,
  storeCampaignProducts,
  storeCampaigns,
} = schema;

describe.skipIf(!connectionString)("store campaigns", () => {
  // No pool without the opt-in: a bare `new Pool()` would fall back to the
  // PG* environment.
  const pool = connectionString ? new Pool({ connectionString }) : null;

  async function cleanup() {
    await state.db
      .delete(storeCampaigns)
      .where(like(storeCampaigns.slug, `${PREFIX}%`));
    await state.db.delete(products).where(like(products.slug, `${PREFIX}%`));
    await state.db
      .delete(productCategories)
      .where(like(productCategories.slug, `${PREFIX}%`));
  }

  async function createProduct(
    name: string,
    storeCategory: "merch" | "supplies" = "merch",
  ) {
    // Merch fixtures are filed under a category of this suite's own. The
    // ordering suite runs alongside and asserts on the whole uncategorized
    // merch list, which a stray product here would join.
    const productCategoryId =
      storeCategory === "merch" ? await fixtureCategoryId() : null;
    const [product] = await state.db
      .insert(products)
      .values({
        name,
        slug: `${PREFIX}${name}`,
        price: 10,
        storeCategory,
        productCategoryId,
      })
      .returning({ id: products.id });
    return product.id;
  }

  async function fixtureCategoryId() {
    const slug = `${PREFIX}fixtures`;
    const [existing] = await state.db
      .select({ id: productCategories.id })
      .from(productCategories)
      .where(eq(productCategories.slug, slug));
    if (existing) return existing.id;
    const [created] = await state.db
      .insert(productCategories)
      .values({ name: "Campaign fixtures", slug, storeCategory: "merch" })
      .returning({ id: productCategories.id });
    return created.id;
  }

  async function createCategory(name: string) {
    const [category] = await state.db
      .insert(productCategories)
      .values({ name, slug: `${PREFIX}${name}`, storeCategory: "merch" })
      .returning({ id: productCategories.id });
    return category.id;
  }

  function input(name: string, overrides: object = {}) {
    return {
      name,
      slug: `${PREFIX}${name}`,
      startsAt: "2026-12-01T00:00",
      endsAt: "2026-12-08T00:00",
      isEnabled: true,
      announcementText: "Hasta 30%",
      banners: [],
      ...overrides,
    };
  }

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
    state.role = "user";
    expect((await saveCampaign(input("a"))).success).toBe(false);
    expect((await deleteCampaign(1)).success).toBe(false);
    expect((await removeCampaignProduct(1, 1)).success).toBe(false);
  });

  it("saves the window as La Paz time and replaces the banners", async () => {
    const categoryId = await createCategory("totes");
    const created = await saveCampaign(
      input("cyber", {
        banners: [
          { productCategoryId: null, title: "Una semana de ofertas" },
          { productCategoryId: categoryId, title: "20% en totebags" },
        ],
      }),
    );
    expect(created.success).toBe(true);
    const id = created.campaignId!;

    const saved = await fetchCampaignById(id);
    // Midnight in La Paz is 04:00 UTC.
    expect(saved?.startsAt.toISOString()).toBe("2026-12-01T04:00:00.000Z");
    expect(saved?.endsAt.toISOString()).toBe("2026-12-08T04:00:00.000Z");
    expect(saved?.banners.map((banner) => banner.productCategoryId)).toEqual([
      null,
      categoryId,
    ]);

    const updated = await saveCampaign(
      input("cyber", {
        id,
        announcementText: "",
        banners: [{ productCategoryId: null, title: "Otra" }],
      }),
    );
    expect(updated.success).toBe(true);
    const after = await fetchCampaignById(id);
    expect(after?.announcementText).toBeNull();
    expect(after?.banners.map((banner) => banner.title)).toEqual(["Otra"]);
  });

  it("stores a banner's colours, and a phone image only with a main one", async () => {
    const image = "https://utfs.io/f/campaign-test-banner.png";
    const created = await saveCampaign(
      input("colors", {
        banners: [
          {
            productCategoryId: null,
            title: "Con colores",
            mobileImageUrl: image,
            backgroundColor: "#FF3B5C",
            textColor: "#ffffff",
          },
        ],
      }),
    );
    expect(created.success).toBe(true);
    const [banner] = (await fetchCampaignById(created.campaignId!))!.banners;
    expect(banner).toMatchObject({
      backgroundColor: "#ff3b5c",
      textColor: "#ffffff",
      // No main image: the phone image has nothing to stand in for.
      imageUrl: null,
      mobileImageUrl: null,
    });
  });

  it("refuses a URL another campaign has", async () => {
    await saveCampaign(input("dup"));
    const second = await saveCampaign(input("dup"));
    expect(second).toMatchObject({
      success: false,
      message: "Ya hay una campaña con esa URL.",
    });
  });

  it("refuses a banner for a category that is gone", async () => {
    const result = await saveCampaign(
      input("ghost", {
        banners: [{ productCategoryId: 2147483000, title: "Nada" }],
      }),
    );
    expect(result.success).toBe(false);
    expect(
      await state.db
        .select()
        .from(storeCampaigns)
        .where(eq(storeCampaigns.slug, `${PREFIX}ghost`)),
    ).toHaveLength(0);
  });

  it("lists only what runs at the given time", async () => {
    const running = (await saveCampaign(input("running"))).campaignId!;
    await saveCampaign(input("draft", { isEnabled: false }));
    const own = (campaigns: { slug: string }[]) =>
      campaigns
        .filter((campaign) => campaign.slug.startsWith(PREFIX))
        .map((campaign) => campaign.slug);

    const during = await fetchActiveCampaignsAt(
      new Date("2026-12-03T12:00:00Z"),
    );
    expect(own(during)).toEqual([`${PREFIX}running`]);
    expect(during.find((campaign) => campaign.id === running)).toBeDefined();
    // The end is exclusive, the start inclusive.
    expect(
      own(await fetchActiveCampaignsAt(new Date("2026-12-08T04:00:00Z"))),
    ).toEqual([]);
    expect(
      own(await fetchActiveCampaignsAt(new Date("2026-12-01T04:00:00Z"))),
    ).toEqual([`${PREFIX}running`]);
    expect(
      own(await fetchActiveCampaignsAt(new Date("2026-12-01T03:59:59Z"))),
    ).toEqual([]);
  });

  it("adds and removes products in bulk without touching them", async () => {
    const id = (await saveCampaign(input("bulk"))).campaignId!;
    const first = await createProduct("one");
    const second = await createProduct("two");

    const added = await bulkUpdateProductCampaign({
      ids: [first, second],
      campaignId: id,
      mode: "add",
    });
    expect(added).toMatchObject({ success: true, changed: 2 });
    // Adding again changes nothing.
    expect(
      await bulkUpdateProductCampaign({
        ids: [first],
        campaignId: id,
        mode: "add",
      }),
    ).toMatchObject({ success: true, changed: 0 });
    expect((await fetchCampaignById(id))?.productIds.sort()).toEqual(
      [first, second].sort(),
    );
    const listed = (await fetchCampaigns()).find((item) => item.id === id);
    expect(listed?.productCount).toBe(2);

    expect(
      await bulkUpdateProductCampaign({
        ids: [first],
        campaignId: id,
        mode: "remove",
      }),
    ).toMatchObject({ success: true, changed: 1 });
    expect((await removeCampaignProduct(id, second)).success).toBe(true);
    expect((await fetchCampaignById(id))?.productIds).toEqual([]);
    // The products themselves are untouched.
    const [product] = await state.db
      .select({ price: products.price })
      .from(products)
      .where(eq(products.id, first));
    expect(product.price).toBe(10);
  });

  it("keeps Insumos products out", async () => {
    const id = (await saveCampaign(input("merch-only"))).campaignId!;
    const supply = await createProduct("supply", "supplies");
    const result = await bulkUpdateProductCampaign({
      ids: [supply],
      campaignId: id,
      mode: "add",
    });
    expect(result.success).toBe(false);
    expect((await fetchCampaignById(id))?.productIds).toEqual([]);
  });

  it("deletes its banners and memberships, never its products", async () => {
    const categoryId = await createCategory("gone");
    const id = (
      await saveCampaign(
        input("delete", {
          banners: [{ productCategoryId: categoryId, title: "Banner" }],
        }),
      )
    ).campaignId!;
    const productId = await createProduct("kept");
    await bulkUpdateProductCampaign({
      ids: [productId],
      campaignId: id,
      mode: "add",
    });

    expect((await deleteCampaign(id)).success).toBe(true);
    expect(await fetchCampaignById(id)).toBeNull();
    expect(
      await state.db
        .select()
        .from(storeCampaignBanners)
        .where(eq(storeCampaignBanners.campaignId, id)),
    ).toHaveLength(0);
    expect(
      await state.db
        .select()
        .from(storeCampaignProducts)
        .where(eq(storeCampaignProducts.campaignId, id)),
    ).toHaveLength(0);
    expect(
      await state.db.select().from(products).where(eq(products.id, productId)),
    ).toHaveLength(1);
    expect((await deleteCampaign(id)).success).toBe(false);
  });

  it("drops a category's banner when the category is deleted", async () => {
    const categoryId = await createCategory("temp");
    const id = (
      await saveCampaign(
        input("cascade", {
          banners: [
            { productCategoryId: null, title: "Principal" },
            { productCategoryId: categoryId, title: "Categoría" },
          ],
        }),
      )
    ).campaignId!;
    await state.db
      .delete(productCategories)
      .where(eq(productCategories.id, categoryId));
    expect(
      (await fetchCampaignById(id))?.banners.map((banner) => banner.title),
    ).toEqual(["Principal"]);
  });
});
