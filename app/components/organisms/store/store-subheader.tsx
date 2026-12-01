"use client";

import { useCartContext } from "@/app/components/providers/cart-provider";
import { ScreenAction } from "@/app/components/navbar/screen-bar";
import { Button } from "@/app/components/ui/button";
import StoreSearch from "@/app/components/store/storefront/store-search";
import type { StoreSearchProduct } from "@/app/lib/merch/store-search";
import { SearchIcon, ShoppingCartIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import { Suspense, useMemo, useState } from "react";

function CartButton({
  itemCount,
  onOpen,
  showLabel = true,
}: {
  itemCount: number;
  onOpen: () => void;
  showLabel?: boolean;
}) {
  return (
    <Button
      variant="outline"
      size="sm"
      className="relative flex items-center gap-2"
      aria-label={
        itemCount > 0
          ? `Abrir carrito, ${itemCount > 9 ? "9+" : itemCount}`
          : "Abrir carrito"
      }
      onClick={onOpen}
    >
      <ShoppingCartIcon className="w-4 h-4" />
      {showLabel && <span className="hidden sm:inline">Carrito</span>}
      {itemCount > 0 && (
        <span className="absolute -top-2 -right-2 flex h-5 w-5 items-center justify-center rounded-full bg-purple-600 text-[10px] font-bold text-white">
          {itemCount > 9 ? "9+" : itemCount}
        </span>
      )}
    </Button>
  );
}

export default function StoreSubheader({
  categoryBar,
  searchProducts,
}: {
  /** The merch catalog, for the search to look through in the browser. */
  searchProducts: StoreSearchProduct[];
  /**
   * The section's category bar. It sits inside this sticky block so the two
   * stay together at the top while the page scrolls.
   */
  categoryBar?: React.ReactNode;
}) {
  const { itemCount, openCart } = useCartContext();
  const pathname = usePathname();
  const isListingPage = pathname === "/merch" || pathname === "/supplies";
  const isSupplies = pathname === "/supplies";
  // The search covers the merch catalog; Insumos has none of its own.
  const showSearch = !pathname.startsWith("/supplies");
  const [searchOpen, setSearchOpen] = useState(false);
  const Title = pathname.startsWith("/merch") ? "p" : "h1";
  // Below the store's own pages (a product, a collection, a combo), the
  // installed app's top bar carries the cart, so this strip steps aside there.
  // The bar is built outside the cart provider, so it gets a bound element.
  const barCart = useMemo(
    () => (
      <CartButton itemCount={itemCount} onOpen={openCart} showLabel={false} />
    ),
    [itemCount, openCart],
  );

  return (
    <>
      {isListingPage ? null : <ScreenAction>{barCart}</ScreenAction>}
      <div className="sticky top-[calc(var(--app-header-height)+var(--top-chrome-extra,0px))] z-40 bg-background">
        {/* Only the title strip steps aside in the installed app; the
            category bar below it stays. */}
        <div
          data-installed-hidden={isListingPage ? undefined : ""}
          className="border-b"
        >
          <div className="container flex min-w-0 items-center justify-between gap-3 px-3 py-3">
            <div className="min-w-0">
              <Title className="text-xl md:text-2xl font-bold tracking-tight">
                Tiendita Glitter
              </Title>
              {isListingPage && (
                <p className="text-xs text-muted-foreground hidden sm:block">
                  {isSupplies
                    ? "El Mercadito de Insumos: todo para mejorar la presentación de tu stand"
                    : "Descubrí la merch y las colecciones oficiales de Glitter"}
                </p>
              )}
            </div>

            {showSearch && (
              <Suspense fallback={null}>
                <StoreSearch
                  products={searchProducts}
                  className="hidden w-72 shrink-0 md:block lg:w-96"
                />
              </Suspense>
            )}

            <div className="flex shrink-0 items-center gap-2">
              {showSearch && (
                <Button
                  variant="outline"
                  size="sm"
                  className="md:hidden"
                  aria-label="Buscar en la tiendita"
                  aria-expanded={searchOpen}
                  aria-controls="store-search-phone"
                  onClick={() => setSearchOpen((open) => !open)}
                >
                  <SearchIcon className="w-4 h-4" />
                </Button>
              )}
              <CartButton itemCount={itemCount} onOpen={openCart} />
            </div>
          </div>
          {showSearch && searchOpen && (
            <div
              id="store-search-phone"
              className="container px-3 pb-3 md:hidden"
            >
              <Suspense fallback={null}>
                <StoreSearch
                  products={searchProducts}
                  autoFocus
                  onSearch={() => setSearchOpen(false)}
                />
              </Suspense>
            </div>
          )}
        </div>
        {categoryBar}
      </div>
    </>
  );
}
