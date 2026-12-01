"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

import {
  searchStoreProducts,
  STORE_SEARCH_LIMIT,
  type StoreSearchProduct,
} from "@/app/lib/merch/store-search";

/**
 * What the store's search field holds and where it leads, shared by the
 * header's field and the phone's search screen. It always searches the whole
 * merch catalog, from whichever store page it is used on.
 */
export function useStoreSearch(
  products: StoreSearchProduct[],
  limit = STORE_SEARCH_LIMIT,
) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const onCatalog = pathname === "/merch";
  const urlQuery = onCatalog ? (params.get("q") ?? "") : "";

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

  // On the catalog itself the order and availability stay as chosen.
  const next = new URLSearchParams(onCatalog ? params.toString() : "");
  next.delete("collection");
  if (query) next.set("q", query);
  else next.delete("q");
  const allResultsHref = `/merch${next.size ? `?${next}` : ""}#catalogo`;

  /**
   * Goes to the full list. `false` when there was nowhere to go: an empty
   * field has nothing to take anyone to the catalog for.
   */
  function submit(): boolean {
    if (!query && !onCatalog) return false;
    router.push(allResultsHref, { scroll: !onCatalog });
    return true;
  }

  return { value, setValue, query, results, total, allResultsHref, submit };
}
