// @vitest-environment node

import { describe, expect, it } from "vitest";

import {
  applyDraftToProducts,
  applyProductDraftPatch,
  buildSheetPatch,
  BULK_MAX_PRODUCTS,
  bulkDiscountSchema,
  bulkPriceSchema,
  categoryActionBlockedReason,
  changedSheetCells,
  collectionActionBlockedReason,
  describeSheetError,
  fillSheetColumn,
  discountedPrice,
  discountProblem,
  fromWallTime,
  matchesProductListFilters,
  matchesStockState,
  nextSheetCell,
  parseAvailableDateInput,
  parseBulkEditIds,
  parseSheetNumber,
  resolveProductCategoryParam,
  sheetCellKey,
  toAvailableDateInput,
  toProductSheetState,
  toSheetDraft,
  toWallTime,
  validateProductPatch,
  windowProblem,
  EMPTY_PRODUCT_LIST_FILTERS,
  type ProductListRow,
  type SheetDraft,
  type SheetProduct,
} from "@/app/lib/products/bulk-edit";

const context = {
  categorySections: new Map([
    [1, "merch" as const],
    [2, "supplies" as const],
  ]),
  collectionIds: new Set([10, 11]),
};

function product(overrides: Partial<SheetProduct> = {}): SheetProduct {
  return {
    id: 1,
    name: "Totebag negra",
    imageUrl: null,
    storeCategory: "merch",
    availableDate: "",
    isFeatured: false,
    productCategoryId: null,
    price: 120,
    discount: 0,
    discountUnit: "percentage",
    discountStartsAt: "",
    discountEndsAt: "",
    stock: 8,
    status: "available",
    collectionIds: [10],
    variants: [],
    ...overrides,
  };
}

/** A draft of `products` with some cells typed over. */
function edit(
  products: SheetProduct[],
  change: (draft: SheetDraft) => void,
): { baseline: SheetDraft; draft: SheetDraft } {
  const baseline = toSheetDraft(products);
  const draft = structuredClone(baseline);
  change(draft);
  return { baseline, draft };
}

describe("discount rules", () => {
  it("computes the discounted price for both units", () => {
    expect(discountedPrice(120, 20, "percentage")).toBeCloseTo(96);
    expect(discountedPrice(45, 9, "amount")).toBe(36);
    expect(discountedPrice(45, 0, "amount")).toBe(45);
  });

  it("rejects a discount that leaves the product at zero or below", () => {
    expect(discountProblem(120, 100, "percentage")).toMatch(/Bs0/);
    expect(discountProblem(120, 150, "percentage")).toMatch(/Bs0/);
    expect(discountProblem(20, 20, "amount")).toMatch(/Bs0/);
    expect(discountProblem(20, 25, "amount")).toMatch(/Bs0/);
    expect(discountProblem(0, 10, "amount")).toMatch(/Bs0/);
  });

  it("accepts a discount that leaves something to pay, and no discount", () => {
    expect(discountProblem(120, 99, "percentage")).toBeNull();
    expect(discountProblem(20, 19.5, "amount")).toBeNull();
    expect(discountProblem(0, 0, "amount")).toBeNull();
  });

  it("rejects negative and non-numeric discounts", () => {
    expect(discountProblem(120, -5, "percentage")).not.toBeNull();
    expect(discountProblem(120, Number.NaN, "amount")).not.toBeNull();
  });
});

describe("discount window", () => {
  it("reads and writes wall time in the store's timezone", () => {
    // Bolivia is UTC-4 all year.
    const date = fromWallTime("2026-12-01T00:00");
    expect(date?.toISOString()).toBe("2026-12-01T04:00:00.000Z");
    expect(toWallTime(date)).toBe("2026-12-01T00:00");
    expect(toWallTime(null)).toBe("");
  });

  it("tells an open side from a value that is not a date", () => {
    expect(fromWallTime("")).toBeNull();
    expect(fromWallTime("  ")).toBeNull();
    expect(fromWallTime("mañana")).toBeUndefined();
  });

  it("needs the end after the start, and lets either side stay open", () => {
    expect(windowProblem("", "")).toBeNull();
    expect(windowProblem("2026-12-01T00:00", "")).toBeNull();
    expect(windowProblem("", "2026-12-24T23:59")).toBeNull();
    expect(windowProblem("2026-12-01T00:00", "2026-12-24T23:59")).toBeNull();
    expect(windowProblem("2026-12-24T00:00", "2026-12-01T00:00")).toMatch(
      /después/,
    );
    expect(windowProblem("2026-12-01T00:00", "2026-12-01T00:00")).toMatch(
      /después/,
    );
    expect(windowProblem("nope", "")).toMatch(/válida/);
  });
});

