"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { ProductDiscountBadge } from "@/app/components/molecules/product-discount-badge";
import { ShoppingCartPlusIcon } from "@/app/components/molecules/shopping-cart-plus-icon";
import StoreItemQuantityInput from "@/app/components/molecules/store-item-quantity-input";
import StoreProductImages from "@/app/components/molecules/store-product-images";
import { Card, CardContent } from "@/app/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/app/components/ui/dialog";
import { Button } from "@/app/components/ui/button";
import { useCartContext } from "@/app/components/providers/cart-provider";
import { useDiscountClock } from "@/app/hooks/use-discount-clock";
import { addToCart } from "@/app/lib/cart/actions";
import { buildCartLineKey, productLineCapNotice } from "@/app/lib/cart/utils";
import {
  getActiveDiscount,
  getProductPriceAtPurchase,
  getRentalPriceAtPurchase,
} from "@/app/lib/orders/utils";
import { BaseProductWithImages } from "@/app/lib/products/definitions";
import type { RentalEligibilityContext } from "@/app/lib/rentals/types";
import {
  getProductEffectiveRentalStock,
  getProductEffectiveStock,
  getProductStoreAvailability,
  getVariantLabel,
} from "@/app/lib/products/variants";
import { ProductStatusBadge } from "@/components/molecules/ProductStatusBadge";
import { toastActionError } from "@/app/lib/errors/action-error";
import { cn } from "@/app/lib/utils";

type StoreItemCardProps = {
  presentation?: "default" | "merch";
  product: BaseProductWithImages;
  returnTo?: string;
  rentalEligible?: boolean;
  rentalContexts?: RentalEligibilityContext[];
};

const ADD_TO_CART_LABEL = "Agregar al carrito";

function formatCardPrice(amount: number): string {
  const rounded = Math.round(amount * 100) / 100;
  return Number.isInteger(rounded) ? rounded.toString() : rounded.toFixed(2);
}

