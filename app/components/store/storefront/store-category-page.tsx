import { notFound } from "next/navigation";

import { ScreenTitle } from "@/app/components/navbar/screen-bar";
import CampaignBanner from "@/app/components/store/storefront/campaign-banner";
import CategoryCatalog from "@/app/components/store/storefront/category-catalog";
import { fetchMerchCollections } from "@/app/lib/merch/collections";
import { fetchPublicProductCategoryBySlug } from "@/app/lib/product_categories/queries";
import { fetchProducts } from "@/app/lib/products/queries";
import { getRentalEligibilityForCurrentUser } from "@/app/lib/rentals/eligibility";
import type { StoreCategory } from "@/app/lib/store/category";
import { fetchActiveCampaigns } from "@/app/lib/store_campaigns/queries";
import { campaignCategorySlide } from "@/app/lib/store_campaigns/storefront";

/**
 * A product category's page in either store section. Render it inside the
 * section's gate (and, for Insumos, its access check): this only loads.
 */
export default async function StoreCategoryPage({
  section,
  slug,
  campaignSlug,
}: {
  section: StoreCategory;
  slug: string;
  /** The campaign whose banner led here, when one did. */
  campaignSlug?: string | null;
}) {
  const category = await fetchPublicProductCategoryBySlug(section, slug);
  if (!category) notFound();
  const [products, collections, eligibility, campaigns] = await Promise.all([
    fetchProducts("default", { visibleOnly: true, storeCategory: section }),
    section === "merch" ? fetchMerchCollections() : [],
    getRentalEligibilityForCurrentUser().catch(() => null),
    // Campaigns are Tiendita's only.
    section === "merch" ? fetchActiveCampaigns() : [],
  ]);
  const slide = campaignCategorySlide(
    campaigns,
    category.id,
    products,
    campaignSlug,
  );
  return (
    <>
      <ScreenTitle title={category.name} />
      <CategoryCatalog
        section={section}
        category={{ name: category.name, slug: category.slug }}
        products={products.filter(
          (product) => product.productCategoryId === category.id,
        )}
        collections={collections}
        banner={slide ? <CampaignBanner {...slide.banner} /> : undefined}
        rentalEligible={eligibility?.eligible ?? false}
        rentalContexts={eligibility?.eligible ? eligibility.contexts : []}
      />
    </>
  );
}
