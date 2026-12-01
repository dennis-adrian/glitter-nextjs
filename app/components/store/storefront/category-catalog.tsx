"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ShoppingBag } from "lucide-react";

import StoreItemCard from "@/app/components/molecules/store-item-card";
import PageBreadcrumbs from "@/app/components/navbar/page-breadcrumbs";
import ActiveFilterChips, {
  type FilterChip,
} from "@/app/components/store/storefront/active-filter-chips";
import CatalogSortSelect from "@/app/components/store/storefront/catalog-sort-select";
import CategoryFilterSheet from "@/app/components/store/storefront/category-filter-sheet";
import CategoryFilters from "@/app/components/store/storefront/category-filters";
import { buttonVariants } from "@/app/components/ui/button";
import {
  CATEGORY_TOGGLES,
  CATEGORY_TOGGLE_LABELS,
  STORE_SECTION_PATHS,
  categoryFacets,
  categoryFilterUrl,
  filterCategoryCatalog,
  hasActiveCategoryFilters,
  parseCategoryFilters,
  productCountLabel,
  storeCategoryPath,
  type CategoryFilters as Filters,
} from "@/app/lib/merch/category-catalog";
import type { MerchCollection } from "@/app/lib/merch/definitions";
import type { BaseProductWithImages } from "@/app/lib/products/definitions";
import type { RentalEligibilityContext } from "@/app/lib/rentals/types";
import type { StoreCategory } from "@/app/lib/store/category";
import { CAMPAIGN_PARAM } from "@/app/lib/store_campaigns/definitions";

export type CategoryCatalogProps = {
  section: StoreCategory;
  category: { name: string; slug: string };
  /** The category's visible products. */
  products: BaseProductWithImages[];
  /** Merch collections; Insumos has none. */
  collections?: MerchCollection[];
  rentalEligible?: boolean;
  rentalContexts?: RentalEligibilityContext[];
  /** The page's own path, when it is not the category's (a campaign). */
  basePath?: string;
  /** A campaign banner, between the breadcrumbs and the title. */
  banner?: React.ReactNode;
  emptyTitle?: string;
  /** The page's heading, when it is not the category's name (a search). */
  title?: string;
  /** Under `emptyTitle`, what to try next. */
  emptyDescription?: string;
  /**
   * An address parameter that says what the page lists and so stays while
   * the visitor filters: the campaign that led here, a search's words.
   */
  keepParam?: string;
  /** "Destacados" keeps the order the products came in (a search's). */
  givenOrder?: boolean;
};

/**
 * A product category's page: its products, filters and order. A campaign's
 * page is the same list under another path.
 */
export default function CategoryCatalog({
  section,
  category,
  products,
  collections = [],
  rentalEligible,
  rentalContexts,
  basePath: pagePath,
  banner,
  emptyTitle = "Todavía no hay productos en esta categoría",
  title,
  emptyDescription,
  keepParam = CAMPAIGN_PARAM,
  givenOrder = false,
}: CategoryCatalogProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const filters = parseCategoryFilters(searchParams);
  const basePath = pagePath ?? storeCategoryPath(section, category.slug);
  // The campaign that led here stays in the address while the visitor
  // filters, so its banner does not swap for another's under them. A
  // search's words stay for the same reason.
  const kept = searchParams.get(keepParam);
  const keepCampaign = (href: string) =>
    kept
      ? `${href}${href.includes("?") ? "&" : "?"}${keepParam}=${encodeURIComponent(kept)}`
      : href;
  const filtered = filterCategoryCatalog(products, collections, filters, {
    givenOrder,
  });
  const facets = categoryFacets(products, collections, filters);
  const url = (changes: Partial<Filters>) =>
    keepCampaign(categoryFilterUrl(basePath, { ...filters, ...changes }));
  const change = (changes: Partial<Filters>) =>
    router.push(url(changes), { scroll: false });

  const chips: FilterChip[] = [];
  if (filters.collection) {
    chips.push({
      key: "collection",
      label:
        collections.find((item) => item.slug === filters.collection)?.name ??
        "Colección no disponible",
      href: url({ collection: "" }),
    });
  }
  for (const toggle of CATEGORY_TOGGLES) {
    if (filters[toggle]) {
      chips.push({
        key: toggle,
        label: CATEGORY_TOGGLE_LABELS[toggle],
        href: url({ [toggle]: false }),
      });
    }
  }
  // Clearing the filters keeps the order: it is not one of them.
  const clearHref = keepCampaign(
    categoryFilterUrl(basePath, {
      collection: "",
      sale: false,
      available: false,
      presale: false,
      sort: filters.sort,
    }),
  );
  const filtering = hasActiveCategoryFilters(filters);

  return (
    <div className="mx-auto max-w-7xl px-4 pb-16 pt-5 sm:px-6 lg:px-8">
      <PageBreadcrumbs className="mb-5" current={category.name} />
      {banner ? <div className="mb-6">{banner}</div> : null}
      <h1 className="break-words font-display text-3xl sm:text-4xl">
        {title ?? category.name}
      </h1>

      {products.length === 0 ? (
        <div className="flex flex-col items-center py-16 text-center">
          <ShoppingBag
            className="mb-4 size-8 text-muted-foreground"
            aria-hidden="true"
          />
          <h2 className="break-words font-display text-2xl">{emptyTitle}</h2>
          {emptyDescription ? (
            <p className="mt-2 max-w-md text-sm text-muted-foreground">
              {emptyDescription}
            </p>
          ) : null}
          <Link
            href={STORE_SECTION_PATHS[section]}
            className={buttonVariants({ className: "mt-5" })}
          >
            Ver toda la tienda
          </Link>
        </div>
      ) : (
        <div className="mt-6 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10">
          <aside aria-label="Filtros" className="hidden lg:block">
            <CategoryFilters
              idPrefix="sidebar"
              filters={filters}
              facets={facets}
              onChange={change}
            />
          </aside>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-y py-3">
              <p aria-live="polite" className="text-sm text-muted-foreground">
                {productCountLabel(filtered.length)}
              </p>
              <div className="flex min-w-0 flex-wrap items-center gap-3">
                <CategoryFilterSheet
                  filters={filters}
                  facets={facets}
                  activeCount={chips.length}
                  resultCount={filtered.length}
                  onChange={change}
                />
                <CatalogSortSelect
                  value={filters.sort}
                  onChange={(sort) => change({ sort })}
                />
              </div>
            </div>
            {filtering && (
              <div className="pt-4">
                <ActiveFilterChips chips={chips} clearHref={clearHref} />
              </div>
            )}
            {filtered.length > 0 ? (
              <div className="grid grid-cols-2 items-start gap-x-4 gap-y-8 pt-7 sm:gap-x-6 md:grid-cols-3 xl:grid-cols-4">
                {filtered.map((product) => (
                  <StoreItemCard
                    key={product.id}
                    product={product}
                    rentalEligible={rentalEligible}
                    rentalContexts={rentalContexts}
                    presentation={section === "merch" ? "merch" : "default"}
                    returnTo={url({})}
                  />
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center py-16 text-center">
                <ShoppingBag
                  className="mb-4 size-8 text-muted-foreground"
                  aria-hidden="true"
                />
                <h2 className="font-display text-2xl">
                  No hay productos con esos filtros
                </h2>
                <p className="mt-2 max-w-md text-sm text-muted-foreground">
                  Probá quitando alguno para ver más productos.
                </p>
                <Link
                  href={clearHref}
                  scroll={false}
                  className={buttonVariants({ className: "mt-5" })}
                >
                  Quitar filtros
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
