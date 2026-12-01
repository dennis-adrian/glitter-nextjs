"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

import { STORE_SEARCH_PATH, storeSearchPath } from "@/app/lib/merch/paths";
import {
  searchStoreProducts,
  STORE_SEARCH_LIMIT,
  type StoreSearchProduct,
} from "@/app/lib/merch/store-search";

/**
 * What the store's search field holds and where it leads, shared by the
 * header's field and the search page's own. It always searches the whole
 * merch catalog, from whichever store page it is used on, and its results
 * have a page to themselves.
 */
export function useStoreSearch(
  products: StoreSearchProduct[],
  limit = STORE_SEARCH_LIMIT,
) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const urlQuery =
    pathname === STORE_SEARCH_PATH ? (params.get("q") ?? "") : "";

  const [value, setValue] = useState(urlQuery);
  // The URL can change the search from outside this field (a cleared filter,
  // leaving the catalog). Follow it then.
  const [seenUrlQuery, setSeenUrlQuery] = useState(urlQuery);
  if (urlQuery !== seenUrlQuery) {
    setSeenUrlQuery(urlQuery);
    setValue(urlQuery);
  }

  const query = value.trim();
  const { results, total } = searchStoreProducts(products, query, limit);

  // A new search starts clean: the filters of the last one may not fit it.
  const allResultsHref = storeSearchPath(query);

  /**
   * Goes to the results. `false` when there was nowhere to go: an empty
   * field has nothing to look for.
   */
  function submit(): boolean {
    if (!query) return false;
    router.push(allResultsHref);
    return true;
  }

  return {
    value,
    setValue,
    query,
    results,
    total,
    allResultsHref,
    submit,
  };
}
