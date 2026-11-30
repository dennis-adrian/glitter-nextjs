// @vitest-environment node

import { eq, inArray } from "drizzle-orm";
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
import { orderEvents, orderItems, orders, products, users } from "@/db/schema";

vi.mock("server-only", () => ({}));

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

let createGuestOrderInTx: (typeof import("@/app/lib/orders/create-order"))["createGuestOrderInTx"];
let createOrderInTx: (typeof import("@/app/lib/orders/create-order"))["createOrderInTx"];

type OrderTx = Parameters<
  Parameters<NonNullable<typeof integrationDb>["transaction"]>[0]
>[0];

type Fixture = {
  userId: number;
  merchProductId: number;
  supplyProductId: number;
  orderIds: number[];
};

const fixtures: Fixture[] = [];

async function createFixture(): Promise<Fixture> {
  const db = integrationDb!;
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const [user] = await db
    .insert(users)
    .values({
      clerkId: `integration-order-actions-${suffix}`,
      email: `integration-order-actions-${suffix}@example.test`,
      displayName: "Integration Buyer",
      status: "verified",
    })
    .returning();
  const [merchProduct] = await db
    .insert(products)
    .values({
      name: `Merch ${suffix}`,
      slug: `integration-actions-merch-${suffix}`,
      price: 20,
      unitCost: 7,
      stock: 10,
      isPurchasable: true,
      storeCategory: "merch",
    })
    .returning();
  const [supplyProduct] = await db
    .insert(products)
    .values({
      name: `Supply ${suffix}`,
      slug: `integration-actions-supply-${suffix}`,
      price: 15,
      unitCost: 5,
      stock: 10,
      isPurchasable: true,
      storeCategory: "supplies",
    })
    .returning();

  const fixture: Fixture = {
    userId: user.id,
    merchProductId: merchProduct.id,
    supplyProductId: supplyProduct.id,
    orderIds: [],
  };
  fixtures.push(fixture);
  return fixture;
}

async function cleanupFixture(fixture: Fixture) {
  const db = integrationDb!;
  if (fixture.orderIds.length > 0) {
    await db
      .delete(orderEvents)
      .where(inArray(orderEvents.orderId, fixture.orderIds));
    await db
      .delete(orderItems)
      .where(inArray(orderItems.orderId, fixture.orderIds));
    await db.delete(orders).where(inArray(orders.id, fixture.orderIds));
  }
  await db
    .delete(products)
    .where(
      inArray(products.id, [fixture.merchProductId, fixture.supplyProductId]),
    );
  await db.delete(users).where(eq(users.id, fixture.userId));
}

