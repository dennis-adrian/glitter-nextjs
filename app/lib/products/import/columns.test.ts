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
    expect(recognizeHeader("NOMBRE")).toBe("nombre");
    expect(recognizeHeader("Categoría")).toBe("categoria");
    expect(recognizeHeader("Imagen URL")).toBe("imagen_url");
    expect(recognizeHeader("imagen-url")).toBe("imagen_url");
    expect(recognizeHeader("Precio (Bs)")).toBe("precio");
  });

  it("knows common synonyms", () => {
    expect(recognizeHeader("Producto")).toBe("nombre");
    expect(recognizeHeader("Cantidad")).toBe("stock");
    expect(recognizeHeader("Costo unitario")).toBe("costo");
    expect(recognizeHeader("Foto")).toBe("imagen_url");
  });

  it("answers null for a header it does not know", () => {
    expect(recognizeHeader("Proveedor")).toBeNull();
    expect(recognizeHeader("")).toBeNull();
  });
});

describe("recognizeHeaders", () => {
  it("gives a field to the first column that claims it", () => {
    expect(recognizeHeaders(["Nombre", "Producto", "Precio", "Notas"])).toEqual(
      ["nombre", null, "precio", null],
    );
  });
});

describe("assignColumn", () => {
  it("moves a field from the column that had it", () => {
    expect(assignColumn(["nombre", null, "precio"], 1, "nombre")).toEqual([
      null,
      "nombre",
      "precio",
    ]);
  });

  it("ignores a column without touching the others", () => {
    expect(assignColumn(["nombre", "precio"], 0, null)).toEqual([
      null,
      "precio",
    ]);
  });
});

describe("missingRequiredFields", () => {
  it("asks for nombre and precio", () => {
    expect(missingRequiredFields(["nombre", "stock"])).toEqual(["precio"]);
    expect(missingRequiredFields(["precio", "nombre"])).toEqual([]);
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
        ["nombre", null, "precio"],
      ),
    ).toEqual([
      { line: 2, values: { nombre: "Tote", precio: "120" } },
      { line: 5, values: { nombre: "Pin", precio: "" } },
    ]);
  });
});
