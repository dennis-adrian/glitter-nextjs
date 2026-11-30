"use client";

import { Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { cn } from "@/app/lib/utils";

/**
 * The store's search, in its header. It always searches the whole merch
 * catalog, from whichever store page it is used on.
 */
export default function StoreSearch({
  className,
  autoFocus,
  onSearch,
}: {
  className?: string;
  autoFocus?: boolean;
  onSearch?: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const onCatalog = pathname === "/merch";
  const query = onCatalog ? (params.get("q") ?? "") : "";

  return (
    <form
      role="search"
      className={cn(
        "flex min-w-0 items-center gap-2 rounded-full border bg-background pl-4 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/30",
        className,
      )}
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const value = String(data.get("q") ?? "").trim();
        // On the catalog itself the order and availability stay as chosen.
        const next = new URLSearchParams(onCatalog ? params.toString() : "");
        next.delete("collection");
        if (value) next.set("q", value);
        else next.delete("q");
        router.push(`/merch${next.size ? `?${next}` : ""}#catalogo`, {
          scroll: !onCatalog,
        });
        onSearch?.();
      }}
    >
      <Search
        className="size-4 shrink-0 text-muted-foreground"
        aria-hidden="true"
      />
      <input
        key={query}
        defaultValue={query}
        name="q"
        type="search"
        autoFocus={autoFocus}
        aria-label="Buscar en la tiendita"
        placeholder="Buscar en la tiendita"
        className="min-w-0 flex-1 bg-transparent py-2 text-sm outline-none"
      />
      <button
        type="submit"
        className="min-h-10 shrink-0 rounded-full px-4 text-sm font-medium hover:bg-muted"
      >
        Buscar
      </button>
    </form>
  );
}