describe("bulk action input", () => {
  it("caps the selection and drops repeated ids", () => {
    const tooMany = Array.from(
      { length: BULK_MAX_PRODUCTS + 1 },
      (_, i) => i + 1,
    );
    expect(bulkPriceSchema.safeParse({ ids: tooMany, price: 10 }).success).toBe(
      false,
    );
    expect(bulkPriceSchema.safeParse({ ids: [], price: 10 }).success).toBe(
      false,
    );
    expect(bulkPriceSchema.parse({ ids: [3, 3, 4], price: 10 }).ids).toEqual([
      3, 4,
    ]);
  });

  it("rejects a negative price, a zero discount and a backwards window", () => {
    expect(bulkPriceSchema.safeParse({ ids: [1], price: -1 }).success).toBe(
      false,
    );
    const discount = { ids: [1], discountUnit: "percentage" as const };
    expect(
      bulkDiscountSchema.safeParse({ ...discount, discount: 0 }).success,
    ).toBe(false);
    expect(
      bulkDiscountSchema.safeParse({
        ...discount,
        discount: 10,
        startsAt: "2026-12-24T00:00",
        endsAt: "2026-12-01T00:00",
      }).success,
    ).toBe(false);
    expect(
      bulkDiscountSchema.parse({ ...discount, discount: 10 }),
    ).toMatchObject({
      startsAt: "",
      endsAt: "",
    });
  });

  it("reads the ids of a spreadsheet link", () => {
    expect(parseBulkEditIds("3,1,3, 7")).toEqual([3, 1, 7]);
    expect(parseBulkEditIds("1,abc,-2,0,2.5,4")).toEqual([1, 4]);
    expect(parseBulkEditIds(undefined)).toEqual([]);
    expect(parseBulkEditIds(["1,2", "3"])).toEqual([1, 2, 3]);
    const many = Array.from({ length: 600 }, (_, i) => i + 1).join(",");
    expect(parseBulkEditIds(many)).toHaveLength(BULK_MAX_PRODUCTS);
  });
});

describe("selection rules", () => {
  it("blocks the category action on a selection that mixes stores", () => {
    expect(
      categoryActionBlockedReason([
        { storeCategory: "merch" },
        { storeCategory: "supplies" },
      ]),
    ).toMatch(/Tiendita y de Insumos/);
    expect(
      categoryActionBlockedReason([
        { storeCategory: "supplies" },
        { storeCategory: "supplies" },
      ]),
    ).toBeNull();
  });

  it("blocks the collection action when any product is not from Tiendita", () => {
    expect(
      collectionActionBlockedReason([
        { storeCategory: "merch" },
        { storeCategory: "supplies" },
      ]),
    ).toMatch(/solo de Tiendita/);
    expect(
      collectionActionBlockedReason([{ storeCategory: "merch" }]),
    ).toBeNull();
  });
});

describe("list filters", () => {
  const row = {
    id: 1,
    name: "Sticker Holográfico",
    status: "sale",
    productCategoryId: 4,
    collectionIds: [10],
    stock: 2,
    lowStockThreshold: 5,
    variants: [],
  } as unknown as ProductListRow;

  it("matches on name, category, collection, status and stock together", () => {
    expect(matchesProductListFilters(row, EMPTY_PRODUCT_LIST_FILTERS)).toBe(
      true,
    );
    expect(
      matchesProductListFilters(row, {
        search: "holografico",
        productCategory: ["4"],
        collection: ["10"],
        status: ["sale"],
        stock: ["low"],
      }),
    ).toBe(false); // the search does not ignore accents
    expect(
      matchesProductListFilters(row, {
        search: "HOLOGRÁFICO",
        productCategory: ["4"],
        collection: ["10"],
        status: ["sale"],
        stock: ["low"],
      }),
    ).toBe(true);
    expect(
      matchesProductListFilters(row, {
        ...EMPTY_PRODUCT_LIST_FILTERS,
        productCategory: ["none"],
      }),
    ).toBe(false);
    expect(
      matchesProductListFilters(row, {
        ...EMPTY_PRODUCT_LIST_FILTERS,
        collection: ["11"],
      }),
    ).toBe(false);
  });

  it("counts a sold-out product as low stock too, like the dashboard alert", () => {
    const soldOut = { stock: 0, lowStockThreshold: 5, variants: [] };
    const healthy = { stock: 50, lowStockThreshold: 5, variants: [] };
    expect(matchesStockState(soldOut, ["low"])).toBe(true);
    expect(matchesStockState(soldOut, ["out"])).toBe(true);
    expect(matchesStockState(healthy, ["low", "out"])).toBe(false);
    expect(matchesStockState(healthy, [])).toBe(true);
  });

  it("resolves ?tipo= by id or by slug", () => {
    const categories = [
      {
        id: 4,
        name: "Stickers",
        slug: "stickers",
        storeCategory: "merch" as const,
      },
      {
        id: 9,
        name: "Stickers",
        slug: "stickers",
        storeCategory: "supplies" as const,
      },
    ];
    expect(resolveProductCategoryParam("9", categories)).toEqual(["9"]);
    expect(resolveProductCategoryParam("stickers", categories)).toEqual([
      "4",
      "9",
    ]);
    expect(resolveProductCategoryParam("none", categories)).toEqual(["none"]);
    expect(resolveProductCategoryParam("otra", categories)).toEqual([]);
    expect(resolveProductCategoryParam(undefined, categories)).toEqual([]);
  });
});

