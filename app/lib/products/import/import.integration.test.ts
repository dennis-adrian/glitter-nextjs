// @vitest-environment node

import { randomBytes } from "node:crypto";

import { eq, inArray, like, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import * as schema from "@/db/schema";
import {
  merchBundleComponents,
  merchBundles,
  productCategories,
  productImages,
  products,
} from "@/db/schema";

const session = vi.hoisted(() => ({
  role: "admin" as "admin" | "user",
}));
const storage = vi.hoisted(() => ({
  fetchPublicImage: vi.fn(),
  uploadFiles: vi.fn(),
  deleteStoredFile: vi.fn(async () => ({ success: true })),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  revalidatePath: vi.fn(),
}));
vi.mock("@/app/lib/users/helpers", () => ({
  getCurrentUserProfile: async () => ({ id: 1, role: session.role }),
}));
// No test reaches UploadThing or the network: the URL copy is exercised with
// a stand-in image and a stand-in stored address.
vi.mock("@/app/lib/links/link-image", () => ({
  fetchPublicImage: storage.fetchPublicImage,
}));
vi.mock("@/app/server/uploadthing", () => ({
  utapi: { uploadFiles: storage.uploadFiles },
}));
vi.mock("@/app/lib/uploadthing/storage", () => ({
  deleteStoredFile: storage.deleteStoredFile,
}));
vi.mock("@/app/lib/links/thumbnail", () => ({
  isStoredImageUrl: (url: string) => url.startsWith("https://utfs.io/f/"),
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
const db = () => integrationDb!;

type Actions = typeof import("./actions");
let actions: Actions;

/** Every slug and category of a run starts with this, so cleanup is exact. */
const tag = `imp${randomBytes(4).toString("hex")}`;
const slug = (name: string) => `${tag}-${name}`;
const hidden = { createHidden: true, updateExisting: false };
const updating = { createHidden: true, updateExisting: true };

type Row = { line: number; values: Record<string, string> };

function row(line: number, values: Record<string, string>): Row {
  return { line, values };
}

async function fetchProduct(name: string) {
  const [product] = await db()
    .select()
    .from(products)
    .where(eq(products.slug, slug(name)));
  return product;
}

async function countTagged() {
  const rows = await db()
    .select({ id: products.id })
    .from(products)
    .where(like(products.slug, `${tag}-%`));
  return rows.length;
}

async function review(rows: Row[], options = hidden, files: string[] = []) {
  const result = await actions.reviewProductImport({
    rows,
    options,
    imageFileNames: files,
  });
  if (!result.success) throw new Error(result.message);
  return result.review;
}

/** Reviews, then confirms exactly what the review showed, as the screen does. */
async function importRows(rows: Row[], options = hidden, files: string[] = []) {
  const { counts } = await review(rows, options, files);
  return actions.importProducts({
    rows,
    options,
    imageFileNames: files,
    expected: { create: counts.new, update: counts.update },
  });
}

describeDatabase("product import", () => {
  let merchCategoryId: number;
  let suppliesCategoryId: number;

  beforeAll(async () => {
    // Forced, not `??=`: `.env.local` has already set POSTGRES_URL, and the
    // import's own modules query `@/db`, not the fixture pool.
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
        "The app's database pool does not target TEST_DATABASE_URL; refusing to run production modules against it.",
      );
    }
    actions = await import("./actions");

    const created = await db()
      .insert(productCategories)
      .values([
        {
          name: `${tag} Papelería`,
          slug: `${tag}-papeleria`,
          storeCategory: "merch",
        },
        {
          name: `${tag} Papelería`,
          slug: `${tag}-papeleria`,
          storeCategory: "supplies",
        },
      ])
      .returning({
        id: productCategories.id,
        storeCategory: productCategories.storeCategory,
      });
    merchCategoryId = created.find((c) => c.storeCategory === "merch")!.id;
    suppliesCategoryId = created.find(
      (c) => c.storeCategory === "supplies",
    )!.id;
  });

  afterEach(async () => {
    session.role = "admin";
    vi.clearAllMocks();
    await db().execute(
      sql`DROP TRIGGER IF EXISTS product_import_test_boom ON products`,
    );
    await db().execute(sql`DROP FUNCTION IF EXISTS product_import_test_boom()`);
    const tagged = await db()
      .select({ id: products.id })
      .from(products)
      .where(like(products.slug, `${tag}-%`));
    if (tagged.length > 0) {
      await db()
        .delete(products)
        .where(
          inArray(
            products.id,
            tagged.map((product) => product.id),
          ),
        );
    }
    await db()
      .delete(productImages)
      .where(like(productImages.imageUrl, `https://utfs.io/f/${tag}-%`));
  });

  afterAll(async () => {
    if (integrationDb) {
      await integrationDb
        .delete(productCategories)
        .where(like(productCategories.slug, `${tag}-%`));
    }
    await pool?.end();
    await (await import("@/db")).pool.end();
  });

  it("refuses anyone who is not an admin", async () => {
    session.role = "user";
    const rows = [row(2, { name: "Pin", slug: slug("pin"), price: "10" })];
    expect(
      await actions.reviewProductImport({ rows, options: hidden }),
    ).toMatchObject({ success: false });
    expect(
      await actions.importProducts({
        rows,
        options: hidden,
        expected: { create: 1, update: 0 },
      }),
    ).toMatchObject({ success: false });
    expect(await countTagged()).toBe(0);
  });

  it("creates the rows without errors and leaves the others out", async () => {
    const rows = [
      row(2, {
        name: "Totebag negra",
        slug: slug("totebag"),
        description: "Bolsa de lona",
        price: "120,50",
        cost: "45",
        stock: "30",
        category: `${tag} papeleria`,
        status: "oferta",
        visible: "sí",
      }),
      row(3, {
        name: "Kraft",
        slug: slug("kraft"),
        price: "38",
        store: "insumos",
        category: `${tag} PAPELERÍA`,
      }),
      row(4, { name: "Sin precio", slug: slug("sin-precio") }),
      row(5, {
        name: "Otra categoría",
        slug: slug("otra"),
        price: "5",
        category: "No existe",
      }),
    ];

    const reviewed = await review(rows);
    expect(reviewed.counts).toEqual({
      new: 2,
      update: 0,
      unchanged: 0,
      error: 2,
    });

    const result = await importRows(rows);
    expect(result).toMatchObject({ success: true, created: 2, updated: 0 });
    expect(await countTagged()).toBe(2);

    const tote = await fetchProduct("totebag");
    expect(tote).toMatchObject({
      name: "Totebag negra",
      description: "Bolsa de lona",
      price: 120.5,
      unitCost: 45,
      stock: 30,
      storeCategory: "merch",
      productCategoryId: merchCategoryId,
      status: "sale",
      // "Crear ocultos" wins over the row's own `visible`.
      isVisible: false,
      isPurchasable: true,
      isRentable: false,
    });
    // The same category name, resolved inside the row's own store section.
    expect(await fetchProduct("kraft")).toMatchObject({
      storeCategory: "supplies",
      productCategoryId: suppliesCategoryId,
      stock: 0,
      status: "available",
    });
  });

  it("derives the slug from the name and honours visible when not creating hidden", async () => {
    const rows = [row(2, { name: `${tag} Pin de gato`, price: "15" })];
    const result = await importRows(rows, {
      createHidden: false,
      updateExisting: false,
    });
    expect(result).toMatchObject({ success: true, created: 1 });
    expect(await fetchProduct("pin-de-gato")).toMatchObject({
      isVisible: true,
    });
  });

  it("treats an existing slug as an error unless updating is on", async () => {
    const rows = [row(2, { name: "Pin", slug: slug("pin"), price: "10" })];
    expect(await importRows(rows)).toMatchObject({ success: true, created: 1 });

    const again = await review(rows);
    expect(again.counts).toMatchObject({ new: 0, error: 1 });
    expect(await importRows(rows)).toMatchObject({ success: false });
    expect(await countTagged()).toBe(1);
  });

  it("updates by slug, changing only what the row fills in", async () => {
    await importRows([
      row(2, {
        name: "Pin",
        slug: slug("pin"),
        description: "Pin esmaltado",
        price: "10",
        cost: "4",
        stock: "5",
        category: `${tag} papelería`,
      }),
    ]);
    const before = await fetchProduct("pin");

    const rows = [
      row(2, {
        name: "Pin dorado",
        slug: slug("pin"),
        price: "12",
        stock: "8",
      }),
      row(3, { name: "Nuevo", slug: slug("nuevo"), price: "1" }),
    ];
    const reviewed = await review(rows, updating);
    expect(reviewed.counts).toEqual({
      new: 1,
      update: 1,
      unchanged: 0,
      error: 0,
    });
    expect(reviewed.rows[0].changes).toEqual([
      "Nombre: «Pin» → «Pin dorado»",
      "Precio: Bs10 → Bs12",
      "Stock: 5 → 8",
    ]);

    expect(await importRows(rows, updating)).toMatchObject({
      success: true,
      created: 1,
      updated: 1,
    });
    const after = await fetchProduct("pin");
    expect(after).toMatchObject({
      id: before.id,
      name: "Pin dorado",
      price: 12,
      stock: 8,
      // Untouched: the row left these cells empty.
      description: "Pin esmaltado",
      unitCost: 4,
      productCategoryId: merchCategoryId,
      isVisible: false,
    });
    expect(after.updatedAt.getTime()).toBeGreaterThanOrEqual(
      before.updatedAt.getTime(),
    );

    // Importing the same file again changes nothing and has nothing to do.
    const third = await review(rows, updating);
    expect(third.counts).toEqual({ new: 0, update: 0, unchanged: 2, error: 0 });
  });

  it("refuses a price that would leave a published combo costing more than its products", async () => {
    await importRows([
      row(2, { name: "Tote", slug: slug("tote"), price: "100", stock: "5" }),
      row(3, { name: "Gorra", slug: slug("gorra"), price: "70", stock: "5" }),
    ]);
    const tote = await fetchProduct("tote");
    const cap = await fetchProduct("gorra");
    await db()
      .update(products)
      .set({ isVisible: true })
      .where(inArray(products.id, [tote.id, cap.id]));
    const [bundle] = await db()
      .insert(merchBundles)
      .values({
        name: `${tag} Pack fan`,
        slug: `${tag}-pack-fan`,
        price: 150,
        isVisible: true,
      })
      .returning({ id: merchBundles.id });
    try {
      await db()
        .insert(merchBundleComponents)
        .values([
          {
            bundleId: bundle.id,
            productId: tote.id,
            quantity: 1,
            sortOrder: 0,
          },
          { bundleId: bundle.id, productId: cap.id, quantity: 1, sortOrder: 1 },
        ]);

      // Bs60 + Bs70 separately would undercut the Bs150 combo.
      const refused = await importRows(
        [
          row(2, { name: "Tote", slug: slug("tote"), price: "60" }),
          row(3, { name: "Gorra negra", slug: slug("gorra") }),
        ],
        updating,
      );
      expect(refused).toMatchObject({
        success: false,
        message: expect.stringContaining(`${tag} Pack fan`),
      });
      // All or none: the row that had nothing to do with the price stays too.
      expect(await fetchProduct("tote")).toMatchObject({ price: 100 });
      expect(await fetchProduct("gorra")).toMatchObject({ name: "Gorra" });

      // A price the combo survives goes through.
      expect(
        await importRows(
          [row(2, { name: "Tote", slug: slug("tote"), price: "90" })],
          updating,
        ),
      ).toMatchObject({ success: true, updated: 1 });
      expect(await fetchProduct("tote")).toMatchObject({ price: 90 });
    } finally {
      await db().delete(merchBundles).where(eq(merchBundles.id, bundle.id));
    }
  });

  it("writes nothing when a write fails midway", async () => {
    await importRows([row(2, { name: "Pin", slug: slug("pin"), price: "10" })]);

    // The new rows are inserted first; this makes the update after them fail.
    await db().execute(sql`
      CREATE FUNCTION product_import_test_boom() RETURNS trigger AS $$
      BEGIN
        IF NEW.slug = ${sql.raw(`'${slug("pin")}'`)} THEN
          RAISE EXCEPTION 'product import test failure';
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql
    `);
    await db().execute(sql`
      CREATE TRIGGER product_import_test_boom BEFORE UPDATE ON products
      FOR EACH ROW EXECUTE FUNCTION product_import_test_boom()
    `);

    const result = await importRows(
      [
        row(2, { name: "Uno", slug: slug("uno"), price: "1" }),
        row(3, { name: "Dos", slug: slug("dos"), price: "2" }),
        row(4, { name: "Pin caro", slug: slug("pin"), price: "99" }),
      ],
      updating,
    );

    expect(result).toMatchObject({ success: false });
    // Neither the two new products nor the price change survived.
    expect(await countTagged()).toBe(1);
    expect(await fetchProduct("pin")).toMatchObject({ name: "Pin", price: 10 });
  });

  it("writes nothing when the catalog changed after the review", async () => {
    const rows = [
      row(2, { name: "Uno", slug: slug("uno"), price: "1" }),
      row(3, { name: "Dos", slug: slug("dos"), price: "2" }),
    ];
    const { counts } = await review(rows, updating);
    expect(counts.new).toBe(2);

    // Someone creates one of them between the review and the confirmation.
    await db()
      .insert(products)
      .values({ name: "Uno", slug: slug("uno"), price: 7 });

    const result = await actions.importProducts({
      rows,
      options: updating,
      expected: { create: counts.new, update: counts.update },
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.review?.counts).toMatchObject({ new: 1, update: 1 });
    }
    expect(await fetchProduct("dos")).toBeUndefined();
    expect(await fetchProduct("uno")).toMatchObject({ price: 7 });
  });

  it("answers a stale review when a category is deleted while the import waits", async () => {
    const [doomed] = await db()
      .insert(productCategories)
      .values({
        name: `${tag} Efímera`,
        slug: `${tag}-efimera`,
        storeCategory: "merch",
      })
      .returning({ id: productCategories.id });
    const rows = [
      row(2, {
        name: "Con categoría",
        price: "10",
        category: `${tag} efimera`,
      }),
    ];
    const { counts } = await review(rows);
    expect(counts.new).toBe(1);

    // A deletion that has taken the category but not committed yet.
    const deleter = await pool!.connect();
    try {
      await deleter.query("BEGIN");
      await deleter.query("DELETE FROM product_categories WHERE id = $1", [
        doomed.id,
      ]);

      const importing = actions.importProducts({
        rows,
        options: hidden,
        imageFileNames: [],
        expected: { create: counts.new, update: counts.update },
      });
      // The import is now waiting on the category, before any product.
      const settled = await Promise.race([
        importing.then(() => "done"),
        new Promise((resolve) => setTimeout(() => resolve("waiting"), 400)),
      ]);
      expect(settled).toBe("waiting");

      await deleter.query("COMMIT");
      const result = await importing;
      expect(result.success).toBe(false);
      expect(result).toHaveProperty("review");
      expect(await countTagged()).toBe(0);
    } finally {
      await deleter.query("ROLLBACK").catch(() => {});
      deleter.release();
    }
  });

  it("refuses more than 500 rows", async () => {
    const rows = Array.from({ length: 501 }, (_, index) =>
      row(index + 2, {
        name: `N${index}`,
        slug: slug(`n${index}`),
        price: "1",
      }),
    );
    const result = await actions.reviewProductImport({ rows, options: hidden });
    expect(result).toMatchObject({ success: false });
    expect(result.success ? "" : result.message).toContain("500");
  });

  it("attaches uploaded files by name, the first as main, and never another product's image", async () => {
    const imported = await importRows(
      [
        row(2, { name: "Tote", slug: slug("tote"), price: "1" }),
        row(3, { name: "Pin", slug: slug("pin"), price: "1" }),
      ],
      hidden,
      [`${slug("tote")}-2.jpg`, `${slug("tote")}.jpg`, "suelta.jpg"],
    );
    if (!imported.success) throw new Error(imported.message);
    expect(imported.images.unmatched).toEqual(["suelta.jpg"]);
    const tote = await fetchProduct("tote");
    const pin = await fetchProduct("pin");

    const uploaded = await db()
      .insert(productImages)
      .values([
        { imageUrl: `https://utfs.io/f/${tag}-second` },
        { imageUrl: `https://utfs.io/f/${tag}-first` },
        { imageUrl: `https://utfs.io/f/${tag}-loose` },
        // Already another product's: must not be taken over.
        {
          imageUrl: `https://utfs.io/f/${tag}-owned`,
          productId: pin.id,
          uploadStatus: "active",
          isMain: true,
        },
      ])
      .returning({ id: productImages.id });

    const result = await actions.attachImportedProductImages({
      slugs: imported.products.map((product) => product.slug),
      images: [
        { imageId: uploaded[0].id, fileName: `${slug("tote")}-2.jpg` },
        { imageId: uploaded[1].id, fileName: `${slug("tote")}.jpg` },
        { imageId: uploaded[2].id, fileName: "suelta.jpg" },
        { imageId: uploaded[3].id, fileName: `${slug("tote")}-3.jpg` },
      ],
    });
    expect(result).toMatchObject({ success: true, attached: 2 });
    expect(result.failed.sort()).toEqual(
      ["suelta.jpg", `${slug("tote")}-3.jpg`].sort(),
    );

    const images = await db()
      .select()
      .from(productImages)
      .where(eq(productImages.productId, tote.id));
    expect(
      images
        .map((image) => [image.imageUrl, image.isMain, image.uploadStatus])
        .sort(),
    ).toEqual(
      [
        [`https://utfs.io/f/${tag}-first`, true, "active"],
        [`https://utfs.io/f/${tag}-second`, false, "active"],
      ].sort(),
    );
    const [owned] = await db()
      .select()
      .from(productImages)
      .where(eq(productImages.id, uploaded[3].id));
    expect(owned.productId).toBe(pin.id);
  });

  it("gives a product left without a cover its first photo, not the imported one", async () => {
    const imported = await importRows(
      [row(2, { name: "Gorra", slug: slug("gorra"), price: "1" })],
      hidden,
      [`${slug("gorra")}.jpg`],
    );
    if (!imported.success) throw new Error(imported.message);
    const gorra = await fetchProduct("gorra");

    // What deleting the cover used to leave behind: photos, none of them main.
    const [existing, uploaded] = await db()
      .insert(productImages)
      .values([
        {
          imageUrl: `https://utfs.io/f/${tag}-existing`,
          productId: gorra.id,
          uploadStatus: "active",
          sortOrder: 0,
        },
        { imageUrl: `https://utfs.io/f/${tag}-new` },
      ])
      .returning({ id: productImages.id });

    const result = await actions.attachImportedProductImages({
      slugs: imported.products.map((product) => product.slug),
      images: [{ imageId: uploaded.id, fileName: `${slug("gorra")}.jpg` }],
    });
    expect(result).toMatchObject({ success: true, attached: 1 });

    const images = await db()
      .select()
      .from(productImages)
      .where(eq(productImages.productId, gorra.id));
    expect(
      images
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((image) => [image.id, image.isMain, image.sortOrder]),
    ).toEqual([
      [existing.id, true, 0],
      [uploaded.id, false, 1],
    ]);
  });

  it("copies imagen_url after the import, and a failed copy keeps the product", async () => {
    const imported = await importRows([
      row(2, {
        name: "Con foto",
        slug: slug("con-foto"),
        price: "1",
        imageUrl: "https://fotos.example/a.jpg",
      }),
      row(3, {
        name: "Foto rota",
        slug: slug("foto-rota"),
        price: "1",
        imageUrl: "https://fotos.example/rota.jpg",
      }),
    ]);
    if (!imported.success) throw new Error(imported.message);
    const pending = imported.products.filter((product) => product.imageUrl);
    expect(pending).toHaveLength(2);

    storage.fetchPublicImage.mockImplementation(async (url: string) => {
      if (url.includes("rota")) throw new Error("not an image");
      return {
        body: Buffer.from([1, 2, 3]),
        type: "image/jpeg",
        extension: "jpg",
      };
    });
    storage.uploadFiles.mockResolvedValue({
      data: { ufsUrl: `https://utfs.io/f/${tag}-copied` },
      error: null,
    });

    const result = await actions.copyImportedProductImageUrls({
      items: pending.map((product) => ({
        productId: product.productId,
        url: product.imageUrl!,
      })),
    });
    expect(result.results.map((r) => r.ok)).toEqual([true, false]);
    expect(storage.uploadFiles).toHaveBeenCalledTimes(1);

    const withPhoto = await fetchProduct("con-foto");
    const images = await db()
      .select()
      .from(productImages)
      .where(eq(productImages.productId, withPhoto.id));
    expect(images).toMatchObject([
      {
        imageUrl: `https://utfs.io/f/${tag}-copied`,
        isMain: true,
        uploadStatus: "active",
      },
    ]);
    // The row whose copy failed is still an imported product, with no image.
    const broken = await fetchProduct("foto-rota");
    expect(broken).toBeDefined();
    expect(
      await db()
        .select()
        .from(productImages)
        .where(eq(productImages.productId, broken.id)),
    ).toHaveLength(0);
  });
});
