import { describe, expect, it } from "vitest";

import { productCategoryInputSchema } from "./schema";

const base = {
  name: "Totebags",
  slug: "totebags",
  storeCategory: "merch" as const,
  isVisible: true,
};

describe("productCategoryInputSchema imageUrl", () => {
  // What the `bannerImage` upload route hands back: `file.url` on the legacy
  // host, or the per-app host newer UploadThing responses use.
  it.each([
    "https://utfs.io/f/abc123-totebags.png",
    "https://qng8f4v9vd.ufs.sh/f/abc123-totebags.png",
  ])("accepts the uploader's URL %s", (imageUrl) => {
    const parsed = productCategoryInputSchema.safeParse({ ...base, imageUrl });
    expect(parsed.success).toBe(true);
    expect(parsed.data?.imageUrl).toBe(imageUrl);
  });

  it("keeps an empty or missing image as no image", () => {
    expect(productCategoryInputSchema.parse(base).imageUrl).toBe("");
    expect(
      productCategoryInputSchema.parse({ ...base, imageUrl: "  " }).imageUrl,
    ).toBe("");
  });

  it.each(["http://utfs.io/f/abc.png", "https://example.com/a.png"])(
    "rejects %s",
    (imageUrl) => {
      expect(
        productCategoryInputSchema.safeParse({ ...base, imageUrl }).success,
      ).toBe(false);
    },
  );
});
