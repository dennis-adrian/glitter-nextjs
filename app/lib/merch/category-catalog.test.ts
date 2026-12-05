import { describe, expect, it } from "vitest";

import type { BaseProductWithImages } from "@/app/lib/products/definitions";
import {
  categoryFacets,
  categoryFilterUrl,
  filterCategoryCatalog,
  hasActiveCategoryFilters,
  isProductInStock,
  isProductOnSale,
  parseCategoryFilters,
  productCountLabel,
  storeCategoryPath,
} from "./category-catalog";

const product = (
  id: number,
  extra: Partial<BaseProductWithImages> = {},
): BaseProductWithImages => ({
  id,
  name: `Producto ${id}`,
  slug: `producto-${id}`,
  description: null,
  price: 100,
  stock: 5,
  unitCost: null,
  lowStockThreshold: 5,
  imageUrl: null,
  isNew: true,
  isFeatured: false,
  isVisible: true,
  storeCategory: "merch",
  productCategoryId: 1,
  sortOrder: 0,
  discountStartsAt: null,
  discountEndsAt: null,
  availableDate: null,
  discount: 0,
  discountUnit: "percentage",
  status: "available",
  isPurchasable: true,
  isRentable: false,
  rentalPrice: null,
  rentalStockMode: "shared",
  rentalStock: null,
  createdAt: new Date(2026, 0, id),
  updatedAt: new Date(2026, 0, id),
  images: [],
  ...extra,
});

const variant = (id: number, price: number | null, isVisible = true) => ({
  id,
  productId: 9,
  price,
  stock: 1,
  isVisible,
  selections: [],
  sortOrder: id,
  rentalStock: null,
  imageUrl: null,
  lowStockThreshold: null,
  unitCost: null,
  createdAt: new Date(),
  updatedAt: new Date(),
});

const collections = [
  {
    id: 1,
    name: "Festicker",
    slug: "festicker",
    description: null,
    imageUrl: null,
    productIds: [1, 2],
  },
  {
    id: 2,
    name: "Línea Glitter",
    slug: "linea-glitter",
    description: null,
    imageUrl: null,
    productIds: [3],
  },
  {
    id: 3,
    name: "De otra categoría",
    slug: "otra",
    description: null,
    imageUrl: null,
    productIds: [99],
  },
];

// 1: on sale, in stock. 2: sold out. 3: presale. 4: plain, no collection.
const items = [
  product(1, { discount: 20 }),
  product(2, { stock: 0 }),
  product(3, { status: "presale" }),
  product(4),
];
const none = parseCategoryFilters(new URLSearchParams());
const ids = (list: BaseProductWithImages[]) => list.map((item) => item.id);

