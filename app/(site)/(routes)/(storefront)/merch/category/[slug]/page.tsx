import type { Metadata } from "next";
import { notFound } from "next/navigation";

import StoreSectionGate from "@/app/components/organisms/store/store-section-gate";
import StoreCategoryPage from "@/app/components/store/storefront/store-category-page";
import { storeCategoryMetadata } from "@/app/lib/merch/category-metadata";
import { CAMPAIGN_PARAM } from "@/app/lib/store_campaigns/definitions";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const metadata = await storeCategoryMetadata("merch", slug);
  if (!metadata) notFound();
  return metadata;
}

export default async function MerchCategoryPage({
  params,
  searchParams,
}: Props) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const campaign = query[CAMPAIGN_PARAM];
  return (
    <StoreSectionGate section="merch">
      <StoreCategoryPage
        section="merch"
        slug={slug}
        campaignSlug={typeof campaign === "string" ? campaign : null}
      />
    </StoreSectionGate>
  );
}
