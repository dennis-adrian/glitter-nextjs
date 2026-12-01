import StoreSearchResultList from "@/app/components/store/storefront/store-search-result-list";
import type { StoreSearchProduct } from "@/app/lib/merch/store-search";

/** The store search's results, as a panel under the header's field. */
export default function StoreSearchResults({
  id,
  ...list
}: {
  id: string;
  query: string;
  results: StoreSearchProduct[];
  total: number;
  allResultsHref: string;
  /** A result or the full list was chosen: the panel can close. */
  onNavigate: () => void;
}) {
  return (
    <div
      id={id}
      role="region"
      aria-label="Resultados de la búsqueda"
      className="absolute inset-x-0 top-full z-50 mt-2 max-h-[min(28rem,70dvh)] overflow-y-auto rounded-2xl border bg-popover text-popover-foreground shadow-lg"
    >
      <StoreSearchResultList {...list} />
    </div>
  );
}
