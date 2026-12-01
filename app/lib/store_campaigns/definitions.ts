/**
 * A sale season on the Tiendita storefront (Cyber Week). Client-safe: never
 * import `db/schema` here.
 *
 * A campaign is presentation only. It names a window, announces it, shows
 * banners and lists the products that joined it by hand. Prices and discounts
 * stay on the products.
 */
export type CampaignTextTone = "dark" | "light";

export type CampaignBanner = {
  id: number;
  /** The category it promotes; null is the campaign's own banner. */
  productCategoryId: number | null;
  title: string;
  subtitle: string | null;
  imageUrl: string | null;
  /** Artwork for a phone's 3:2 slot. Without it the image is cropped. */
  mobileImageUrl: string | null;
  textTone: CampaignTextTone;
  /** "#rrggbb". Set together with `textColor`, or both null. */
  backgroundColor: string | null;
  textColor: string | null;
};

export type Campaign = {
  id: number;
  name: string;
  slug: string;
  startsAt: Date;
  /** Exclusive. */
  endsAt: Date;
  isEnabled: boolean;
  announcementText: string | null;
};

export type CampaignWithCount = Campaign & { productCount: number };

export type CampaignDetail = Campaign & {
  banners: CampaignBanner[];
  productIds: number[];
};

export type CampaignStatus = "draft" | "scheduled" | "active" | "ended";

export const CAMPAIGN_STATUS_LABELS: Record<CampaignStatus, string> = {
  draft: "Borrador",
  scheduled: "Programada",
  active: "Activa",
  ended: "Terminada",
};

type Window = Pick<Campaign, "startsAt" | "endsAt" | "isEnabled">;

/** Running right now: published, started and not yet over. */
export function isCampaignActive(campaign: Window, now: Date): boolean {
  return (
    campaign.isEnabled &&
    campaign.startsAt.getTime() <= now.getTime() &&
    now.getTime() < campaign.endsAt.getTime()
  );
}

export function campaignStatus(campaign: Window, now: Date): CampaignStatus {
  if (now.getTime() >= campaign.endsAt.getTime()) return "ended";
  if (!campaign.isEnabled) return "draft";
  return campaign.startsAt.getTime() <= now.getTime() ? "active" : "scheduled";
}

export function campaignPath(slug: string) {
  return `/merch/campaign/${encodeURIComponent(slug)}`;
}

/**
 * On a category page: the campaign whose banner brought the visitor there,
 * so the page shows that campaign's banner when several run at once.
 */
export const CAMPAIGN_PARAM = "campaign";

export const MAX_CAMPAIGN_BANNERS = 50;
