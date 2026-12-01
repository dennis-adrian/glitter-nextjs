"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Search, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import StoreSearchResultList from "@/app/components/store/storefront/store-search-result-list";
import { useStoreSearch } from "@/app/components/store/storefront/use-store-search";
import { Button } from "@/app/components/ui/button";
import { Dialog, DialogPortal } from "@/app/components/ui/dialog";
import type { StoreSearchProduct } from "@/app/lib/merch/store-search";

/** A screen has room for more than the header's panel does. */
const SCREEN_RESULTS = 12;

type VisibleArea = { top: number; height: number };

/**
 * The part of the screen above the on-screen keyboard, or `null` where the
 * browser does not say. iOS lays the keyboard over the page without resizing
 * it, and then lets what is left be dragged up and down over the page: a
 * screen pinned to the page's top would slide away with it. This follows
 * where the visible part is, as well as how tall.
 */
function useVisibleArea(): VisibleArea | null {
  const [area, setArea] = useState<VisibleArea | null>(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () =>
      setArea((current) =>
        current?.top === viewport.offsetTop &&
        current.height === viewport.height
          ? current
          : { top: viewport.offsetTop, height: viewport.height },
      );
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, []);
  return area;
}

/**
 * The store's search on a phone: a screen of its own, with the field at the
 * top and the results under it. Nothing but "Cancelar", Escape or choosing a
 * result puts it away, so hiding the keyboard to read the results leaves them
 * where they are.
 */
export default function StoreSearchScreen({
  products,
  open,
  onOpenChange,
}: {
  /** The catalog to search, already in the browser. */
  products: StoreSearchProduct[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { value, setValue, query, results, total, allResultsHref, submit } =
    useStoreSearch(products, SCREEN_RESULTS);
  const area = useVisibleArea();
  const close = () => onOpenChange(false);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPortal>
        {/* Covers the page whole, keyboard or not: the screen itself only
            takes the part above the keys. */}
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 touch-none bg-background" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            inputRef.current?.focus();
          }}
          className="fixed inset-x-0 top-0 z-50 flex h-dvh flex-col bg-background pt-[env(safe-area-inset-top)] outline-none"
          style={area ? { top: area.top, height: area.height } : undefined}
        >
          <DialogPrimitive.Title className="sr-only">
            Buscar en la tiendita
          </DialogPrimitive.Title>
          {/* Not a place to drag from: on iOS a drag here would move the
              whole screen off the keyboard's top. */}
          <div className="flex shrink-0 touch-none items-center gap-2 border-b px-3 py-3">
            <form
              role="search"
              className="flex min-w-0 flex-1 items-center gap-2 rounded-full border bg-background px-4 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/30"
              onSubmit={(event) => {
                event.preventDefault();
                if (submit()) close();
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
                className="min-h-10 min-w-0 flex-1 bg-transparent py-2 text-base outline-none [&::-webkit-search-cancel-button]:appearance-none"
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
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="shrink-0 px-2"
              onClick={close}
            >
              Cancelar
            </Button>
          </div>
          <div
            role="region"
            aria-label="Resultados de la búsqueda"
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]"
          >
            {/* Always a pixel taller than its box, so there is something to
                scroll: iOS only keeps a drag inside a list that can. */}
            <div className="min-h-[calc(100%+1px)]">
              {query ? (
                <StoreSearchResultList
                  query={query}
                  results={results}
                  total={total}
                  allResultsHref={allResultsHref}
                  onNavigate={close}
                />
              ) : (
                <p className="p-4 text-sm text-muted-foreground">
                  Escribí el nombre de un producto para buscarlo.
                </p>
              )}
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  );
}
