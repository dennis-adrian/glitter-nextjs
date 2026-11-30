import { describe, expect, it } from "vitest";

import {
  assignColumn,
  buildImportRows,
  missingRequiredFields,
  normalizeHeader,
  recognizeHeader,
  recognizeHeaders,
} from "./columns";

describe("recognizeHeader", () => {
  it("ignores case, accents, spaces and punctuation", () => {
    expect(normalizeHeader("  Descripción  ")).toBe("descripcion");
    expect(recognizeHeader("NOMBRE")).toBe("name");
    expect(recognizeHeader("Categoría")).toBe("category");
    expect(recognizeHeader("Imagen URL")).toBe("imageUrl");
    expect(recognizeHeader("imagen-url")).toBe("imageUrl");
    expect(recognizeHeader("Precio (Bs)")).toBe("price");
  });

  it("knows common synonyms", () => {
    expect(recognizeHeader("Producto")).toBe("name");
    expect(recognizeHeader("Cantidad")).toBe("stock");
    expect(recognizeHeader("Costo unitario")).toBe("cost");
    expect(recognizeHeader("Foto")).toBe("imageUrl");
  });

  it("answers null for a header it does not know", () => {
    expect(recognizeHeader("Proveedor")).toBeNull();
    expect(recognizeHeader("")).toBeNull();
  });
});

describe("recognizeHeaders", () => {
  it("gives a field to the first column that claims it", () => {
    expect(recognizeHeaders(["Nombre", "Producto", "Precio", "Notas"])).toEqual(
      ["name", null, "price", null],
    );
  });
});

describe("assignColumn", () => {
  it("moves a field from the column that had it", () => {
    expect(assignColumn(["name", null, "price"], 1, "name")).toEqual([
      null,
      "name",
      "price",
    ]);
  });

  it("ignores a column without touching the others", () => {
    expect(assignColumn(["name", "price"], 0, null)).toEqual([null, "price"]);
  });
});

describe("missingRequiredFields", () => {
  it("asks for nombre and precio", () => {
    expect(missingRequiredFields(["name", "stock"])).toEqual(["price"]);
    expect(missingRequiredFields(["price", "name"])).toEqual([]);
  });
});

describe("buildImportRows", () => {
  it("keys cells by field and leaves ignored columns out", () => {
    expect(
      buildImportRows(
        [
          ["Tote", "x", "120"],
          ["Pin", "y"],
        ],
        [2, 5],
        ["name", null, "price"],
      ),
    ).toEqual([
      { line: 2, values: { name: "Tote", price: "120" } },
      { line: 5, values: { name: "Pin", price: "" } },
    ]);
  });
});
