import { describe, expect, it } from "vitest";

import { MIN_BANNER_CONTRAST, contrastRatio } from "./colors";
import { campaignPath, campaignStatus, isCampaignActive } from "./definitions";
import { discountsDuring } from "./discounts";
import { campaignEndsLabel } from "./labels";
import { campaignInputSchema } from "./schema";
import { campaignCategorySlide, campaignHomeSlides } from "./storefront";

const startsAt = new Date("2026-12-01T04:00:00Z");
const endsAt = new Date("2026-12-08T04:00:00Z");
const during = new Date("2026-12-03T12:00:00Z");

describe("campaign state", () => {
  const published = { startsAt, endsAt, isEnabled: true };

  it("runs from its start up to, not including, its end", () => {
    expect(isCampaignActive(published, new Date(startsAt.getTime() - 1))).toBe(
      false,
    );
    expect(isCampaignActive(published, startsAt)).toBe(true);
    expect(isCampaignActive(published, during)).toBe(true);
    expect(isCampaignActive(published, endsAt)).toBe(false);
  });

  it("never runs as a draft", () => {
    expect(isCampaignActive({ ...published, isEnabled: false }, during)).toBe(
      false,
    );
  });

  it("names each state", () => {
    const before = new Date("2026-11-20T00:00:00Z");
    expect(campaignStatus(published, before)).toBe("scheduled");
    expect(campaignStatus(published, during)).toBe("active");
    expect(campaignStatus(published, endsAt)).toBe("ended");
    expect(campaignStatus({ ...published, isEnabled: false }, during)).toBe(
      "draft",
    );
    // Over is over, published or not.
    expect(campaignStatus({ ...published, isEnabled: false }, endsAt)).toBe(
      "ended",
    );
  });

  it("builds its public path", () => {
    expect(campaignPath("cyber-week")).toBe("/merch/campaign/cyber-week");
  });
});

describe("campaignEndsLabel", () => {
  it("names the last day the campaign runs, without the hour", () => {
    // Midnight of the 8th in La Paz: it runs through the 7th.
    expect(campaignEndsLabel(endsAt)).toBe("Hasta el 7 de diciembre");
    // 23:59 of the 4th in La Paz.
    expect(campaignEndsLabel(new Date("2026-12-05T03:59:00Z"))).toBe(
      "Hasta el 4 de diciembre",
    );
  });
});

describe("contrastRatio", () => {
  it("measures black on white as 21 and a colour on itself as 1", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#ff3b5c", "#FF3B5C")).toBeCloseTo(1, 5);
  });

  it("lets white on the campaign pink through, and stops pale on pale", () => {
    expect(contrastRatio("#fb385c", "#ffffff")).toBeGreaterThan(
      MIN_BANNER_CONTRAST,
    );
    expect(contrastRatio("#ffd6dd", "#ffffff")).toBeLessThan(
      MIN_BANNER_CONTRAST,
    );
  });

  it("does not depend on the order", () => {
    expect(contrastRatio("#2a1158", "#ffffff")).toBe(
      contrastRatio("#ffffff", "#2a1158"),
    );
    expect(contrastRatio("#2a1158", "#ffffff")).toBeGreaterThan(4.5);
  });
});

describe("discountsDuring", () => {
  const campaign = { startsAt, endsAt };
  const product = (
    discount: number | null,
    from: Date | null = null,
    to: Date | null = null,
  ) => ({ discount, discountStartsAt: from, discountEndsAt: to });

  it("needs a discount", () => {
    expect(discountsDuring(product(null), campaign)).toBe(false);
    expect(discountsDuring(product(0), campaign)).toBe(false);
    expect(discountsDuring(product(20), campaign)).toBe(true);
  });

  it("needs the discount's window to overlap the campaign's", () => {
    expect(discountsDuring(product(20, startsAt, endsAt), campaign)).toBe(true);
    // Ends exactly when the campaign starts: both ends are exclusive.
    expect(discountsDuring(product(20, null, startsAt), campaign)).toBe(false);
    expect(discountsDuring(product(20, endsAt, null), campaign)).toBe(false);
    expect(discountsDuring(product(20, during, null), campaign)).toBe(true);
  });
});