describe("spreadsheet diff", () => {
  it("finds no change in an untouched sheet", () => {
    const products = [product()];
    const { baseline, draft } = edit(products, () => {});
    expect(changedSheetCells(products, baseline, draft)).toEqual([]);
    expect(buildSheetPatch(products, baseline, draft, context).patch).toEqual({
      products: [],
      variants: [],
    });
  });

  it("compares numbers by value, not by how they were typed", () => {
    const products = [product()];
    const { baseline, draft } = edit(products, (sheet) => {
      sheet.products[1].price = " 120,0 ";
      sheet.products[1].stock = "08";
    });
    expect(changedSheetCells(products, baseline, draft)).toEqual([]);
  });

  it("does not count a unit switch on a product with no discount", () => {
    const products = [product()];
    const { baseline, draft } = edit(products, (sheet) => {
      sheet.products[1].discountUnit = "amount";
      sheet.products[1].discount = "0";
    });
    expect(changedSheetCells(products, baseline, draft)).toEqual([]);
  });

  it("ignores the order collections were ticked in", () => {
    const products = [product({ collectionIds: [10, 11] })];
    const { baseline, draft } = edit(products, (sheet) => {
      sheet.products[1].collectionIds = [11, 10];
    });
    expect(changedSheetCells(products, baseline, draft)).toEqual([]);
  });

  it("lists every changed cell in screen order", () => {
    const products = [
      product({
        variants: [
          { id: 7, productId: 1, label: "Talla: M", price: null, stock: 3 },
        ],
      }),
      product({ id: 2, name: "Lanyard" }),
    ];
    const { baseline, draft } = edit(products, (sheet) => {
      sheet.products[2].status = "sale";
      sheet.products[1].discount = "20";
      sheet.products[1].discountEndsAt = "2026-12-24T23:59";
      sheet.variants[7].stock = "5";
    });
    expect(
      changedSheetCells(products, baseline, draft).map(sheetCellKey),
    ).toEqual(["p:1:discount", "p:1:window", "v:7:stock", "p:2:status"]);
  });

  it("sends only the cells that changed", () => {
    const products = [
      product({
        variants: [
          { id: 7, productId: 1, label: "Talla: M", price: 130, stock: 3 },
          { id: 8, productId: 1, label: "Talla: L", price: null, stock: 4 },
        ],
      }),
      product({ id: 2, name: "Lanyard", price: 45 }),
    ];
    const { baseline, draft } = edit(products, (sheet) => {
      sheet.products[1].price = "150";
      sheet.products[1].productCategoryId = 1;
      sheet.products[1].collectionIds = [10, 11];
      sheet.variants[7].price = "";
      sheet.variants[8].stock = "9";
    });
    const { patch, errors } = buildSheetPatch(
      products,
      baseline,
      draft,
      context,
    );
    expect(errors).toEqual([]);
    expect(patch).toEqual({
      products: [
        { id: 1, productCategoryId: 1, price: 150, collectionIds: [10, 11] },
      ],
      variants: [
        // An emptied price goes back to inheriting the product's.
        { id: 7, productId: 1, price: null },
        { id: 8, productId: 1, stock: 9 },
      ],
    });
  });

  it("sends a cleared discount as zero and a cleared window as open", () => {
    const products = [
      product({
        discount: 15,
        discountStartsAt: "2026-12-01T00:00",
        discountEndsAt: "2026-12-24T23:59",
      }),
    ];
    const { baseline, draft } = edit(products, (sheet) => {
      sheet.products[1].discount = "";
      sheet.products[1].discountStartsAt = "";
      sheet.products[1].discountEndsAt = "";
    });
    const { patch, errors } = buildSheetPatch(
      products,
      baseline,
      draft,
      context,
    );
    expect(errors).toEqual([]);
    expect(patch.products).toEqual([
      {
        id: 1,
        discount: { value: 0, unit: "percentage" },
        window: { startsAt: "", endsAt: "" },
      },
    ]);
  });
});

