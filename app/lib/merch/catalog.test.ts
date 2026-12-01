import { describe, expect, it } from "vitest";
import type { BaseProductWithImages } from "@/app/lib/products/definitions";
import { filterMerchCatalog } from "./catalog";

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
  productCategoryId: null,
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
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-01"),
  images: [],
  ...extra,
});
const filters = {
  collection: "",
  query: "",
  sort: "featured",
  available: false,
};
const collections = [
  {
    id: 1,
    name: "Festival",
    slug: "festival",
    description: null,
    imageUrl: null,
    productIds: [1, 2],
  },
];
const ids = (items: BaseProductWithImages[]) => items.map((item) => item.id);

describe("merch catalog", () => {
  it("accepts a collection slug and preserves legacy numeric links", () => {
    expect(
      ids(
        filterMerchCatalog([product(1), product(3)], collections, {
          ...filters,
          collection: "festival",
        }),
      ),
    ).toEqual([1]);
    expect(
      ids(
        filterMerchCatalog([product(1), product(3)], collections, {
          ...filters,
          collection: "1",
        }),
      ),
    ).toEqual([1]);
  });
  it("combines collection, accent-insensitive search and purchasable stock", () => {
    const items = [
      product(1, { name: "Edición violeta" }),
      product(2, { name: "Edición agotada", stock: 0 }),
      product(3, { name: "Edición otra" }),
      product(4, { isVisible: false }),
      product(5, { storeCategory: "supplies" }),
    ];
    expect(
      ids(
        filterMerchCatalog(items, collections, {
          ...filters,
          collection: "1",
          query: "EDICION",
          available: true,
        }),
      ),
    ).toEqual([1]);
    expect(ids(filterMerchCatalog(items, collections, filters))).toEqual([
      3, 2, 1,
    ]);
  });
  it("does not silently show unrelated products for a removed collection", () => {
    expect(
      filterMerchCatalog([product(1)], collections, {
        ...filters,
        collection: "999",
      }),
    ).toEqual([]);
  });
  it("sorts by actual discounted and visible variant prices without mutating input", () => {
    const items = [
      product(1),
      product(2, { discount: 30 }),
      product(3, {
        variants: [
          {
            id: 31,
            productId: 3,
            price: 80,
            stock: 1,
            isVisible: true,
            selections: [],
            sortOrder: 0,
            rentalStock: null,
            imageUrl: null,
            lowStockThreshold: null,
            unitCost: null,
            createdAt: new Date(),
            updatedAt: new Date(),
          },
          {
            id: 32,
            productId: 3,
            price: 1,
            stock: 1,
            isVisible: false,
            selections: [],
            sortOrder: 1,
            rentalStock: null,
            imageUrl: null,
            lowStockThreshold: null,
            unitCost: null,
            createdAt: new Date(),
            updatedAt: new Date(),
          },
        ],
      }),
    ];
    expect(
      ids(filterMerchCatalog(items, [], { ...filters, sort: "price-asc" })),
    ).toEqual([2, 3, 1]);
    expect(
      ids(filterMerchCatalog(items, [], { ...filters, sort: "price-desc" })),
    ).toEqual([1, 3, 2]);
    expect(ids(items)).toEqual([1, 2, 3]);
  });
  it("respects featured priority and lets newest override it", () => {
    const items = [
      product(1, { isFeatured: true }),
      product(2, { createdAt: new Date("2026-02-01") }),
    ];
    expect(ids(filterMerchCatalog(items, [], filters))).toEqual([1, 2]);
    expect(
      ids(filterMerchCatalog(items, [], { ...filters, sort: "newest" })),
    ).toEqual([2, 1]);
  });
  it("puts the admin's manual order ahead of featured and newest", () => {
    const items = [
      product(1, { isFeatured: true, sortOrder: 2 }),
      product(2, { sortOrder: 1 }),
      product(3, { sortOrder: 1, createdAt: new Date("2026-03-01") }),
      product(4, { sortOrder: 1, isFeatured: true }),
    ];
    expect(ids(filterMerchCatalog(items, [], filters))).toEqual([4, 3, 2, 1]);
    // Only "Destacados" follows it: the other orders say what they sort by.
    expect(
      ids(filterMerchCatalog(items, [], { ...filters, sort: "newest" })),
    ).toEqual([3, 4, 2, 1]);
  });
  it("excludes rental-only merch from the purchase availability filter", () => {
    expect(
      filterMerchCatalog(
        [product(1, { isPurchasable: false, isRentable: true })],
        [],
        { ...filters, available: true },
      ),
    ).toEqual([]);
  });

  it("follows a collection's saved order by default, on its page and when filtered by it", () => {
    // Category positions and featured say 1, 2, 3; the collection says 3, 1, 2.
    const items = [
      product(1, { sortOrder: 0, isFeatured: true }),
      product(2, { sortOrder: 1 }),
      product(3, { sortOrder: 2 }),
    ];
    const ordered = { ...collections[0], productIds: [3, 1, 2] };
    const ids = (filters: Parameters<typeof filterMerchCatalog>[2]) =>
      filterMerchCatalog(items, [ordered], filters).map((item) => item.id);
    const base = {
      collection: "",
      query: "",
      sort: "featured",
      available: false,
    };

    expect(ids({ ...base, pageCollection: ordered })).toEqual([3, 1, 2]);
    expect(ids({ ...base, collection: ordered.slug })).toEqual([3, 1, 2]);
    // Outside a collection the category order still rules.
    expect(ids(base)).toEqual([1, 2, 3]);
    // An explicit sort wins over the saved order.
    expect(
      ids({ ...base, pageCollection: ordered, sort: "newest" }),
    ).not.toEqual([3, 1, 2]);
  });

  it("searches by words in any order, like the header's search panel", () => {
    const items = [
      product(1, { name: "Pack de stickers · Pequeñas alegrías" }),
      product(3, { name: "Pack de stickers Navidad" }),
    ];
    const ids = (query: string) =>
      filterMerchCatalog(items, collections, {
        collection: "",
        query,
        sort: "featured",
        available: false,
      })
        .map((item) => item.id)
        .sort();

    expect(ids("pack al")).toEqual([1]);
    expect(ids("alegrias pack")).toEqual([1]);
    expect(ids("pack stick")).toEqual([1, 3]);
    expect(ids("pack tote")).toEqual([]);
  });
});
