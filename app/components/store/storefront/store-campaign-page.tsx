import { notFound } from "next/navigation";

import { ScreenTitle } from "@/app/components/navbar/screen-bar";
import CampaignBanner from "@/app/components/store/storefront/campaign-banner";
import CategoryCatalog from "@/app/components/store/storefront/category-catalog";
import { fetchMerchCollections } from "@/app/lib/merch/collections";
import { fetchProducts } from "@/app/lib/products/queries";
import { getRentalEligibilityForCurrentUser } from "@/app/lib/rentals/eligibility";
import { campaignPath } from "@/app/lib/store_campaigns/definitions";
import { campaignEndsLabel } from "@/app/lib/store_campaigns/labels";
import { fetchActiveCampaigns } from "@/app/lib/store_campaigns/queries";

/**
 * A running campaign's offers: the Tiendita products that joined it. Render
 * it inside the section's gate. A campaign that is a draft, has not started
 * or is over has no page.
 */
export default async function StoreCampaignPage({ slug }: { slug: string }) {
  const campaign = (await fetchActiveCampaigns()).find(
    (item) => item.slug === slug,
  );
  if (!campaign) notFound();
  const [products, collections, eligibility] = await Promise.all([
    fetchProducts("default", { visibleOnly: true, storeCategory: "merch" }),
    fetchMerchCollections(),
    getRentalEligibilityForCurrentUser().catch(() => null),
  ]);
  const members = new Set(campaign.productIds);
  const main = campaign.banners.find(
    (banner) => banner.productCategoryId === null,
  );
  const endsLabel = campaignEndsLabel(campaign.endsAt);

  return (
    <>
      <ScreenTitle title={campaign.name} />
      <CategoryCatalog
        section="merch"
        category={{ name: campaign.name, slug: campaign.slug }}
        basePath={campaignPath(campaign.slug)}
        emptyTitle="Las ofertas de esta campaña todavía no están cargadas"
        banner={
          main ? (
            <CampaignBanner
              eyebrow={campaign.name}
              title={main.title}
              subtitle={main.subtitle}
              imageUrl={main.imageUrl}
              mobileImageUrl={main.mobileImageUrl}
              textTone={main.textTone}
              backgroundColor={main.backgroundColor}
              textColor={main.textColor}
              endsLabel={endsLabel}
            />
          ) : (
            <p className="break-words text-sm text-muted-foreground">
              {endsLabel}
            </p>
          )
        }
        products={products.filter((product) => members.has(product.id))}
        collections={collections}
        rentalEligible={eligibility?.eligible ?? false}
        rentalContexts={eligibility?.eligible ? eligibility.contexts : []}
      />
    </>
  );
}
