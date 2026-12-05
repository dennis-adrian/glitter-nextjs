import MerchStorefront from "@/app/components/organisms/store/merch-storefront";
import StoreSectionGate from "@/app/components/organisms/store/store-section-gate";
import { fetchProducts } from "@/app/lib/products/queries";
import { fetchMerchCollections } from "@/app/lib/merch/collections";
import { fetchPublicBundles } from "@/app/lib/merch/bundles";
import { getRentalEligibilityForCurrentUser } from "@/app/lib/rentals/eligibility";
import { notFound, redirect } from "next/navigation";
import { merchCollectionPath, storeSearchPath } from "@/app/lib/merch/paths";
import { fetchPublicProductCategories } from "@/app/lib/product_categories/queries";
import { fetchActiveCampaigns } from "@/app/lib/store_campaigns/queries";
import { campaignHomeSlides } from "@/app/lib/store_campaigns/storefront";

export const metadata = {
  title: "Merch y colecciones | Glitter",
  description:
    "Explorá la merch oficial de Glitter: todos nuestros festivales y ediciones especiales.",
};

type SearchParams = Record<string, string | string[] | undefined>;

async function MerchCatalog({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  if (params.collection) {
    const key = Array.isArray(params.collection)
      ? params.collection[0]
      : params.collection;
    const collections = await fetchMerchCollections();
    const collection = collections.find(
      (item) => item.slug === key || String(item.id) === key,
    );
    if (!collection) notFound();
    const filters = new URLSearchParams();
    for (const key of ["q", "sort", "available"]) {
      const value = params[key];
      if (typeof value === "string" && value) filters.set(key, value);
    }
    redirect(
      `${merchCollectionPath(collection.slug)}${filters.size ? `?${filters}` : ""}`,
    );
  }
  // The search has a page of its own; links to the old one still land there.
  if (typeof params.q === "string" && params.q.trim())
    redirect(storeSearchPath(params.q));
  const [products, collections, bundles, eligibility, campaigns, categories] =
    await Promise.all([
      fetchProducts("default", { visibleOnly: true, storeCategory: "merch" }),
      fetchMerchCollections(),
      fetchPublicBundles(),
      getRentalEligibilityForCurrentUser().catch(() => null),
      fetchActiveCampaigns(),
      fetchPublicProductCategories("merch"),
    ]);
  return (
    <MerchStorefront
      products={products}
      collections={collections}
      campaignSlides={campaignHomeSlides(campaigns, categories, products)}
      bundles={bundles}
      rentalEligible={eligibility?.eligible ?? false}
      rentalContexts={eligibility?.eligible ? eligibility.contexts : []}
    />
  );
}

export default function MerchPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return (
    <StoreSectionGate section="merch">
      <MerchCatalog searchParams={searchParams} />
    </StoreSectionGate>
  );
}
