"use client";

import { Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useDebouncedCallback } from "use-debounce";

import { cn } from "@/app/lib/utils";

/** Long enough to skip the letters of a word, short enough to feel live. */
const SEARCH_DELAY_MS = 250;

/**
 * The store's search, in its header. It always searches the whole merch
 * catalog, from whichever store page it is used on, and searches as the
 * person types: there is nothing to press. Enter only skips the short wait.
 */
export default function StoreSearch({
  className,
  autoFocus,
  onSearch,
}: {
  className?: string;
  autoFocus?: boolean;
  /** Called when the person confirms with Enter, to put the field away. */
  onSearch?: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const onCatalog = pathname === "/merch";
  const urlQuery = onCatalog ? (params.get("q") ?? "") : "";

  const [value, setValue] = useState(urlQuery);
  // The URL can change the search from outside this field (a cleared filter,
  // leaving the catalog). Follow it then, but not when it is only catching up
  // with what was typed here.
  const [seenUrlQuery, setSeenUrlQuery] = useState(urlQuery);
  if (urlQuery !== seenUrlQuery) {
    setSeenUrlQuery(urlQuery);
    if (urlQuery.trim() !== value.trim()) setValue(urlQuery);
  }

  function search(text: string) {
    const query = text.trim();
    // An empty field has nothing to take anyone to the catalog for.
    if (!onCatalog && !query) return;
    if (onCatalog && query === urlQuery.trim()) return;

    // On the catalog itself the order and availability stay as chosen.
    const next = new URLSearchParams(onCatalog ? params.toString() : "");
    next.delete("collection");
    if (query) next.set("q", query);
    else next.delete("q");
    const href = `/merch${next.size ? `?${next}` : ""}#catalogo`;
    // Each letter refines one search: only arriving at the catalog is a step
    // worth a place in the history.
    if (onCatalog) router.replace(href, { scroll: false });
    else router.push(href);
  }

  const searchSoon = useDebouncedCallback(search, SEARCH_DELAY_MS);

  return (
    <form
      role="search"
      className={cn(
        "flex min-w-0 items-center gap-2 rounded-full border bg-background px-4 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/30",
        className,
      )}
      onSubmit={(event) => {
        event.preventDefault();
        searchSoon.cancel();
        search(value);
        onSearch?.();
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
          searchSoon(event.target.value);
        }}
        name="q"
        type="search"
        enterKeyHint="search"
        autoFocus={autoFocus}
        aria-label="Buscar en la tiendita"
        placeholder="Buscar en la tiendita"
        className="min-h-10 min-w-0 flex-1 bg-transparent py-2 text-sm outline-none"
      />
    </form>
  );
}