describe("campaignInputSchema", () => {
  const valid = {
    name: "Cyber Week",
    slug: "cyber-week",
    startsAt: "2026-12-01T00:00",
    endsAt: "2026-12-08T00:00",
    isEnabled: true,
    announcementText: "",
    banners: [],
  };

  it("accepts a campaign", () => {
    expect(campaignInputSchema.safeParse(valid).success).toBe(true);
  });

  it("refuses an end that is not after the start", () => {
    const result = campaignInputSchema.safeParse({
      ...valid,
      endsAt: valid.startsAt,
    });
    expect(result.success).toBe(false);
  });

  it("refuses two banners for the same place", () => {
    const banner = { productCategoryId: null, title: "Ofertas" };
    const result = campaignInputSchema.safeParse({
      ...valid,
      banners: [banner, banner],
    });
    expect(result.success).toBe(false);
  });

  it("takes a banner's colours together or not at all", () => {
    const banner = { productCategoryId: null, title: "Ofertas" };
    const parse = (colors: object) =>
      campaignInputSchema.safeParse({
        ...valid,
        banners: [{ ...banner, ...colors }],
      }).success;
    expect(parse({ backgroundColor: "#ff3b5c", textColor: "#ffffff" })).toBe(
      true,
    );
    expect(parse({ backgroundColor: "#ff3b5c" })).toBe(false);
    expect(parse({ backgroundColor: "red", textColor: "#ffffff" })).toBe(false);
  });

  it("refuses a date that is not one", () => {
    expect(
      campaignInputSchema.safeParse({ ...valid, startsAt: "mañana" }).success,
    ).toBe(false);
  });
});

describe("campaign banners on the storefront", () => {
  const banner = (id: number, productCategoryId: number | null) => ({
    id,
    productCategoryId,
    title: `Banner ${id}`,
    subtitle: null,
    imageUrl: null,
    mobileImageUrl: null,
    textTone: "dark" as const,
    backgroundColor: null,
    textColor: null,
  });
  const campaign = {
    id: 1,
    name: "Cyber Week",
    slug: "cyber-week",
    startsAt,
    endsAt,
    isEnabled: true,
    announcementText: null,
    banners: [banner(1, null), banner(2, 10), banner(3, 20)],
    productIds: [100, 101],
  };
  const categories = [
    { id: 10, name: "Totebags", slug: "totebags" },
    { id: 20, name: "Stickers", slug: "stickers" },
  ];
  const products = [
    { id: 100, productCategoryId: 10 },
    { id: 101, productCategoryId: null },
    // In Stickers, but not in the campaign.
    { id: 102, productCategoryId: 20 },
  ];

  it("shows the campaign's banner, then its categories with offers", () => {
    const slides = campaignHomeSlides([campaign], categories, products);
    expect(slides.map((slide) => slide.banner.href)).toEqual([
      "/merch/campaign/cyber-week",
      "/merch/category/totebags?campaign=cyber-week",
    ]);
    expect(slides[1].banner.cta).toBe("Ver Totebags");
    expect(slides[0].banner.eyebrow).toBe("Cyber Week");
  });

  it("skips a category that is not public", () => {
    const slides = campaignHomeSlides([campaign], [categories[1]], products);
    expect(slides).toHaveLength(1);
  });

  it("shows the banner of the campaign that led to the category page", () => {
    const other = {
      ...campaign,
      id: 2,
      name: "Navidad",
      slug: "navidad",
      banners: [banner(9, 10)],
    };
    const both = [campaign, other];
    // With nothing to go by, the first running campaign's.
    expect(campaignCategorySlide(both, 10, products)?.banner.eyebrow).toBe(
      "Cyber Week",
    );
    expect(
      campaignCategorySlide(both, 10, products, "navidad")?.banner.eyebrow,
    ).toBe("Navidad");
    // A campaign that is not running, or has nothing in the category, is
    // not honoured.
    expect(
      campaignCategorySlide(both, 10, products, "ya-termino")?.banner.eyebrow,
    ).toBe("Cyber Week");
    const empty = { ...other, productIds: [] };
    expect(
      campaignCategorySlide([campaign, empty], 10, products, "navidad")?.banner
        .eyebrow,
    ).toBe("Cyber Week");
  });

  it("gives a category page its banner only while it has offers", () => {
    expect(campaignCategorySlide([campaign], 10, products)?.banner.href).toBe(
      "/merch/campaign/cyber-week",
    );
    expect(campaignCategorySlide([campaign], 20, products)).toBeNull();
    expect(campaignCategorySlide([campaign], 30, products)).toBeNull();
  });
});