export default function StoreItemCard({
  product,
  rentalEligible = false,
  rentalContexts = [],
  presentation = "default",
  returnTo,
}: StoreItemCardProps) {
  const productHref = `/store/products/${encodeURIComponent(product.slug)}${returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : ""}`;
  const { setItemCount, isAuthenticated, addGuestItem } = useCartContext();
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const variants = (product.variants ?? []).filter(
    (variant) => variant.isVisible,
  );
  const hasVariants = variants.length > 0;
  const shouldUseQuickAddModal = variants.length > 1;
  const singleVariant = variants.length === 1 ? variants[0] : null;
  const { purchaseInStock, rentalInStock, canTransact } =
    getProductStoreAvailability(product, rentalEligible);
  const inStock = canTransact;
  const isPresale = product.status === "presale";
  // Rental availability for display is independent of the viewer's eligibility.
  const productOffersRental = product.isRentable && product.rentalPrice != null;
  const rentalDisplayInStock =
    productOffersRental && getProductEffectiveRentalStock(product) > 0;
  // Rentable product the viewer cannot rent from the card (e.g. not eligible)
  // but that is otherwise available; the card sends them to the detail page
  // where the eligibility notice explains why.
  const rentalNeedsDetail = !inStock && rentalDisplayInStock && !rentalEligible;
  const displayAvailable = inStock || rentalNeedsDetail;
  const isRentalOnly = rentalInStock && !purchaseInStock;
  const showDualMode =
    purchaseInStock &&
    rentalInStock &&
    product.isRentable &&
    rentalEligible &&
    isAuthenticated;
  const needsRentalContextPicker = isRentalOnly && rentalContexts.length > 1;
  // Buy + rent product viewed by an ineligible user: open the modal showing the
  // disabled rent option so they see the actual (purchase) price before adding,
  // instead of silently adding the purchase line under the rental price.
  const showIneligibleDualModal =
    purchaseInStock && productOffersRental && !rentalEligible;
  const shouldOpenModal =
    shouldUseQuickAddModal ||
    needsRentalContextPicker ||
    showDualMode ||
    showIneligibleDualModal;

  // Outside its window a discount is neither charged nor advertised. The
  // clock moves when the window opens or closes, so an open page follows it.
  const now = useDiscountClock(product);
  const activeDiscount = getActiveDiscount(product, now);
  const purchasePrices = hasVariants
    ? variants.map((variant) => ({
        current: getProductPriceAtPurchase(product, variant, now),
        original: variant.price ?? product.price,
      }))
    : [
        {
          current: getProductPriceAtPurchase(product, null, now),
          original: product.price,
        },
      ];

  const lowestPurchasePrice = Math.min(
    ...purchasePrices.map((entry) => entry.current),
  );
  const lowestPurchaseOriginal = Math.min(
    ...purchasePrices.map((entry) => entry.original),
  );
  const purchaseOriginalPrice =
    Math.abs(lowestPurchaseOriginal - lowestPurchasePrice) > 0.001
      ? lowestPurchaseOriginal
      : null;

  // Rental pricing is shown to all viewers of a rentable product, not only
  // eligible ones; the rental action remains gated by eligibility. The
  // rental-led block (Alquiler + optional "o compralo por") is used when rental
  // stock is available, and also when the item is fully out of stock but is
  // offered both for rent and for sale.
  const offersBothListings = productOffersRental && product.isPurchasable;
  // "Out of stock dual" means both listings are truly exhausted by stock — not
  // merely that the current viewer can't transact (canTransact/inStock folds in
  // rental eligibility, which would wrongly enable the purchase copy below).
  const isOutOfStockDual =
    !purchaseInStock && !rentalDisplayInStock && offersBothListings;
  const showRentalPrice = rentalDisplayInStock || isOutOfStockDual;
  const showDualPricing =
    (rentalDisplayInStock && purchaseInStock) || isOutOfStockDual;
  const rentalPrice = showRentalPrice
    ? getRentalPriceAtPurchase(product)
    : null;

  // For out-of-stock items not covered by the rental-led block above (e.g.
  // purchase-only or rent-only), surface the lowest of the purchase and rental
  // prices so the card still reflects the cheapest option.
  const outOfStockRentalPrice =
    !inStock && product.isRentable && product.rentalPrice != null
      ? getRentalPriceAtPurchase(product)
      : null;
  const lowestDisplayPrice =
    outOfStockRentalPrice != null
      ? Math.min(lowestPurchasePrice, outOfStockRentalPrice)
      : lowestPurchasePrice;
  const showFromPrefix =
    hasVariants || lowestDisplayPrice < lowestPurchasePrice;

  const quickAddLabel = !inStock
    ? "Agotado"
    : purchaseInStock
      ? ADD_TO_CART_LABEL
      : rentalInStock
        ? "Alquilar"
        : ADD_TO_CART_LABEL;

  const showsCartIcon = inStock && quickAddLabel === ADD_TO_CART_LABEL;

  async function handleQuickAdd() {
    if (shouldOpenModal) {
      setQuickAddOpen(true);
      return;
    }

    const productVariantId = singleVariant?.id ?? null;
    setSubmitting(true);
    try {
      if (purchaseInStock) {
        if (isAuthenticated) {
          const { success, newCount, message } = await addToCart({
            productId: product.id,
            productVariantId,
            quantity: 1,
            transactionType: "purchase",
          });

          if (!success) {
            toast.error(message ?? "No se pudo agregar al carrito");
            return;
          }

          setItemCount(newCount);
        } else {
          const { added, lineCapped } = addGuestItem({
            lineKey: buildCartLineKey(product.id, productVariantId),
            productId: product.id,
            productVariantId,
            productVariantLabel: singleVariant
              ? getVariantLabel(singleVariant)
              : null,
            quantity: 1,
            product,
            variant: singleVariant,
          });
          if (added === 0) {
            toast.error(
              lineCapped ? productLineCapNotice(0) : "No hay stock disponible.",
            );
            return;
          }
        }

        toast.success("Producto agregado al carrito");
        return;
      }

      if (rentalInStock) {
        const [rentalContext] = rentalContexts;
        if (!rentalContext) {
          toast.error("Selecciona un festival para alquilar.");
          return;
        }

        const { success, newCount, message } = await addToCart({
          productId: product.id,
          productVariantId,
          quantity: 1,
          transactionType: "rental",
          rentalFestivalId: rentalContext.festivalId,
          rentalReservationId: rentalContext.reservationId,
        });

        if (!success) {
          toast.error(message ?? "No se pudo agregar al carrito de alquiler");
          return;
        }

        setItemCount(newCount);
        toast.success("Producto agregado al carrito de alquiler");
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Error desconocido";
      toastActionError(error, `No se pudo agregar al carrito. ${message}`);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <Card
        className={
          presentation === "merch"
            ? "group relative overflow-hidden rounded-xl border border-border bg-card shadow-none h-full flex flex-col"
            : "group relative bg-card rounded-lg border border-border overflow-hidden hover:shadow-lg transition-shadow h-full flex flex-col"
        }
      >
        <Link href={productHref} className="flex-1 block">
          <div className="absolute top-3 left-3 z-10 flex flex-col gap-2">
            <ProductStatusBadge
              status={product.status}
              stock={
                purchaseInStock
                  ? getProductEffectiveStock(product)
                  : displayAvailable
                    ? 1
                    : 0
              }
            />
          </div>

          <StoreProductImages
            productName={product.name}
            stock={displayAvailable ? 1 : 0}
            images={product.images}
            interactive={false}
          />

          <CardContent
            className={
              presentation === "merch"
                ? "px-3 py-4 flex flex-col gap-2"
                : "p-3 flex flex-col gap-2"
            }
          >
            <p className="font-medium text-sm leading-tight line-clamp-2">
              {product.name}
            </p>

            {showRentalPrice ? (
              <div className="flex flex-col gap-0.5">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-primary">
                  Alquiler
                </span>
                <span className="text-lg font-bold leading-tight">
                  Bs{formatCardPrice(rentalPrice!)}
                </span>
                {showDualPricing && (
                  <p className="text-xs text-muted-foreground">
                    {hasVariants ? "o compralo desde " : "o compralo por "}
                    Bs{formatCardPrice(lowestPurchasePrice)}
                  </p>
                )}
              </div>
            ) : (
              // Reversed on a phone, and wherever the row wraps, so the
              // struck price and its stamp sit above the price charged.
              <div className="flex flex-col-reverse items-start gap-1 sm:flex-row sm:flex-wrap-reverse sm:items-center sm:gap-x-1.5">
                <span className="font-semibold text-base">
                  {showFromPrefix ? "Desde " : ""}Bs
                  {formatCardPrice(lowestDisplayPrice)}
                </span>
                {purchaseOriginalPrice && outOfStockRentalPrice == null && (
                  // One group, so the struck price and its stamp move
                  // together.
                  <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                    <span className="text-xs text-muted-foreground line-through">
                      Bs{formatCardPrice(purchaseOriginalPrice)}
                    </span>
                    {/* Stamped beside the struck price it explains, whatever
                        the product's status. */}
                    {activeDiscount && (
                      <ProductDiscountBadge
                        value={activeDiscount.value}
                        unit={activeDiscount.unit}
                      />
                    )}
                  </span>
                )}
              </div>
            )}
          </CardContent>
        </Link>

        <div className="flex justify-end px-3 pb-3">
          {rentalNeedsDetail ? (
            <Button
              asChild
              size="sm"
              className="w-full bg-primary hover:bg-primary/90"
            >
              <Link href={productHref} aria-label={`Alquilar ${product.name}`}>
                <span className="text-xs md:text-sm">Alquilar</span>
              </Link>
            </Button>
          ) : (
            <Button
              size="sm"
              wrap
              variant={presentation === "merch" ? "outline" : "default"}
              className={cn(
                // On a phone the add button is a round icon at the card's
                // end; every other label keeps the full-width button.
                showsCartIcon
                  ? "max-sm:size-10 max-sm:min-h-10 max-sm:p-0 sm:w-full"
                  : "w-full",
                presentation === "merch"
                  ? null
                  : inStock
                    ? isPresale
                      ? "bg-amber-600 hover:bg-amber-700"
                      : "bg-primary hover:bg-primary/90"
                    : "bg-muted text-muted-foreground hover:bg-muted",
              )}
              disabled={!inStock || submitting}
              onClick={handleQuickAdd}
              aria-label={`${quickAddLabel} ${product.name}`}
            >
              {showsCartIcon ? (
                // The aria-label carries the wording at every width, so the
                // icon alone is enough on a phone.
                <>
                  <ShoppingCartPlusIcon
                    className="size-[18px] shrink-0 sm:hidden"
                    aria-hidden
                  />
                  <span className="hidden text-xs sm:inline md:text-sm">
                    {submitting ? "Agregando..." : quickAddLabel}
                  </span>
                </>
              ) : (
                <span className="text-xs md:text-sm">
                  {submitting ? "Agregando..." : quickAddLabel}
                </span>
              )}
            </Button>
          )}
        </div>
      </Card>

      {shouldOpenModal && (
        <Dialog open={quickAddOpen} onOpenChange={setQuickAddOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{product.name}</DialogTitle>
              <DialogDescription>
                {showDualMode
                  ? "Selecciona cómo quieres obtener el producto."
                  : showIneligibleDualModal
                    ? "Revisa las opciones disponibles antes de agregar al carrito."
                    : shouldUseQuickAddModal
                      ? "Selecciona una variante para agregarla al carrito."
                      : "Selecciona el festival para alquilar."}
              </DialogDescription>
            </DialogHeader>
            <StoreItemQuantityInput
              product={product}
              compact
              rentalEligible={rentalEligible}
              rentalContexts={rentalContexts}
              onAdded={() => setQuickAddOpen(false)}
            />
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
