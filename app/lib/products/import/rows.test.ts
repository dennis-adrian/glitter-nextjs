import { describe, expect, it } from "vitest";

import type { ImportRowInput } from "./definitions";
import {
  parseAmount,
  parseImageUrl,
  parseStatus,
  parseStock,
  parseStore,
  parseVisible,
  resolveRowSlug,
  reviewRows,
  type ExistingProduct,
  type ImportContext,
} from "./rows";

const categories = [
  { id: 1, name: "Totebags", storeCategory: "merch" as const },
  { id: 2, name: "Papelería", storeCategory: "merch" as const },
  { id: 3, name: "Papelería", storeCategory: "supplies" as const },
  { id: 4, name: "Doble", storeCategory: "supplies" as const },
  { id: 5, name: "doble", storeCategory: "supplies" as const },
];

function existingProduct(
  overrides: Partial<ExistingProduct> = {},
): ExistingProduct {
  return {
    id: 10,
    name: "Totebag negra",
    slug: "totebag-negra",
    description: "Bolsa",
    price: 100,
    discount: 0,
    discountUnit: "percentage",
    unitCost: null,
    stock: 3,
    storeCategory: "merch",
    productCategoryId: null,
    status: "available",
    isVisible: true,
    hasVariants: false,
    imageCount: 0,
    ...overrides,
  };
}

function context(existing: ExistingProduct[] = []): ImportContext {
  return {
    categories,
    existing: new Map(existing.map((product) => [product.slug, product])),
  };
}

function row(values: ImportRowInput["values"], line = 2): ImportRowInput {
  return { line, values };
}

const defaults = { createHidden: true, updateExisting: false };

describe("parseAmount", () => {
  it.each([
    ["120", 120],
    ["120,50", 120.5],
    ["120.5", 120.5],
    ["Bs 1.200,50", 1200.5],
    ["1,200.50", 1200.5],
    ["1.234.567", 1234567],
    ["0", 0],
    ["Bs120", 120],
    ["35 Bs", 35],
    [",5", 0.5],
  ])("reads %s", (raw, value) => {
    expect(parseAmount(raw)).toEqual({ ok: true, value });
  });

  it.each(["abc", "12a", "1,2,3", "1.2.3", "12,34.56,7", ".", "--5", ""])(
    "refuses %s",
    (raw) => {
      expect(parseAmount(raw).ok).toBe(false);
    },
  );

  it("refuses a negative amount", () => {
    expect(parseAmount("-5")).toEqual({
      ok: false,
      reason: "no puede ser negativo",
    });
  });

  it("refuses to guess a lone separator before three digits", () => {
    const parsed = parseAmount("1.200");
    expect(parsed.ok).toBe(false);
    expect(parsed.ok ? "" : parsed.reason).toContain("ambiguo");
  });

  it("refuses more than two decimals", () => {
    expect(parseAmount("0,125").ok).toBe(false);
  });
});

