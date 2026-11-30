import { describe, expect, it } from "vitest";

import {
  resolveVitrinaContext,
  vitrinaContextHref,
  vitrinaContextKey,
  type VitrinaContext,
  type VitrinaContextGroup,
} from "./ordering-definitions";

const totes: VitrinaContext = {
  kind: "category",
  storeCategory: "merch",
  productCategoryId: 7,
};
const merchLoose: VitrinaContext = {
  kind: "category",
  storeCategory: "merch",
  productCategoryId: null,
};
const paper: VitrinaContext = {
  kind: "category",
  storeCategory: "supplies",
  productCategoryId: 9,
};
const suppliesLoose: VitrinaContext = {
  kind: "category",
  storeCategory: "supplies",
  productCategoryId: null,
};
const classics: VitrinaContext = { kind: "collection", collectionId: 3 };

const option = (context: VitrinaContext) => ({
  context,
  label: vitrinaContextKey(context),
  productCount: 0,
});
const groups: VitrinaContextGroup[] = [
  { label: "Tiendita", options: [option(totes), option(merchLoose)] },
  { label: "Insumos", options: [option(paper), option(suppliesLoose)] },
  { label: "Colecciones", options: [option(classics)] },
];

function fromHref(context: VitrinaContext) {
  const url = new URL(vitrinaContextHref(context), "https://example.test");
  return resolveVitrinaContext(Object.fromEntries(url.searchParams), groups);
}

describe("resolveVitrinaContext", () => {
  it("round-trips every context through its own link", () => {
    for (const context of [totes, merchLoose, paper, suppliesLoose, classics]) {
      expect(fromHref(context)).toEqual(context);
    }
  });

  it("finds a category by id alone, whatever its section", () => {
    expect(resolveVitrinaContext({ tipo: "9" }, groups)).toEqual(paper);
    expect(
      resolveVitrinaContext({ tipo: "9", category: "merch" }, groups),
    ).toEqual(paper);
  });

  it("falls back to the first context for anything it does not offer", () => {
    for (const params of [
      {},
      { tipo: "404" },
      { tipo: "abc" },
      { tipo: "-7" },
      { coleccion: "404" },
      { coleccion: ["x", "3"] },
      { category: "supplies" },
    ]) {
      expect(resolveVitrinaContext(params, groups)).toEqual(totes);
    }
    expect(
      resolveVitrinaContext({ tipo: "sin-categoria", category: "all" }, groups),
    ).toEqual(merchLoose);
  });

  it("has nothing to resolve without options", () => {
    expect(resolveVitrinaContext({}, [])).toBeNull();
  });
});
