import { Search } from "lucide-react";

import { ScreenTitle } from "@/app/components/navbar/screen-bar";
import CategoryCatalog from "@/app/components/store/storefront/category-catalog";
import StoreSearchTyping from "@/app/components/store/storefront/store-search-typing";
import { fetchMerchCollections } from "@/app/lib/merch/collections";
import { STORE_SEARCH_PATH } from "@/app/lib/merch/paths";
import {
  searchStoreProducts,
  toStoreSearchProduct,
} from "@/app/lib/merch/store-search";
import { fetchProducts } from "@/app/lib/products/queries";
import { getRentalEligibilityForCurrentUser } from "@/app/lib/rentals/eligibility";

/** Longer than any product name: past it there is nothing to match. */
const MAX_QUERY_LENGTH = 200;

/**
 * The Tiendita's search, as a page: what was looked for, how many products
 * answer and the products themselves, with the catalog's filters and order.
 * On a phone it is also where the search is typed. Render it inside the
 * section's gate.
 */
export default async function StoreSearchPage({
  query: raw,
}: {
  query: string;
}) {
  const query = raw.trim().slice(0, MAX_QUERY_LENGTH);
  const [products, collections, eligibility] = await Promise.all([
    fetchProducts("default", { visibleOnly: true, storeCategory: "merch" }),
    fetchMerchCollections(),
    getRentalEligibilityForCurrentUser().catch(() => null),
  ]);
  const searchable = products.map(toStoreSearchProduct);
  // Best matches first, by the same rule as the suggestions.
  const byId = new Map(products.map((product) => [product.id, product]));
  const found = searchStoreProducts(
    searchable,
    query,
    Infinity,
  ).results.flatMap((match) => byId.get(match.id) ?? []);

  return (
    <>
      <ScreenTitle title="Buscar" />
      <StoreSearchTyping products={searchable} query={query}>
        {query ? (
          <CategoryCatalog
            section="merch"
            category={{ name: "Buscar", slug: "search" }}
            title={`Resultados para «${query}»`}
            basePath={STORE_SEARCH_PATH}
            keepParam="q"
            givenOrder
            emptyTitle={`No encontramos productos para «${query}»`}
            emptyDescription="Revisá cómo está escrito o probá con otra palabra."
            products={found}
            collections={collections}
            rentalEligible={eligibility?.eligible ?? false}
            rentalContexts={eligibility?.eligible ? eligibility.contexts : []}
          />
        ) : (
          <div className="mx-auto flex max-w-7xl flex-col items-center px-4 py-16 text-center sm:px-6 lg:px-8">
            <Search
              className="mb-4 size-8 text-muted-foreground"
              aria-hidden="true"
            />
            <h1 className="font-display text-2xl">Buscá en la tiendita</h1>
            <p className="mt-2 max-w-md text-sm text-muted-foreground">
              Escribí el nombre de un producto para encontrarlo.
            </p>
          </div>
        )}
      </StoreSearchTyping>
    </>
  );
}
