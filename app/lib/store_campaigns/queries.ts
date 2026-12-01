import "server-only";

import { and, asc, count, desc, eq, gt, inArray, lte } from "drizzle-orm";
import { cache } from "react";

import { db } from "@/db";
import {
  products,
  storeCampaignBanners,
  storeCampaignProducts,
  storeCampaigns,
} from "@/db/schema";
import type {
  Campaign,
  CampaignBanner,
  CampaignDetail,
  CampaignWithCount,
} from "./definitions";

const columns = {
  id: storeCampaigns.id,
  name: storeCampaigns.name,
  slug: storeCampaigns.slug,
  startsAt: storeCampaigns.startsAt,
  endsAt: storeCampaigns.endsAt,
  isEnabled: storeCampaigns.isEnabled,
  announcementText: storeCampaigns.announcementText,
};

async function withDetails(campaigns: Campaign[]): Promise<CampaignDetail[]> {
  if (campaigns.length === 0) return [];
  const ids = campaigns.map((campaign) => campaign.id);
  const [banners, members] = await Promise.all([
    db
      .select({
        campaignId: storeCampaignBanners.campaignId,
        id: storeCampaignBanners.id,
        productCategoryId: storeCampaignBanners.productCategoryId,
        title: storeCampaignBanners.title,
        subtitle: storeCampaignBanners.subtitle,
        imageUrl: storeCampaignBanners.imageUrl,
        mobileImageUrl: storeCampaignBanners.mobileImageUrl,
        textTone: storeCampaignBanners.textTone,
        backgroundColor: storeCampaignBanners.backgroundColor,
        textColor: storeCampaignBanners.textColor,
      })
      .from(storeCampaignBanners)
      .where(inArray(storeCampaignBanners.campaignId, ids))
      .orderBy(asc(storeCampaignBanners.id)),
    db
      .select({
        campaignId: storeCampaignProducts.campaignId,
        productId: storeCampaignProducts.productId,
      })
      .from(storeCampaignProducts)
      .where(inArray(storeCampaignProducts.campaignId, ids)),
  ]);
  return campaigns.map((campaign) => ({
    ...campaign,
    banners: banners
      .filter((banner) => banner.campaignId === campaign.id)
      .map(
        (banner): CampaignBanner => ({
          id: banner.id,
          productCategoryId: banner.productCategoryId,
          title: banner.title,
          subtitle: banner.subtitle,
          imageUrl: banner.imageUrl,
          mobileImageUrl: banner.mobileImageUrl,
          textTone: banner.textTone,
          backgroundColor: banner.backgroundColor,
          textColor: banner.textColor,
        }),
      ),
    productIds: members
      .filter((member) => member.campaignId === campaign.id)
      .map((member) => member.productId),
  }));
}

/** Every campaign for the admin, newest window first. */
export async function fetchCampaigns(): Promise<CampaignWithCount[]> {
  return db
    .select({ ...columns, productCount: count(products.id) })
    .from(storeCampaigns)
    .leftJoin(
      storeCampaignProducts,
      eq(storeCampaignProducts.campaignId, storeCampaigns.id),
    )
    .leftJoin(products, eq(products.id, storeCampaignProducts.productId))
    .groupBy(storeCampaigns.id)
    .orderBy(desc(storeCampaigns.startsAt), desc(storeCampaigns.id));
}

export async function fetchCampaignById(
  id: number,
): Promise<CampaignDetail | null> {
  const rows = await db
    .select(columns)
    .from(storeCampaigns)
    .where(eq(storeCampaigns.id, id));
  const [campaign] = await withDetails(rows);
  return campaign ?? null;
}

/** The campaigns running at `now`, the one that started last first. */
export async function fetchActiveCampaignsAt(
  now: Date,
): Promise<CampaignDetail[]> {
  const rows = await db
    .select(columns)
    .from(storeCampaigns)
    .where(
      and(
        eq(storeCampaigns.isEnabled, true),
        lte(storeCampaigns.startsAt, now),
        gt(storeCampaigns.endsAt, now),
      ),
    )
    .orderBy(desc(storeCampaigns.startsAt), desc(storeCampaigns.id));
  return withDetails(rows);
}

/**
 * The campaigns running now. Cached for the request: the store header and
 * the page under it both ask.
 *
 * A campaign only dresses the store. If they cannot be read, the store shows
 * without them rather than not at all: the header is in every storefront
 * page's layout, so a failure here would take the whole store down.
 */
export const fetchActiveCampaigns = cache(
  async (): Promise<CampaignDetail[]> => {
    try {
      return await fetchActiveCampaignsAt(new Date());
    } catch (error) {
      console.error("[fetchActiveCampaigns]", error);
      return [];
    }
  },
);
