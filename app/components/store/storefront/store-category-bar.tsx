import CategoryBar from "@/app/components/store/storefront/category-bar";
import { fetchPublicProductCategories } from "@/app/lib/product_categories/queries";
import type { StoreCategory } from "@/app/lib/store/category";

/**
 * The category bar of a store section. Renders nothing while the section has
 * no category to offer, so a store without categories looks as it always did.
 */
export default async function StoreCategoryBar({
  section,
  currentSlug = null,
}: {
  section: StoreCategory;
  currentSlug?: string | null;
}) {
  const categories = await fetchPublicProductCategories(section);
  if (categories.length === 0) return null;
  return (
    <CategoryBar
      section={section}
      currentSlug={currentSlug}
      categories={categories.map(({ slug, name }) => ({ slug, name }))}
    />
  );
}