describe("the smaller parsers", () => {
  it("takes a whole stock only", () => {
    expect(parseStock("12")).toEqual({ ok: true, value: 12 });
    expect(parseStock("12,0")).toEqual({ ok: true, value: 12 });
    expect(parseStock("1,5").ok).toBe(false);
    expect(parseStock("-1").ok).toBe(false);
  });

  it("reads the store section", () => {
    expect(parseStore("Tiendita")).toEqual({ ok: true, value: "merch" });
    expect(parseStore(" INSUMOS ")).toEqual({ ok: true, value: "supplies" });
    expect(parseStore("otra").ok).toBe(false);
  });

  it("reads the status and refuses presale, which needs a date", () => {
    expect(parseStatus("Disponible")).toEqual({ ok: true, value: "available" });
    expect(parseStatus("oferta")).toEqual({ ok: true, value: "sale" });
    expect(parseStatus("preventa").ok).toBe(false);
    expect(parseStatus("agotado").ok).toBe(false);
  });

  it("reads visible", () => {
    expect(parseVisible("Sí")).toEqual({ ok: true, value: true });
    expect(parseVisible("NO")).toEqual({ ok: true, value: false });
    expect(parseVisible("quizás").ok).toBe(false);
  });

  it("only takes http and https image addresses", () => {
    expect(parseImageUrl("https://ejemplo.com/a.jpg")).toBe(
      "https://ejemplo.com/a.jpg",
    );
    expect(parseImageUrl("http://ejemplo.com/a.jpg")).not.toBeNull();
    expect(parseImageUrl("ftp://ejemplo.com/a.jpg")).toBeNull();
    expect(parseImageUrl("javascript:alert(1)")).toBeNull();
    expect(parseImageUrl("file:///etc/passwd")).toBeNull();
    expect(parseImageUrl("https://user:pass@ejemplo.com/a.jpg")).toBeNull();
    expect(parseImageUrl("a.jpg")).toBeNull();
  });

  it("derives the slug from the name when the cell is empty", () => {
    expect(resolveRowSlug({ name: "Totebag Negra" })).toEqual({
      ok: true,
      value: "totebag-negra",
    });
    expect(resolveRowSlug({ name: "Tote", slug: "Mi Slug" })).toEqual({
      ok: true,
      value: "mi-slug",
    });
    expect(resolveRowSlug({ name: "!!!" }).ok).toBe(false);
  });
});

