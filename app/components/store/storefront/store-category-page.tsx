import { notFound } from "next/navigation";

import { ScreenTitle } from "@/app/components/navbar/screen-bar";
import CategoryCatalog from "@/app/components/store/storefront/category-catalog";
import StoreCategoryBar from "@/app/components/store/storefront/store-category-bar";
import { fetchMerchCollections } from "@/app/lib/merch/collections";
import { fetchPublicProductCategoryBySlug } from "@/app/lib/product_categories/queries";
import { fetchProducts } from "@/app/lib/products/queries";
import { getRentalEligibilityForCurrentUser } from "@/app/lib/rentals/eligibility";
import type { StoreCategory } from "@/app/lib/store/category";

/**
 * A product category's page in either store section. Render it inside the
 * section's gate (and, for Insumos, its access check): this only loads.
 */
export default async function StoreCategoryPage({
  section,
  slug,
}: {
  section: StoreCategory;
  slug: string;
}) {
  const category = await fetchPublicProductCategoryBySlug(section, slug);
  if (!category) notFound();
  const [products, collections, eligibility] = await Promise.all([
    fetchProducts("default", { visibleOnly: true, storeCategory: section }),
    section === "merch" ? fetchMerchCollections() : [],
    getRentalEligibilityForCurrentUser().catch(() => null),
  ]);
  return (
    <>
      <ScreenTitle title={category.name} />
      <StoreCategoryBar section={section} currentSlug={category.slug} />
      <CategoryCatalog
        section={section}
        category={{ name: category.name, slug: category.slug }}
        products={products.filter(
          (product) => product.productCategoryId === category.id,
        )}
        collections={collections}
        rentalEligible={eligibility?.eligible ?? false}
        rentalContexts={eligibility?.eligible ? eligibility.contexts : []}
      />
    </>
  );
}
