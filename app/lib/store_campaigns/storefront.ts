import { storeCategoryPath } from "@/app/lib/merch/category-catalog";
import {
  CAMPAIGN_PARAM,
  campaignPath,
  type CampaignDetail,
} from "./definitions";
import { campaignEndsLabel } from "./labels";

/**
 * What the storefront shows of the running campaigns. Client-safe and pure.
 */

/** A banner ready to render, all serializable. */
export type CampaignSlide = {
  id: string;
  /** `CampaignBanner`'s props. */
  banner: CampaignSlideBanner;
};

export type CampaignSlideBanner = {
  eyebrow: string;
  title: string;
  subtitle: string | null;
  imageUrl: string | null;
  mobileImageUrl: string | null;
  textTone: "dark" | "light";
  backgroundColor: string | null;
  textColor: string | null;
  endsLabel: string;
  href: string;
  cta: string;
};

type VisibleProduct = { id: number; productCategoryId: number | null };
type VisibleCategory = { id: number; name: string; slug: string };

function toSlide(
  campaign: CampaignDetail,
  banner: CampaignDetail["banners"][number],
  href: string,
  cta: string,
): CampaignSlide {
  return {
    id: `campaign-${campaign.id}-${banner.id}`,
    banner: {
      eyebrow: campaign.name,
      title: banner.title,
      subtitle: banner.subtitle,
      imageUrl: banner.imageUrl,
      mobileImageUrl: banner.mobileImageUrl,
      textTone: banner.textTone,
      backgroundColor: banner.backgroundColor,
      textColor: banner.textColor,
      endsLabel: campaignEndsLabel(campaign.endsAt),
      href,
      cta,
    },
  };
}

/** The categories that have at least one of the campaign's visible products. */
function categoriesInCampaign(
  campaign: CampaignDetail,
  products: readonly VisibleProduct[],
): Set<number> {
  const members = new Set(campaign.productIds);
  const ids = new Set<number>();
  for (const product of products) {
    if (product.productCategoryId !== null && members.has(product.id))
      ids.add(product.productCategoryId);
  }
  return ids;
}

/**
 * The store home's campaign banners, in order: each campaign's own banner,
 * then its category banners. A category banner shows only while the category
 * is public and has a product in the campaign, so it never leads to a page
 * without offers.
 */
export function campaignHomeSlides(
  campaigns: readonly CampaignDetail[],
  categories: readonly VisibleCategory[],
  products: readonly VisibleProduct[],
): CampaignSlide[] {
  const slides: CampaignSlide[] = [];
  for (const campaign of campaigns) {
    const inCampaign = categoriesInCampaign(campaign, products);
    const main = campaign.banners.find(
      (banner) => banner.productCategoryId === null,
    );
    if (main)
      slides.push(
        toSlide(campaign, main, campaignPath(campaign.slug), "Ver ofertas"),
      );
    for (const category of categories) {
      const banner = campaign.banners.find(
        (item) => item.productCategoryId === category.id,
      );
      if (!banner || !inCampaign.has(category.id)) continue;
      slides.push(
        toSlide(
          campaign,
          banner,
          // Says which campaign sent the visitor, so the category page shows
          // this campaign's banner and not another's.
          `${storeCategoryPath("merch", category.slug)}?${CAMPAIGN_PARAM}=${encodeURIComponent(campaign.slug)}`,
          `Ver ${category.name}`,
        ),
      );
    }
  }
  return slides;
}

/**
 * The banner for a category's own page: the first running campaign that has
 * one for it and a product in it. It leads to the campaign's offers.
 *
 * `preferredSlug` is the campaign whose banner the visitor followed here. It
 * goes first while it still qualifies; a slug that is unknown, over or has
 * nothing in the category changes nothing.
 */
export function campaignCategorySlide(
  campaigns: readonly CampaignDetail[],
  categoryId: number,
  products: readonly VisibleProduct[],
  preferredSlug?: string | null,
): CampaignSlide | null {
  const ordered = preferredSlug
    ? [
        ...campaigns.filter((campaign) => campaign.slug === preferredSlug),
        ...campaigns.filter((campaign) => campaign.slug !== preferredSlug),
      ]
    : campaigns;
  for (const campaign of ordered) {
    const banner = campaign.banners.find(
      (item) => item.productCategoryId === categoryId,
    );
    if (!banner || !categoriesInCampaign(campaign, products).has(categoryId))
      continue;
    return toSlide(
      campaign,
      banner,
      campaignPath(campaign.slug),
      `Ver todas las ofertas de ${campaign.name}`,
    );
  }
  return null;
}