describe("reviewRows: new products", () => {
  it("plans a hidden simple product with the defaults", () => {
    const [entry] = reviewRows(
      [row({ name: " Pin gato ", price: "15" })],
      context(),
      defaults,
    );
    expect(entry.row.outcome).toBe("new");
    expect(entry.row.slug).toBe("pin-gato");
    expect(entry.plan).toEqual({
      kind: "create",
      slug: "pin-gato",
      values: {
        name: "Pin gato",
        description: null,
        price: 15,
        unitCost: null,
        stock: 0,
        storeCategory: "merch",
        productCategoryId: null,
        status: "available",
        isVisible: false,
      },
    });
  });

  it("lets the visible cell decide when products are not created hidden", () => {
    const visibility = (visible: string | undefined, createHidden: boolean) => {
      const [entry] = reviewRows(
        [row({ name: "Pin", price: "1", visible })],
        context(),
        { createHidden, updateExisting: false },
      );
      return entry.plan?.kind === "create" ? entry.plan.values.isVisible : null;
    };
    expect(visibility("sí", true)).toBe(false);
    expect(visibility("sí", false)).toBe(true);
    expect(visibility("no", false)).toBe(false);
    expect(visibility(undefined, false)).toBe(true);
  });

  it("matches the category inside the row's own store, ignoring case and accents", () => {
    const entries = reviewRows(
      [
        row({ name: "A", price: "1", category: "PAPELERIA" }, 2),
        row(
          {
            name: "B",
            price: "1",
            store: "insumos",
            category: "papelería",
          },
          3,
        ),
      ],
      context(),
      defaults,
    );
    expect(entries.map((entry) => entry.plan)).toMatchObject([
      { values: { storeCategory: "merch", productCategoryId: 2 } },
      { values: { storeCategory: "supplies", productCategoryId: 3 } },
    ]);
  });

  it.each([
    [{ price: "10" }, "Falta el nombre."],
    [{ name: "A" }, "Falta el precio."],
    [{ name: "A", price: "diez" }, "El precio no es un número."],
    [{ name: "A", price: "-1" }, "El precio no puede ser negativo."],
    [{ name: "A", price: "1", cost: "x" }, "El costo no es un número."],
    [
      { name: "A", price: "1", stock: "1,5" },
      "El stock tiene que ser un número entero.",
    ],
    [
      { name: "A", price: "1", store: "bazar" },
      "La tienda tiene que ser tiendita o insumos.",
    ],
    [
      { name: "A", price: "1", category: "Tazas" },
      "No existe la categoría «Tazas» en Tiendita.",
    ],
    [
      // Totebags exists, but in the other store.
      { name: "A", price: "1", store: "insumos", category: "Totebags" },
      "No existe la categoría «Totebags» en Insumos.",
    ],
    [
      { name: "A", price: "1", visible: "tal vez" },
      "Visible tiene que ser sí o no.",
    ],
    [
      { name: "A", price: "1", status: "agotado" },
      "El estado tiene que ser disponible u oferta.",
    ],
  ])("refuses %o", (values, message) => {
    const [entry] = reviewRows([row(values)], context(), defaults);
    expect(entry.row.outcome).toBe("error");
    expect(entry.row.errors).toContain(message);
    expect(entry.plan).toBeNull();
  });

  it("refuses a category name two categories share", () => {
    const [entry] = reviewRows(
      [
        row({
          name: "A",
          price: "1",
          store: "insumos",
          category: "Doble",
        }),
      ],
      context(),
      defaults,
    );
    expect(entry.row.errors[0]).toContain("más de una categoría");
  });

  it("reports every problem of a row at once", () => {
    const [entry] = reviewRows(
      [row({ name: "", price: "", stock: "x" })],
      context(),
      defaults,
    );
    expect(entry.row.errors).toEqual([
      "Falta el nombre.",
      "Falta el precio.",
      "El stock no es un número.",
    ]);
  });

  it("flags every row of a slug repeated inside the file", () => {
    const entries = reviewRows(
      [
        row({ name: "Pin gato", price: "1" }, 2),
        row({ name: "Otro", slug: "pin-gato", price: "1" }, 3),
        row({ name: "Único", price: "1" }, 4),
      ],
      context(),
      defaults,
    );
    expect(entries.map((entry) => entry.row.outcome)).toEqual([
      "error",
      "error",
      "new",
    ]);
    expect(entries[0].row.errors).toEqual([
      "El slug «pin-gato» se repite en las filas 2 y 3.",
    ]);
  });

  it("warns about an image address it cannot copy, without failing the row", () => {
    const [entry] = reviewRows(
      [row({ name: "A", price: "1", imageUrl: "ftp://x/a.jpg" })],
      context(),
      defaults,
    );
    expect(entry.row.outcome).toBe("new");
    expect(entry.row.warnings).toHaveLength(1);
    expect(entry.imageUrl).toBeNull();
  });

  it("copies imagen_url unless files were matched to the row", () => {
    const rows = [
      row({ name: "A", price: "1", imageUrl: "https://x.test/a.jpg" }),
    ];
    const [withUrl] = reviewRows(rows, context(), defaults);
    expect(withUrl.imageUrl).toBe("https://x.test/a.jpg");
    expect(withUrl.row.copiesImageUrl).toBe(true);

    const [withFiles] = reviewRows(
      rows,
      context(),
      defaults,
      new Map([["a", 2]]),
    );
    expect(withFiles.imageUrl).toBeNull();
    expect(withFiles.row.fileCount).toBe(2);
    expect(withFiles.row.warnings).toHaveLength(1);
  });
});

