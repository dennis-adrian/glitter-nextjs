"use client";

import { Search } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import StoreSearchResults from "@/app/components/store/storefront/store-search-results";
import { useStoreSearch } from "@/app/components/store/storefront/use-store-search";
import type { StoreSearchProduct } from "@/app/lib/merch/store-search";
import { cn } from "@/app/lib/utils";

/**
 * The store's search, in its header on a wide screen (a phone gets
 * `StoreSearchScreen`). Matching products show under the field as the person
 * types; Enter, or the panel's last row, takes them to the full list in the
 * catalog.
 */
export default function StoreSearch({
  products,
  className,
}: {
  /** The catalog to search, already in the browser. */
  products: StoreSearchProduct[];
  className?: string;
}) {
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const { value, setValue, query, results, total, allResultsHref, submit } =
    useStoreSearch(products);
  const [open, setOpen] = useState(false);
  const showPanel = open && query.length > 0;

  // A press anywhere else closes the panel. The field losing focus cannot be
  // what closes it: Safari and every touch browser leave a tapped link
  // unfocused, so the blur looks like focus leaving and the panel would be
  // gone before the tap on a result became a click.
  useEffect(() => {
    if (!showPanel) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [showPanel]);

  return (
    <div
      ref={rootRef}
      className={cn("relative min-w-0", className)}
      onBlur={(event) => {
        // Tabbing on to something outside closes it. A blur that names no
        // next element (a tapped link, a dismissed keyboard) does not.
        const next = event.relatedTarget;
        if (next && !event.currentTarget.contains(next)) setOpen(false);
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
          if (submit()) setOpen(false);
        }}
      >
        <Search
          className="size-4 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
        {/* 16px on a touch screen: iOS zooms the page into any field with
            smaller text and leaves it zoomed. */}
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
          aria-label="Buscar en la tiendita"
          placeholder="Buscar en la tiendita"
          className="min-h-10 min-w-0 flex-1 bg-transparent py-2 text-sm outline-none [@media(pointer:coarse)]:text-base"
        />
      </form>
      {showPanel ? (
        <StoreSearchResults
          id={panelId}
          query={query}
          results={results}
          total={total}
          allResultsHref={allResultsHref}
          onNavigate={() => setOpen(false)}
        />
      ) : null}
    </div>
  );
}
