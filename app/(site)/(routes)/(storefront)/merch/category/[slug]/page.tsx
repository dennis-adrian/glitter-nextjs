import type { Metadata } from "next";
import { notFound } from "next/navigation";

import StoreSectionGate from "@/app/components/organisms/store/store-section-gate";
import StoreCategoryPage from "@/app/components/store/storefront/store-category-page";
import { storeCategoryMetadata } from "@/app/lib/merch/category-metadata";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const metadata = await storeCategoryMetadata("merch", slug);
  if (!metadata) notFound();
  return metadata;
}

export default async function MerchCategoryPage({ params }: Props) {
  const { slug } = await params;
  return (
    <StoreSectionGate section="merch">
      <StoreCategoryPage section="merch" slug={slug} />
    </StoreSectionGate>
  );
}
