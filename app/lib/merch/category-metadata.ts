import "server-only";

import type { Metadata } from "next";

import { fetchPublicProductCategoryBySlug } from "@/app/lib/product_categories/queries";
import type { StoreCategory } from "@/app/lib/store/category";
import { storeCategoryPath } from "./category-catalog";

const SECTION_NAMES: Record<StoreCategory, string> = {
  merch: "Merch Glitter",
  supplies: "Mercadito de Insumos",
};

/**
 * Title, description and canonical of a category page, or `null` when the
 * category is not public. No share image is listed: the inherited
 * `opengraph-image` is served under a hashed name, and a hand-written URL
 * would point crawlers at nothing.
 */
export async function storeCategoryMetadata(
  section: StoreCategory,
  slug: string,
): Promise<Metadata | null> {
  const category = await fetchPublicProductCategoryBySlug(section, slug);
  if (!category) return null;
  const title = `${category.name} | ${SECTION_NAMES[section]}`;
  const description =
    section === "merch"
      ? `Explorá ${category.name} en la merch oficial de Glitter.`
      : `Explorá ${category.name} en el Mercadito de Insumos de Glitter.`;
  // The canonical carries no filters: every filtered view is the same page.
  const url = storeCategoryPath(section, category.slug);
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: "website" },
    twitter: { card: "summary_large_image", title, description },
  };
}
