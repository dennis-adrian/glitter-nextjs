import { connection } from "next/server";

import CategoryBar from "@/app/components/store/storefront/category-bar";
import { fetchPublicProductCategories } from "@/app/lib/product_categories/queries";
import type { StoreCategory } from "@/app/lib/store/category";
import { fetchActiveCampaigns } from "@/app/lib/store_campaigns/queries";
import { resolveSectionClosure } from "@/app/lib/store_settings/closure";
import { getCurrentUserProfile } from "@/app/lib/users/helpers";

/**
 * The category bar of a store section, for the store's shared header: it
 * stays in place while the pages under it change, and sticks with the header
 * on scroll.
 *
 * The header renders outside the pages' own gates, so the bar applies them
 * itself. It shows nothing while the section is closed, nothing in Insumos
 * to anyone but a verified profile, and nothing while the section has no
 * category or campaign to offer, so a store without them looks as it always
 * did.
 */
export default async function StoreCategoryBar({
  section,
}: {
  section: StoreCategory;
}) {
  // The closure depends on the current time.
  await connection();

  if ((await resolveSectionClosure(section)).closed) return null;
  if (section === "supplies") {
    const profile = await getCurrentUserProfile();
    if (profile?.status !== "verified") return null;
  }

  // Campaigns are Tiendita's only.
  const [categories, campaigns] = await Promise.all([
    fetchPublicProductCategories(section),
    section === "merch" ? fetchActiveCampaigns() : [],
  ]);
  if (categories.length === 0 && campaigns.length === 0) return null;
  return (
    <CategoryBar
      section={section}
      categories={categories.map(({ slug, name }) => ({ slug, name }))}
      campaigns={campaigns.map(({ slug, name }) => ({ slug, name }))}
    />
  );
}