describeDatabase("order creation category snapshots", () => {
  beforeAll(async () => {
    // Load application modules only after a dedicated, safely named test DB is
    // present. These values satisfy unrelated app-env validation in isolation.
    process.env.POSTGRES_URL ??= testDatabaseUrl;
    process.env.CLERK_SECRET_KEY ??= "integration-test";
    process.env.RESEND_API_KEY ??= "integration-test";
    process.env.UPLOADTHING_TOKEN ??= "integration-test";

    ({ createGuestOrderInTx, createOrderInTx } =
      await import("@/app/lib/orders/create-order"));

    const result = await pool!.query<{ orders: string | null }>(
      "select to_regclass('public.orders')::text as orders",
    );
    if (!result.rows[0]?.orders) {
      throw new Error(
        "TEST_DATABASE_URL is safe but unmigrated; apply Drizzle migrations first.",
      );
    }
  }, 60_000);

  afterEach(async () => {
    while (fixtures.length > 0) await cleanupFixture(fixtures.pop()!);
  });

  afterAll(async () => {
    await pool?.end();
  });

  it("snapshots the purchased category on a registered order", async () => {
    const fixture = await createFixture();
    const result = await integrationDb!.transaction((tx) =>
      createOrderInTx(
        tx as OrderTx,
        [
          {
            productId: fixture.merchProductId,
            productVariantId: null,
            quantity: 1,
          },
          {
            productId: fixture.supplyProductId,
            productVariantId: null,
            quantity: 2,
          },
        ],
        fixture.userId,
        "integration@example.test",
        "Integration Buyer",
      ),
    );
    fixture.orderIds.push(result.orderId);

    const lines = await integrationDb!
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, result.orderId));

    expect(
      Object.fromEntries(
        lines.map((line) => [line.productId, line.storeCategoryAtPurchase]),
      ),
    ).toEqual({
      [fixture.merchProductId]: "merch",
      [fixture.supplyProductId]: "supplies",
    });
  });

  it("charges the price of the moment the order is created, not of when the page loaded", async () => {
    const fixture = await createFixture();
    const order = async () => {
      const result = await integrationDb!.transaction((tx) =>
        createOrderInTx(
          tx as OrderTx,
          [
            {
              productId: fixture.merchProductId,
              productVariantId: null,
              quantity: 1,
            },
          ],
          fixture.userId,
          "integration@example.test",
          "Integration Buyer",
        ),
      );
      fixture.orderIds.push(result.orderId);
      const [line] = await integrationDb!
        .select()
        .from(orderItems)
        .where(eq(orderItems.orderId, result.orderId));
      return line.priceAtPurchase;
    };
    const minute = 60_000;
    const setWindow = (startsAt: Date | null, endsAt: Date | null) =>
      integrationDb!
        .update(products)
        .set({
          discount: 20,
          discountUnit: "percentage",
          discountStartsAt: startsAt,
          discountEndsAt: endsAt,
        })
        .where(eq(products.id, fixture.merchProductId));

    // Still inside the window: 20% off the fixture's 20.
    await setWindow(null, new Date(Date.now() + minute));
    expect(await order()).toBe(16);

    // The window closed a minute ago; a cart loaded before that pays in full.
    await setWindow(null, new Date(Date.now() - minute));
    expect(await order()).toBe(20);

    // And one that has not opened yet does not apply either.
    await setWindow(new Date(Date.now() + minute), null);
    expect(await order()).toBe(20);
  });

  it("keeps snapshots after the product is reclassified", async () => {
    const fixture = await createFixture();
    const result = await integrationDb!.transaction((tx) =>
      createOrderInTx(
        tx as OrderTx,
        [
          {
            productId: fixture.supplyProductId,
            productVariantId: null,
            quantity: 1,
          },
        ],
        fixture.userId,
        "integration@example.test",
        "Integration Buyer",
      ),
    );
    fixture.orderIds.push(result.orderId);

    await integrationDb!
      .update(products)
      .set({ storeCategory: "merch" })
      .where(eq(products.id, fixture.supplyProductId));

    const [line] = await integrationDb!
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, result.orderId));

    expect(line.storeCategoryAtPurchase).toBe("supplies");
  });

  it("rejects guest supplies after locked-product resolution without writing", async () => {
    const fixture = await createFixture();
    const guestEmail = `invitada-${Date.now()}-${Math.random().toString(36).slice(2)}@example.test`;
    const ordersBefore = await integrationDb!
      .select({ id: orders.id })
      .from(orders)
      .where(eq(orders.guestEmail, guestEmail));

    await expect(
      integrationDb!.transaction((tx) =>
        createGuestOrderInTx(
          tx as OrderTx,
          [
            {
              productId: fixture.supplyProductId,
              productVariantId: null,
              quantity: 1,
            },
          ],
          "Invitada",
          guestEmail,
          "+59171234567",
        ),
      ),
    ).rejects.toMatchObject({ cause: "supplies_unverified" });

    const ordersAfter = await integrationDb!
      .select({ id: orders.id })
      .from(orders)
      .where(eq(orders.guestEmail, guestEmail));
    const [product] = await integrationDb!
      .select()
      .from(products)
      .where(eq(products.id, fixture.supplyProductId));

    expect(ordersAfter).toHaveLength(ordersBefore.length);
    expect(product.stock).toBe(10);
  });

  it("creates a guest merchandise order snapshotting merch", async () => {
    const fixture = await createFixture();
    const result = await integrationDb!.transaction((tx) =>
      createGuestOrderInTx(
        tx as OrderTx,
        [
          {
            productId: fixture.merchProductId,
            productVariantId: null,
            quantity: 1,
          },
        ],
        "Invitada",
        "invitada@example.test",
        "+59171234567",
      ),
    );
    fixture.orderIds.push(result.orderId);

    const [line] = await integrationDb!
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, result.orderId));

    expect(line.storeCategoryAtPurchase).toBe("merch");
  });

  it("refuses a hidden product on a registered order without writing", async () => {
    const fixture = await createFixture();
    await integrationDb!
      .update(products)
      .set({ isVisible: false })
      .where(eq(products.id, fixture.merchProductId));
    const ordersBefore = await integrationDb!
      .select({ id: orders.id })
      .from(orders)
      .where(eq(orders.userId, fixture.userId));

    await expect(
      integrationDb!.transaction((tx) =>
        createOrderInTx(
          tx as OrderTx,
          [
            {
              productId: fixture.merchProductId,
              productVariantId: null,
              quantity: 1,
            },
          ],
          fixture.userId,
          "integration@example.test",
          "Integration Buyer",
        ),
      ),
    ).rejects.toMatchObject({
      cause: "product_unavailable",
      message: expect.stringContaining("ya no está disponible"),
    });

    const ordersAfter = await integrationDb!
      .select({ id: orders.id })
      .from(orders)
      .where(eq(orders.userId, fixture.userId));
    const [product] = await integrationDb!
      .select()
      .from(products)
      .where(eq(products.id, fixture.merchProductId));

    expect(ordersAfter).toHaveLength(ordersBefore.length);
    expect(product.stock).toBe(10);
  });

  it("refuses a hidden product on a guest order, even beside a visible one", async () => {
    const fixture = await createFixture();
    await integrationDb!
      .update(products)
      .set({ isVisible: false })
      .where(eq(products.id, fixture.merchProductId));
    const guestEmail = `invitada-${Date.now()}-${Math.random().toString(36).slice(2)}@example.test`;
    const [visibleMerch] = await integrationDb!
      .insert(products)
      .values({
        name: `Visible ${guestEmail}`,
        slug: `integration-actions-visible-${guestEmail.split("@")[0]}`,
        price: 12,
        stock: 4,
        isPurchasable: true,
        storeCategory: "merch",
      })
      .returning();

    try {
      await expect(
        integrationDb!.transaction((tx) =>
          createGuestOrderInTx(
            tx as OrderTx,
            [
              {
                productId: visibleMerch.id,
                productVariantId: null,
                quantity: 1,
              },
              {
                productId: fixture.merchProductId,
                productVariantId: null,
                quantity: 1,
              },
            ],
            "Invitada",
            guestEmail,
            "+59171234567",
          ),
        ),
      ).rejects.toMatchObject({ cause: "product_unavailable" });

      const ordersAfter = await integrationDb!
        .select({ id: orders.id })
        .from(orders)
        .where(eq(orders.guestEmail, guestEmail));
      const stock = await integrationDb!
        .select({ id: products.id, stock: products.stock })
        .from(products)
        .where(inArray(products.id, [visibleMerch.id, fixture.merchProductId]));

      expect(ordersAfter).toHaveLength(0);
      expect(
        Object.fromEntries(stock.map((row) => [row.id, row.stock])),
      ).toEqual({ [visibleMerch.id]: 4, [fixture.merchProductId]: 10 });
    } finally {
      await integrationDb!
        .delete(products)
        .where(eq(products.id, visibleMerch.id));
    }
  });
});
