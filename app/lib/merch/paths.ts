export function merchCollectionPath(slug: string) {
  return `/merch/collections/${encodeURIComponent(slug)}`;
}

export function merchBundlePath(slug: string) {
  return `/merch/combos/${encodeURIComponent(slug)}`;
}

/** The Tiendita's search: where it is typed and where its results show. */
export const STORE_SEARCH_PATH = "/merch/search";

export function storeSearchPath(query = "") {
  const q = query.trim();
  return q
    ? `${STORE_SEARCH_PATH}?q=${encodeURIComponent(q)}`
    : STORE_SEARCH_PATH;
}