describe("spreadsheet validation", () => {
  function errorsOf(
    products: SheetProduct[],
    change: (draft: SheetDraft) => void,
  ) {
    const { baseline, draft } = edit(products, change);
    return buildSheetPatch(products, baseline, draft, context).errors;
  }

  it("names the row and the field", () => {
    const [error] = errorsOf([product()], (sheet) => {
      sheet.products[1].price = "abc";
    });
    expect(error).toMatchObject({ kind: "product", id: 1, field: "price" });
    expect(describeSheetError(error)).toBe(
      "Totebag negra, precio: Escribí un número.",
    );
  });

  it("rejects a discount that zeroes the price", () => {
    const errors = errorsOf([product({ price: 20 })], (sheet) => {
      sheet.products[1].discount = "20";
      sheet.products[1].discountUnit = "amount";
    });
    expect(errors.map(sheetCellKey)).toEqual(["p:1:discount"]);
  });

  it("blames the price when a new price breaks the discount it already had", () => {
    const errors = errorsOf(
      [product({ price: 120, discount: 50, discountUnit: "amount" })],
      (sheet) => {
        sheet.products[1].price = "40";
      },
    );
    expect(errors.map(sheetCellKey)).toEqual(["p:1:price"]);
  });

  it("checks a new discount against the new price of the same row", () => {
    const errors = errorsOf([product({ price: 20 })], (sheet) => {
      sheet.products[1].price = "200";
      sheet.products[1].discount = "50";
      sheet.products[1].discountUnit = "amount";
    });
    expect(errors).toEqual([]);
  });

  it("rejects a window that ends before it starts", () => {
    const errors = errorsOf([product()], (sheet) => {
      sheet.products[1].discountStartsAt = "2026-12-24T00:00";
      sheet.products[1].discountEndsAt = "2026-12-01T00:00";
    });
    expect(errors.map(sheetCellKey)).toEqual(["p:1:window"]);
  });

  it("rejects fractional, negative and empty stock", () => {
    for (const stock of ["2.5", "-1", ""]) {
      const errors = errorsOf([product()], (sheet) => {
        sheet.products[1].stock = stock;
      });
      expect(errors.map(sheetCellKey)).toEqual(["p:1:stock"]);
    }
  });

  it("rejects a category of the other store", () => {
    const errors = errorsOf([product()], (sheet) => {
      sheet.products[1].productCategoryId = 2;
    });
    expect(errors.map(sheetCellKey)).toEqual(["p:1:category"]);
    expect(errors[0].message).toMatch(/Insumos/);
  });

  it("points a presale with no date at the availability date column", () => {
    const [error, ...rest] = errorsOf([product()], (sheet) => {
      sheet.products[1].status = "presale";
    });
    expect(rest).toEqual([]);
    expect(sheetCellKey(error)).toBe("p:1:availableDate");
    expect(describeSheetError(error)).toBe(
      "Totebag negra, fecha de disponibilidad: Poné la fecha de disponibilidad en esta fila.",
    );
  });

  it("accepts presale on a product that already has its date", () => {
    const products = [product({ availableDate: "2026-12-20" })];
    const { baseline, draft } = edit(products, (sheet) => {
      sheet.products[1].status = "presale";
    });
    expect(buildSheetPatch(products, baseline, draft, context)).toEqual({
      patch: { products: [{ id: 1, status: "presale" }], variants: [] },
      errors: [],
    });
  });

  it("accepts presale with its date set in the same save", () => {
    const products = [product()];
    const { baseline, draft } = edit(products, (sheet) => {
      sheet.products[1].status = "presale";
      sheet.products[1].availableDate = "2026-12-20";
    });
    expect(buildSheetPatch(products, baseline, draft, context)).toEqual({
      patch: {
        products: [{ id: 1, status: "presale", availableDate: "2026-12-20" }],
        variants: [],
      },
      errors: [],
    });
  });

  it("changes the date of a product already in presale", () => {
    const products = [
      product({ status: "presale", availableDate: "2026-12-20" }),
    ];
    const { baseline, draft } = edit(products, (sheet) => {
      sheet.products[1].availableDate = "2027-01-15";
    });
    expect(buildSheetPatch(products, baseline, draft, context).patch).toEqual({
      products: [{ id: 1, availableDate: "2027-01-15" }],
      variants: [],
    });
  });

  it("rejects a presale whose date was emptied, or is not a real day", () => {
    const products = [
      product({ status: "presale", availableDate: "2026-12-20" }),
    ];
    const emptied = errorsOf(products, (sheet) => {
      sheet.products[1].availableDate = "";
    });
    expect(emptied.map(sheetCellKey)).toEqual(["p:1:availableDate"]);
    expect(emptied[0].message).toMatch(/Poné la fecha/);

    const impossible = errorsOf(products, (sheet) => {
      sheet.products[1].availableDate = "2026-06-31";
    });
    expect(impossible.map(sheetCellKey)).toEqual(["p:1:availableDate"]);
    expect(impossible[0].message).toMatch(/no es válida/);
  });

  it("does not treat a date on a row outside presale as an edit", () => {
    const products = [product({ availableDate: "2026-12-20" })];
    const { baseline, draft } = edit(products, (sheet) => {
      sheet.products[1].availableDate = "2027-01-15";
    });
    expect(changedSheetCells(products, baseline, draft)).toEqual([]);
  });

  it("refuses a date sent for a row that is not in presale", () => {
    const errors = validateProductPatch(
      toProductSheetState(product()),
      { id: 1, availableDate: "2026-12-20" },
      context,
    );
    expect(errors.map(sheetCellKey)).toEqual(["p:1:availableDate"]);
    expect(errors[0].message).toMatch(/Solo para productos en preventa/);
  });

  it("rejects collections on a product from Insumos", () => {
    const errors = errorsOf(
      [product({ storeCategory: "supplies", collectionIds: [] })],
      (sheet) => {
        sheet.products[1].collectionIds = [10];
      },
    );
    expect(errors.map(sheetCellKey)).toEqual(["p:1:collections"]);
  });

  it("validates variant cells and names the variant", () => {
    const products = [
      product({
        variants: [
          { id: 7, productId: 1, label: "Talla: M", price: null, stock: 3 },
        ],
      }),
    ];
    const errors = errorsOf(products, (sheet) => {
      sheet.variants[7].price = "-5";
      sheet.variants[7].stock = "1.5";
    });
    expect(errors.map(sheetCellKey)).toEqual(["v:7:price", "v:7:stock"]);
    expect(describeSheetError(errors[0])).toMatch(
      /^Totebag negra \(Talla: M\), precio: /,
    );
  });

  it("reports every bad cell, not just the first", () => {
    const products = [product(), product({ id: 2, name: "Lanyard" })];
    const errors = errorsOf(products, (sheet) => {
      sheet.products[1].price = "x";
      sheet.products[2].stock = "-3";
    });
    expect(errors.map(sheetCellKey)).toEqual(["p:1:price", "p:2:stock"]);
  });
});

