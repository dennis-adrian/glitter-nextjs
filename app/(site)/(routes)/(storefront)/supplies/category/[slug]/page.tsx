import type { Metadata } from "next";

import StoreSectionGate from "@/app/components/organisms/store/store-section-gate";
import StoreCategoryPage from "@/app/components/store/storefront/store-category-page";
import SuppliesAccess from "@/app/components/store/storefront/supplies-access";
import {
  STORE_SECTION_PATHS,
  storeCategoryPath,
} from "@/app/lib/merch/category-catalog";
import { storeCategoryMetadata } from "@/app/lib/merch/category-metadata";
import { getCurrentUserProfile } from "@/app/lib/users/helpers";

type Props = { params: Promise<{ slug: string }> };

const fallback: Metadata = { title: "Mercadito de Insumos" };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  // Insumos is for verified profiles: nobody else learns a category's name,
  // nor whether it exists. The page below decides between notice and 404.
  const profile = await getCurrentUserProfile();
  if (profile?.status !== "verified") return fallback;
  const { slug } = await params;
  return (await storeCategoryMetadata("supplies", slug)) ?? fallback;
}

export default async function SuppliesCategoryPage({ params }: Props) {
  const { slug } = await params;
  return (
    <SuppliesAccess
      returnTo={
        slug
          ? storeCategoryPath("supplies", slug)
          : STORE_SECTION_PATHS.supplies
      }
    >
      <StoreSectionGate section="supplies">
        <StoreCategoryPage section="supplies" slug={slug} />
      </StoreSectionGate>
    </SuppliesAccess>
  );
}
