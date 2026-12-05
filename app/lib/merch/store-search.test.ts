import { describe, expect, it } from "vitest";

import {
  searchStoreProducts,
  storeSearchPrice,
  type StoreSearchProduct,
} from "./store-search";

const product = (
  id: number,
  name: string,
  extra: Partial<StoreSearchProduct> = {},
): StoreSearchProduct => ({
  id,
  name,
  slug: `p-${id}`,
  imageUrl: null,
  price: 100,
  discount: 0,
  discountUnit: "percentage",
  discountStartsAt: null,
  discountEndsAt: null,
  variantPrices: [],
  rentalPrice: null,
  ...extra,
});

describe("searchStoreProducts", () => {
  const catalog = [
    product(1, "Pack de totebags"),
    product(2, "Totebag Gatos"),
    product(3, "Plánchas de stickers"),
    product(4, "Tote clásica"),
  ];
  const names = (query: string, limit?: number) =>
    searchStoreProducts(catalog, query, limit).results.map((item) => item.name);

  it("finds nothing for an empty search", () => {
    expect(searchStoreProducts(catalog, "   ")).toEqual({
      results: [],
      total: 0,
    });
  });

  it("ignores case and accents, in the name and in what was typed", () => {
    expect(names("planchas")).toEqual(["Plánchas de stickers"]);
    expect(names("CLASICA")).toEqual(["Tote clásica"]);
    expect(names("clásica")).toEqual(["Tote clásica"]);
  });

  it("puts names that start with the search first, then catalog order", () => {
    expect(names("tote")).toEqual([
      "Totebag Gatos",
      "Tote clásica",
      "Pack de totebags",
    ]);
  });

  it("finds a name by its words in any order, and by parts of them", () => {
    const stickers = [product(9, "Pack de stickers · Pequeñas alegrías")];
    const found = (query: string) => searchStoreProducts(stickers, query).total;
    expect(found("pack al")).toBe(1);
    expect(found("alegrias pack")).toBe(1);
    expect(found("  STICK   peq ")).toBe(1);
    // Every word has to be there.
    expect(found("pack navidad")).toBe(0);
  });

  it("caps the results but still counts every match", () => {
    const found = searchStoreProducts(catalog, "tote", 2);
    expect(found.results).toHaveLength(2);
    expect(found.total).toBe(3);
  });
});

describe("storeSearchPrice", () => {
  const now = new Date("2026-12-01T12:00:00Z");

  it("shows the plain price of a product without discount or variants", () => {
    expect(storeSearchPrice(product(1, "A"), now)).toEqual({
      amount: 100,
      original: null,
      from: false,
      rental: false,
    });
  });

  it("applies a discount only inside its window", () => {
    const inside = product(1, "A", {
      discount: 20,
      discountStartsAt: new Date("2026-11-30T00:00:00Z"),
      discountEndsAt: new Date("2026-12-02T00:00:00Z"),
    });
    expect(storeSearchPrice(inside, now)).toMatchObject({
      amount: 80,
      original: 100,
    });

    const over = {
      ...inside,
      discountEndsAt: new Date("2026-12-01T00:00:00Z"),
    };
    expect(storeSearchPrice(over, now)).toMatchObject({
      amount: 100,
      original: null,
    });
  });

  it("says 'from' the lowest price when variants differ", () => {
    const withVariants = product(1, "A", { variantPrices: [null, 150, 90] });
    expect(storeSearchPrice(withVariants, now)).toMatchObject({
      amount: 90,
      original: null,
      from: true,
    });
    // Variants that all use the product's price are one price.
    expect(
      storeSearchPrice(product(2, "B", { variantPrices: [null, null] }), now),
    ).toMatchObject({ amount: 100, from: false });
  });

  it("takes the discount off variants' own prices", () => {
    const onSale = product(1, "A", {
      discount: 10,
      variantPrices: [null, 150, 80],
    });
    // 90, 135 and 72: the cheapest is the 80 variant at 10% off.
    expect(storeSearchPrice(onSale, now)).toEqual({
      amount: expect.closeTo(72, 6),
      original: 80,
      from: true,
      rental: false,
    });
  });

  it("shows the rental price of a product that is only rented", () => {
    expect(storeSearchPrice(product(1, "A", { rentalPrice: 35 }), now)).toEqual(
      { amount: 35, original: null, from: false, rental: true },
    );
  });
});
