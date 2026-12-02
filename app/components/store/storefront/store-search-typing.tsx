"use client";

import { Search, XIcon } from "lucide-react";
import { useEffect, useRef } from "react";

import StoreSearchResultList from "@/app/components/store/storefront/store-search-result-list";
import { useStoreSearch } from "@/app/components/store/storefront/use-store-search";
import type { StoreSearchProduct } from "@/app/lib/merch/store-search";

/** The page has room for more than the header's panel does. */
const SUGGESTIONS = 12;

/**
 * The search page's own field, for phones: the header has no room for one
 * there. While what is typed differs from what the page shows, suggestions
 * take the results' place; Enter, or the last row, brings the results for
 * the new words. It is all in the page's flow, so the keyboard opening or
 * closing moves nothing. A wide screen types in the header and only ever
 * sees `children`.
 */
export default function StoreSearchTyping({
  products,
  query: shown,
  children,
}: {
  /** The catalog to search, already in the browser. */
  products: StoreSearchProduct[];
  /** The search the page is showing results for. */
  query: string;
  /** The results, or the invitation to search. */
  children: React.ReactNode;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { value, setValue, query, results, total, allResultsHref, submit } =
    useStoreSearch(products, SUGGESTIONS);
  const typing = query !== shown;

  // Arriving to type, not to read results: the field is ready. A phone only
  // (the field is hidden otherwise, and focusing a hidden field does nothing).
  useEffect(() => {
    if (!shown) inputRef.current?.focus({ preventScroll: true });
  }, [shown]);

  return (
    <>
      <div className="mx-auto max-w-7xl px-4 pt-4 sm:px-6 md:hidden">
        <form
          role="search"
          className="flex min-w-0 items-center gap-2 rounded-full border bg-background px-4 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/30"
          onSubmit={(event) => {
            event.preventDefault();
            // Puts the keyboard away, to show the results it would cover.
            if (submit()) inputRef.current?.blur();
          }}
        >
          <Search
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          {/* 16px: iOS zooms the page into a field with smaller text. */}
          <input
            ref={inputRef}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            name="q"
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            aria-label="Buscar en la tiendita"
            placeholder="Buscar en la tiendita"
            className="min-h-11 min-w-0 flex-1 bg-transparent py-2 text-base outline-none [&::-webkit-search-cancel-button]:appearance-none"
          />
          {value ? (
            <button
              type="button"
              aria-label="Borrar la búsqueda"
              className="-mr-2 flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => {
                setValue("");
                inputRef.current?.focus();
              }}
            >
              <XIcon className="size-4" aria-hidden="true" />
            </button>
          ) : null}
        </form>
      </div>
      {typing && query ? (
        <div
          role="region"
          aria-label="Sugerencias"
          className="mx-auto max-w-7xl px-1 pb-16 pt-2 sm:px-3 md:hidden"
        >
          <StoreSearchResultList
            query={query}
            results={results}
            total={total}
            allResultsHref={allResultsHref}
            onNavigate={() => inputRef.current?.blur()}
          />
        </div>
      ) : null}
      {/* Still there for a wide screen, which has no suggestions here. */}
      <div className={typing && query ? "hidden md:block" : undefined}>
        {children}
      </div>
    </>
  );
}
