import type { Metadata } from "next";
import { notFound } from "next/navigation";

import StoreSectionGate from "@/app/components/organisms/store/store-section-gate";
import StoreCampaignPage from "@/app/components/store/storefront/store-campaign-page";
import { campaignPath } from "@/app/lib/store_campaigns/definitions";
import { fetchActiveCampaigns } from "@/app/lib/store_campaigns/queries";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const campaign = (await fetchActiveCampaigns()).find(
    (item) => item.slug === slug,
  );
  if (!campaign) notFound();
  const title = `${campaign.name} | Merch Glitter`;
  const description =
    campaign.announcementText ||
    `Las ofertas de ${campaign.name} en la merch oficial de Glitter.`;
  // The canonical carries no filters: every filtered view is the same page.
  const url = campaignPath(campaign.slug);
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: "website" },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function MerchCampaignPage({ params }: Props) {
  const { slug } = await params;
  return (
    <StoreSectionGate section="merch">
      <StoreCampaignPage slug={slug} />
    </StoreSectionGate>
  );
}
