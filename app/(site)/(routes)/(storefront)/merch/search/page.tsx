import type { Metadata } from "next";

import StoreSectionGate from "@/app/components/organisms/store/store-section-gate";
import StoreSearchPage from "@/app/components/store/storefront/store-search-page";

export const metadata: Metadata = {
  title: "Buscar en la tiendita | Glitter",
  description: "Buscá entre la merch oficial de Glitter.",
  // Every search is the same page with other words: nothing to index.
  robots: { index: false, follow: true },
};

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function MerchSearchPage({ searchParams }: Props) {
  const { q } = await searchParams;
  return (
    <StoreSectionGate section="merch">
      <StoreSearchPage query={typeof q === "string" ? q : ""} />
    </StoreSectionGate>
  );
}
