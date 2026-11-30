import { describe, expect, it } from "vitest";

import { productCategoryInputSchema } from "./schema";
import { slugifyProductCategoryName } from "./slug";

describe("slugifyProductCategoryName", () => {
  it.each([
    ["Totebags", "totebags"],
    ["Llaveros acrílicos", "llaveros-acrilicos"],
    ["  Pines & parches  ", "pines-parches"],
    ["3D y más", "d-y-mas"],
    ["¡Ñandú!", "nandu"],
    ["---", ""],
  ])("turns %j into %j", (name, slug) => {
    expect(slugifyProductCategoryName(name)).toBe(slug);
  });

  it("produces slugs the input schema accepts", () => {
    for (const name of ["Totebags", "Llaveros acrílicos", "3D y más"]) {
      const parsed = productCategoryInputSchema.safeParse({
        name,
        slug: slugifyProductCategoryName(name),
        storeCategory: "merch",
        isVisible: true,
      });
      expect(parsed.success).toBe(true);
    }
  });
});
