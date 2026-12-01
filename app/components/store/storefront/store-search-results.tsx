import Image from "next/image";
import Link from "next/link";
import { ImageIcon } from "lucide-react";

import {
  storeSearchPrice,
  type StoreSearchProduct,
} from "@/app/lib/merch/store-search";

function formatAmount(amount: number): string {
  const rounded = Math.round(amount * 100) / 100;
  return Number.isInteger(rounded) ? rounded.toString() : rounded.toFixed(2);
}

/**
 * What the store search found so far, under its field: a few products to go
 * straight to, and the way to the full list.
 */
export default function StoreSearchResults({
  id,
  query,
  results,
  total,
  allResultsHref,
  onNavigate,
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
      {results.length === 0 ? (
        <p className="p-4 text-sm text-muted-foreground wrap-anywhere">
          No encontramos productos para «{query}».
        </p>
      ) : (
        <>
          <ul className="divide-y">
            {results.map((product) => {
              const price = storeSearchPrice(product);
              return (
                <li key={product.id}>
                  <Link
                    href={`/store/products/${encodeURIComponent(product.slug)}`}
                    onClick={onNavigate}
                    className="flex min-h-14 items-center gap-3 p-3 hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                  >
                    <span className="relative flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted text-muted-foreground">
                      {product.imageUrl ? (
                        <Image
                          src={product.imageUrl}
                          alt=""
                          fill
                          sizes="48px"
                          className="object-cover"
                        />
                      ) : (
                        <ImageIcon className="size-5" aria-hidden="true" />
                      )}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-sm font-medium break-words">
                        {product.name}
                      </span>
                      <span className="flex flex-wrap items-baseline gap-x-2 text-sm tabular-nums">
                        <span className="font-semibold">
                          {price.rental
                            ? "Alquiler "
                            : price.from
                              ? "Desde "
                              : ""}
                          Bs{formatAmount(price.amount)}
                        </span>
                        {price.original != null ? (
                          <span className="text-xs text-muted-foreground line-through">
                            Bs{formatAmount(price.original)}
                          </span>
                        ) : null}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <Link
            href={allResultsHref}
            onClick={onNavigate}
            className="block border-t p-3 text-center text-sm font-semibold text-primary hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
          >
            {total === 1
              ? "Ver el resultado en la tienda"
              : `Ver los ${total} resultados`}
          </Link>
        </>
      )}
    </div>
  );
}
