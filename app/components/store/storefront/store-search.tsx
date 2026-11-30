"use client";

import { Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useId, useState } from "react";

import StoreSearchResults from "@/app/components/store/storefront/store-search-results";
import {
  searchStoreProducts,
  type StoreSearchProduct,
} from "@/app/lib/merch/store-search";
import { cn } from "@/app/lib/utils";

/**
 * The store's search, in its header. It always searches the whole merch
 * catalog, from whichever store page it is used on. Matching products show
 * under the field as the person types; Enter, or the panel's last row, takes
 * them to the full list in the catalog.
 */
export default function StoreSearch({
  products,
  className,
  autoFocus,
  onSearch,
}: {
  /** The catalog to search, already in the browser. */
  products: StoreSearchProduct[];
  className?: string;
  autoFocus?: boolean;
  /** Called once the person leaves for a result, to put the field away. */
  onSearch?: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const panelId = useId();
  const onCatalog = pathname === "/merch";
  const urlQuery = onCatalog ? (params.get("q") ?? "") : "";

  const [value, setValue] = useState(urlQuery);
  const [open, setOpen] = useState(false);
  // The URL can change the search from outside this field (a cleared filter,
  // leaving the catalog). Follow it then.
  const [seenUrlQuery, setSeenUrlQuery] = useState(urlQuery);
  if (urlQuery !== seenUrlQuery) {
    setSeenUrlQuery(urlQuery);
    setValue(urlQuery);
  }

  const query = value.trim();
  const { results, total } = searchStoreProducts(products, query);
  const showPanel = open && query.length > 0;

  // On the catalog itself the order and availability stay as chosen.
  const next = new URLSearchParams(onCatalog ? params.toString() : "");
  next.delete("collection");
  if (query) next.set("q", query);
  else next.delete("q");
  const allResultsHref = `/merch${next.size ? `?${next}` : ""}#catalogo`;

  function leave() {
    setOpen(false);
    onSearch?.();
  }

  return (
    <div
      className={cn("relative min-w-0", className)}
      onBlur={(event) => {
        // Focus moving into the panel (a result being chosen) keeps it open.
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && showPanel) {
          event.stopPropagation();
          setOpen(false);
        }
      }}
    >
      <form
        role="search"
        className="flex min-w-0 items-center gap-2 rounded-full border bg-background px-4 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/30"
        onSubmit={(event) => {
          event.preventDefault();
          // An empty field has nothing to take anyone to the catalog for.
          if (!query && !onCatalog) return;
          router.push(allResultsHref, { scroll: !onCatalog });
          leave();
        }}
      >
        <Search
          className="size-4 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
        <input
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          name="q"
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          autoFocus={autoFocus}
          aria-label="Buscar en la tiendita"
          placeholder="Buscar en la tiendita"
          className="min-h-10 min-w-0 flex-1 bg-transparent py-2 text-sm outline-none"
        />
      </form>
      {showPanel ? (
        <StoreSearchResults
          id={panelId}
          query={query}
          results={results}
          total={total}
          allResultsHref={allResultsHref}
          onNavigate={leave}
        />
      ) : null}
    </div>
  );
}