describe("availability date", () => {
  it("is a day, stored at noon UTC like the product form stores it", () => {
    const date = parseAvailableDateInput("2026-12-20");
    expect(date?.toISOString()).toBe("2026-12-20T12:00:00.000Z");
    expect(toAvailableDateInput(date)).toBe("2026-12-20");
    expect(toAvailableDateInput(null)).toBe("");
  });

  it("rejects anything that is not a real yyyy-MM-dd day", () => {
    for (const value of ["", "20/12/2026", "2026-12-20T10:00", "2026-02-30"])
      expect(parseAvailableDateInput(value)).toBeNull();
  });

  it("goes back to the saved date when a row leaves presale", () => {
    const baseline = toSheetDraft([
      product({ status: "presale", availableDate: "2026-12-20" }),
    ]).products[1];
    const typed = applyProductDraftPatch(baseline, baseline, {
      availableDate: "2027-01-15",
    });
    expect(typed.availableDate).toBe("2027-01-15");
    const left = applyProductDraftPatch(typed, baseline, {
      status: "available",
    });
    // Not cleared, and not the unsaved one either.
    expect(left.availableDate).toBe("2026-12-20");
  });
});

describe("column fill", () => {
  const products = [
    product({ id: 1, status: "presale", availableDate: "2026-12-20" }),
    product({ id: 2, name: "Lanyard" }),
    product({ id: 3, name: "Póster", status: "presale", availableDate: "" }),
  ];

  it("fills the availability date only on rows in presale", () => {
    const baseline = toSheetDraft(products);
    const filled = fillSheetColumn(baseline, baseline, {
      availableDate: "2027-01-15",
    });
    expect(filled.products[1].availableDate).toBe("2027-01-15");
    expect(filled.products[2].availableDate).toBe("");
    expect(filled.products[3].availableDate).toBe("2027-01-15");
    expect(
      changedSheetCells(products, baseline, filled).map(sheetCellKey),
    ).toEqual(["p:1:availableDate", "p:3:availableDate"]);
  });

  it("fills featured on every row and reports it as one cell each", () => {
    const baseline = toSheetDraft(products);
    const filled = fillSheetColumn(baseline, baseline, { isFeatured: true });
    expect(
      changedSheetCells(products, baseline, filled).map(sheetCellKey),
    ).toEqual(["p:1:featured", "p:2:featured", "p:3:featured"]);
    expect(buildSheetPatch(products, baseline, filled, context).patch).toEqual({
      products: [
        { id: 1, isFeatured: true },
        { id: 2, isFeatured: true },
        { id: 3, isFeatured: true },
      ],
      variants: [],
    });
  });

  it("flags every row a presale fill leaves without a date", () => {
    const baseline = toSheetDraft(products);
    const filled = fillSheetColumn(baseline, baseline, { status: "presale" });
    const { errors } = buildSheetPatch(products, baseline, filled, context);
    // Row 1 had its date and row 3 was already missing it before this edit.
    expect(errors.map(sheetCellKey)).toEqual(["p:2:availableDate"]);
  });
});