describe("reviewRows: existing slugs", () => {
  const update = { createHidden: true, updateExisting: true };

  it("is an error unless updating is on", () => {
    const [entry] = reviewRows(
      [row({ name: "Totebag negra", price: "120" })],
      context([existingProduct()]),
      defaults,
    );
    expect(entry.row.outcome).toBe("error");
    expect(entry.row.errors[0]).toContain("Ya existe un producto");
  });

  it("says what an update changes and patches only that", () => {
    const [entry] = reviewRows(
      [
        row({
          name: "Totebag negra",
          price: "120",
          stock: "10",
          category: "totebags",
          visible: "no",
        }),
      ],
      context([existingProduct()]),
      update,
    );
    expect(entry.row.outcome).toBe("update");
    expect(entry.row.changes).toEqual([
      "Precio: Bs100 → Bs120",
      "Stock: 3 → 10",
      "Categoría: sin categoría → Totebags",
      "Pasa a oculto",
    ]);
    expect(entry.plan).toEqual({
      kind: "update",
      productId: 10,
      slug: "totebag-negra",
      patch: {
        price: 120,
        stock: 10,
        productCategoryId: 1,
        isVisible: false,
      },
    });
  });

  it("keeps what the row leaves empty, and never hides an existing product", () => {
    const [entry] = reviewRows(
      [row({ name: "Totebag negra", price: "100", description: "" })],
      context([existingProduct({ unitCost: 40 })]),
      update,
    );
    expect(entry.row.outcome).toBe("unchanged");
    expect(entry.plan).toMatchObject({ kind: "update", patch: {} });
  });

  it("does not see a float32 price as a change", () => {
    const [entry] = reviewRows(
      [row({ name: "Totebag negra", price: "19,99" })],
      context([existingProduct({ price: Math.fround(19.99) })]),
      update,
    );
    expect(entry.row.outcome).toBe("unchanged");
  });

  it("does not move a product to the other store", () => {
    const [entry] = reviewRows(
      [row({ name: "Totebag negra", price: "100", store: "insumos" })],
      context([existingProduct()]),
      update,
    );
    expect(entry.row.outcome).toBe("error");
    expect(entry.row.errors[0]).toContain("no mueve productos");
  });

  it("looks the category up in the existing product's store", () => {
    const [entry] = reviewRows(
      [
        row({
          name: "Kraft",
          slug: "kraft",
          price: "5",
          category: "papeleria",
        }),
      ],
      context([
        existingProduct({
          id: 20,
          slug: "kraft",
          name: "Kraft",
          price: 5,
          storeCategory: "supplies",
        }),
      ]),
      update,
    );
    expect(entry.plan).toMatchObject({ patch: { productCategoryId: 3 } });
  });

  it("refuses a price the product's own discount would take to Bs0", () => {
    const discounted = existingProduct({
      price: 120,
      discount: 50,
      discountUnit: "amount",
    });
    const [entry] = reviewRows(
      [row({ name: "Totebag negra", price: "40" })],
      context([discounted]),
      update,
    );
    expect(entry.row.outcome).toBe("error");
    expect(entry.row.errors[0]).toContain("Bs0");
    expect(entry.plan).toBeNull();

    // A price the discount survives goes through.
    const [fine] = reviewRows(
      [row({ name: "Totebag negra", price: "90" })],
      context([discounted]),
      update,
    );
    expect(fine.row.outcome).toBe("update");
  });

  it("leaves the stock of a product with variants alone", () => {
    const [entry] = reviewRows(
      [row({ name: "Totebag negra", price: "100", stock: "50" })],
      context([existingProduct({ hasVariants: true })]),
      update,
    );
    expect(entry.row.outcome).toBe("unchanged");
    expect(entry.row.warnings[0]).toContain("variantes");
  });

  it("counts new photos as a change, and skips imagen_url when it has photos", () => {
    const rows = [
      row({
        name: "Totebag negra",
        price: "100",
        imageUrl: "https://x.test/a.jpg",
      }),
    ];
    const [files] = reviewRows(
      rows,
      context([existingProduct()]),
      update,
      new Map([["totebag-negra", 1]]),
    );
    expect(files.row.outcome).toBe("update");
    expect(files.row.changes).toEqual(["Suma 1 foto"]);
    expect(files.plan).toMatchObject({ patch: {} });

    const [hasPhotos] = reviewRows(
      rows,
      context([existingProduct({ imageCount: 2 })]),
      update,
    );
    expect(hasPhotos.row.outcome).toBe("unchanged");
    expect(hasPhotos.imageUrl).toBeNull();

    const [noPhotos] = reviewRows(rows, context([existingProduct()]), update);
    expect(noPhotos.row.changes).toEqual(["Suma la foto de imagen_url"]);
    expect(noPhotos.imageUrl).toBe("https://x.test/a.jpg");
  });
});
