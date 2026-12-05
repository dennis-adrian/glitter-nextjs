import { describe, expect, it } from "vitest";

import {
  resolveShowcaseContext,
  showcaseContextHref,
  showcaseContextKey,
  type ShowcaseContext,
  type ShowcaseContextGroup,
} from "./ordering-definitions";

const totes: ShowcaseContext = {
  kind: "category",
  storeCategory: "merch",
  productCategoryId: 7,
};
const merchLoose: ShowcaseContext = {
  kind: "category",
  storeCategory: "merch",
  productCategoryId: null,
};
const paper: ShowcaseContext = {
  kind: "category",
  storeCategory: "supplies",
  productCategoryId: 9,
};
const suppliesLoose: ShowcaseContext = {
  kind: "category",
  storeCategory: "supplies",
  productCategoryId: null,
};
const classics: ShowcaseContext = { kind: "collection", collectionId: 3 };

const option = (context: ShowcaseContext) => ({
  context,
  label: showcaseContextKey(context),
  productCount: 0,
});
const groups: ShowcaseContextGroup[] = [
  { label: "Tiendita", options: [option(totes), option(merchLoose)] },
  { label: "Insumos", options: [option(paper), option(suppliesLoose)] },
  { label: "Colecciones", options: [option(classics)] },
];

function fromHref(context: ShowcaseContext) {
  const url = new URL(showcaseContextHref(context), "https://example.test");
  return resolveShowcaseContext(Object.fromEntries(url.searchParams), groups);
}

describe("resolveShowcaseContext", () => {
  it("round-trips every context through its own link", () => {
    for (const context of [totes, merchLoose, paper, suppliesLoose, classics]) {
      expect(fromHref(context)).toEqual(context);
    }
  });

  it("finds a category by id alone, whatever its section", () => {
    expect(resolveShowcaseContext({ tipo: "9" }, groups)).toEqual(paper);
    expect(
      resolveShowcaseContext({ tipo: "9", category: "merch" }, groups),
    ).toEqual(paper);
  });

  it("falls back to the first context for anything it does not offer", () => {
    for (const params of [
      {},
      { tipo: "404" },
      { tipo: "abc" },
      { tipo: "-7" },
      { collection: "404" },
      { collection: ["x", "3"] },
      { category: "supplies" },
    ]) {
      expect(resolveShowcaseContext(params, groups)).toEqual(totes);
    }
    expect(
      resolveShowcaseContext(
        { tipo: "uncategorized", category: "all" },
        groups,
      ),
    ).toEqual(merchLoose);
  });

  it("has nothing to resolve without options", () => {
    expect(resolveShowcaseContext({}, [])).toBeNull();
  });
});