describe("spreadsheet after saving", () => {
  it("turns the saved draft into the new rows, with nothing left to save", () => {
    const products = [
      product({
        variants: [
          { id: 7, productId: 1, label: "Talla: M", price: 130, stock: 3 },
        ],
      }),
    ];
    const { draft } = edit(products, (sheet) => {
      sheet.products[1].price = "150,5";
      sheet.products[1].discount = "10";
      sheet.products[1].status = "sale";
      sheet.variants[7].price = "";
      sheet.variants[7].stock = "12";
    });
    const saved = applyDraftToProducts(products, draft);
    expect(saved[0]).toMatchObject({
      price: 150.5,
      discount: 10,
      status: "sale",
      variants: [{ id: 7, price: null, stock: 12 }],
    });
    expect(changedSheetCells(saved, toSheetDraft(saved), draft)).toEqual([]);
  });
});

describe("spreadsheet numbers and keyboard", () => {
  it("parses what a person types", () => {
    expect(parseSheetNumber("49,50")).toBe(49.5);
    expect(parseSheetNumber(" 120 ")).toBe(120);
    expect(parseSheetNumber("")).toBeNull();
    expect(parseSheetNumber("12abc")).toBeUndefined();
    expect(parseSheetNumber("1e3")).toBeUndefined();
  });

  it("moves to the next cell that exists, skipping a variant row's blanks", () => {
    // Row 1 is a variant: only columns 1 (price) and 4 (stock) hold a control.
    const hasCell = (row: number, column: number) =>
      row !== 1 || column === 1 || column === 4;
    const size = { rows: 3, columns: 7 };
    const down = { row: 1, column: 0 };
    const right = { row: 0, column: 1 };

    expect(nextSheetCell(hasCell, size, { row: 0, column: 1 }, down)).toEqual({
      row: 1,
      column: 1,
    });
    expect(nextSheetCell(hasCell, size, { row: 0, column: 0 }, down)).toEqual({
      row: 2,
      column: 0,
    });
    expect(nextSheetCell(hasCell, size, { row: 1, column: 1 }, right)).toEqual({
      row: 1,
      column: 4,
    });
    expect(
      nextSheetCell(hasCell, size, { row: 2, column: 6 }, down),
    ).toBeNull();
    expect(
      nextSheetCell(hasCell, size, { row: 1, column: 4 }, right),
    ).toBeNull();
  });
});