describe("category page filters", () => {
  it("reads the filters from the URL and ignores an unknown order", () => {
    expect(none).toEqual({
      collection: "",
      sale: false,
      available: false,
      presale: false,
      sort: "featured",
    });
    expect(
      parseCategoryFilters(
        new URLSearchParams(
          "collection=festicker&sale=1&available=1&presale=1&sort=price-asc",
        ),
      ),
    ).toEqual({
      collection: "festicker",
      sale: true,
      available: true,
      presale: true,
      sort: "price-asc",
    });
    expect(
      parseCategoryFilters(new URLSearchParams("sort=whatever&sale=yes")),
    ).toEqual(none);
  });

  it("writes a shareable URL without the defaults, and reads it back", () => {
    const base = storeCategoryPath("merch", "totebags");
    expect(base).toBe("/merch/category/totebags");
    expect(storeCategoryPath("supplies", "bolsas")).toBe(
      "/supplies/category/bolsas",
    );
    expect(categoryFilterUrl(base, none)).toBe(base);
    const filters = {
      ...none,
      collection: "festicker",
      available: true,
      sort: "newest",
    };
    const url = categoryFilterUrl(base, filters);
    expect(url).toBe(
      "/merch/category/totebags?collection=festicker&available=1&sort=newest",
    );
    expect(
      parseCategoryFilters(new URLSearchParams(url.split("?")[1])),
    ).toEqual(filters);
  });

  it("does not count the order as a filter", () => {
    expect(hasActiveCategoryFilters({ ...none, sort: "newest" })).toBe(false);
    expect(hasActiveCategoryFilters({ ...none, presale: true })).toBe(true);
    expect(hasActiveCategoryFilters({ ...none, collection: "x" })).toBe(true);
  });

  it("filters by collection, sale, stock and presale, alone and together", () => {
    const run = (changes: object) =>
      ids(filterCategoryCatalog(items, collections, { ...none, ...changes }));
    // Default order with nothing placed by hand: newest first.
    expect(run({})).toEqual([4, 3, 2, 1]);
    expect(run({ collection: "festicker" })).toEqual([2, 1]);
    expect(run({ sale: true })).toEqual([1]);
    expect(run({ available: true })).toEqual([4, 3, 1]);
    expect(run({ presale: true })).toEqual([3]);
    expect(run({ collection: "festicker", available: true })).toEqual([1]);
    expect(run({ sale: true, presale: true })).toEqual([]);
    expect(run({ collection: "ya-no-existe" })).toEqual([]);
  });

  it("orders by the manual position by default and by price on request", () => {
    const placed = [
      product(1, { sortOrder: 2, price: 50 }),
      product(2, { sortOrder: 1, price: 300 }),
      product(3, { sortOrder: 1, isFeatured: true, price: 200 }),
    ];
    const run = (sort: string) =>
      ids(filterCategoryCatalog(placed, [], { ...none, sort }));
    expect(run("featured")).toEqual([3, 2, 1]);
    expect(run("newest")).toEqual([3, 2, 1].sort((a, b) => b - a));
    expect(run("price-asc")).toEqual([1, 3, 2]);
    expect(run("price-desc")).toEqual([2, 3, 1]);
    expect(ids(placed)).toEqual([1, 2, 3]);
  });

  it("keeps the order it was given for a search, until another is chosen", () => {
    const found = [
      product(2, { sortOrder: 9, price: 300 }),
      product(3, { sortOrder: 1, isFeatured: true, price: 200 }),
      product(1, { sortOrder: 5, price: 100 }),
    ];
    const run = (sort: string) =>
      ids(
        filterCategoryCatalog(
          found,
          [],
          { ...none, sort },
          { givenOrder: true },
        ),
      );
    expect(run("featured")).toEqual([2, 3, 1]);
    expect(run("price-asc")).toEqual([1, 3, 2]);
  });

  it("counts what each option would show, given the other filters", () => {
    expect(categoryFacets(items, collections, none)).toEqual({
      collections: [
        { slug: "festicker", name: "Festicker", count: 2 },
        { slug: "linea-glitter", name: "Línea Glitter", count: 1 },
      ],
      toggles: { sale: 1, available: 3, presale: 1 },
    });
    // With "Con stock" on, the sold-out product leaves every count.
    expect(
      categoryFacets(items, collections, { ...none, available: true }),
    ).toEqual({
      collections: [
        { slug: "festicker", name: "Festicker", count: 1 },
        { slug: "linea-glitter", name: "Línea Glitter", count: 1 },
      ],
      toggles: { sale: 1, available: 3, presale: 1 },
    });
    // Collections are a choice of one: the others count as a switch to them.
    expect(
      categoryFacets(items, collections, { ...none, collection: "festicker" })
        .collections,
    ).toEqual([
      { slug: "festicker", name: "Festicker", count: 2 },
      { slug: "linea-glitter", name: "Línea Glitter", count: 1 },
    ]);
  });

  it("takes on sale from the price a shopper actually pays", () => {
    expect(isProductOnSale(product(1))).toBe(false);
    expect(isProductOnSale(product(1, { discount: 10 }))).toBe(true);
    expect(
      isProductOnSale(product(1, { discount: 15, discountUnit: "amount" })),
    ).toBe(true);
    // The discount comes off a variant's own price too.
    expect(
      isProductOnSale(product(9, { discount: 10, variants: [variant(1, 80)] })),
    ).toBe(true);
    // A variant on the product's price takes the product's discount.
    expect(
      isProductOnSale(
        product(9, { discount: 10, variants: [variant(1, null)] }),
      ),
    ).toBe(true);
    // A cheaper variant of its own does not hide the discount on another.
    expect(
      isProductOnSale(
        product(9, {
          discount: 20,
          variants: [variant(1, 50), variant(2, null)],
        }),
      ),
    ).toBe(true);
    // An amount that is not below a variant's own price is not taken off
    // it, and hidden variants decide nothing.
    expect(
      isProductOnSale(
        product(9, {
          discount: 90,
          discountUnit: "amount",
          variants: [variant(1, 80), variant(2, null, false)],
        }),
      ),
    ).toBe(false);
  });

  it("counts rental stock as stock, for Insumos", () => {
    expect(isProductInStock(product(1, { stock: 0 }))).toBe(false);
    expect(isProductInStock(product(1, { isPurchasable: false }))).toBe(false);
    expect(
      isProductInStock(
        product(1, { isPurchasable: false, isRentable: true, rentalPrice: 30 }),
      ),
    ).toBe(true);
  });

  it("names the count in singular and plural", () => {
    expect(productCountLabel(0)).toBe("0 productos");
    expect(productCountLabel(1)).toBe("1 producto");
    expect(productCountLabel(12)).toBe("12 productos");
  });
});
