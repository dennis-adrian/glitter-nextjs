"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { useDiscountClock } from "@/app/hooks/use-discount-clock";
import { CartLineRowLayout } from "@/app/components/organisms/cart/cart-line-row-layout";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/app/components/ui/select";
import { removeFromCart, updateCartItemQuantity } from "@/app/lib/cart/actions";
import { CartItemWithProduct } from "@/app/lib/cart/definitions";
import {
  getCartItemAvailableStock,
  getCartItemWarnings,
  type BundleDemandLine,
} from "@/app/lib/cart/utils";
import {
  MAX_CART_LINE_QUANTITY,
  PLACEHOLDER_IMAGE_URLS,
} from "@/app/lib/constants";
import { getLineUnitPrice } from "@/app/lib/orders/utils";
import {
  getProductVariantImageUrl,
  getVariantLabel,
} from "@/app/lib/products/variants";
import { toastActionError } from "@/app/lib/errors/action-error";

type CartItemRowProps = {
  item: CartItemWithProduct;
  allItems: CartItemWithProduct[];
  /** Stock taken by bundles in the same cart. */
  bundleDemand?: BundleDemandLine[];
  onCartUpdate: () => Promise<void>;
};

export default function CartItemRow({
  item,
  allItems,
  bundleDemand = [],
  onCartUpdate,
}: CartItemRowProps) {
  const [pending, setPending] = useState(false);
  const [localQty, setLocalQty] = useState(item.quantity);
  const updateGenerationRef = useRef(0);
  const previousCommittedQtyRef = useRef(item.quantity);

  useEffect(() => {
    setLocalQty(item.quantity);
    previousCommittedQtyRef.current = item.quantity;
  }, [item.quantity]);

  const warnings = getCartItemWarnings(item, allItems, bundleDemand);
  const variantLabel = getVariantLabel(item.variant);
  const productName = variantLabel
    ? `${item.product.name} (${variantLabel})`
    : item.product.name;
  const availableStock = getCartItemAvailableStock(
    item,
    allItems,
    bundleDemand,
  );
  const stockCap = Math.max(
    1,
    Math.min(MAX_CART_LINE_QUANTITY, availableStock),
  );
  const maxQty = Math.max(stockCap, localQty);
  const now = useDiscountClock(item.product);
  const unitPrice = getLineUnitPrice(
    item.product,
    item.variant,
    item.transactionType,
    now,
  );
  const subtotal = unitPrice * localQty;

  const imageUrl =
    getProductVariantImageUrl(item.product, item.variant) ??
    PLACEHOLDER_IMAGE_URLS["300"];

  async function handleQuantitySelect(value: string) {
    const newQty = Number(value);
    setLocalQty(newQty);

    const generation = ++updateGenerationRef.current;
    setPending(true);
    try {
      const result = await updateCartItemQuantity(item.id, newQty);
      if (generation !== updateGenerationRef.current) return;
      if (result.success) {
        previousCommittedQtyRef.current = newQty;
        await onCartUpdate();
      } else {
        toast.error(result.error ?? "No se pudo actualizar la cantidad");
        setLocalQty(previousCommittedQtyRef.current);
      }
    } catch (err) {
      if (generation !== updateGenerationRef.current) return;
      console.error("handleQuantitySelect:", err);
      toastActionError(err, "No se pudo actualizar la cantidad");
      setLocalQty(previousCommittedQtyRef.current);
    } finally {
      if (generation === updateGenerationRef.current) setPending(false);
    }
  }

  async function handleRemove() {
    setPending(true);
    try {
      const result = await removeFromCart(item.id);
      if (result.success) {
        await onCartUpdate();
      } else {
        toast.error(
          result.error ?? "No se pudo eliminar el producto del carrito",
        );
      }
    } catch (err) {
      console.error("handleRemove:", err);
      toastActionError(err, "No se pudo eliminar el producto del carrito");
    } finally {
      setPending(false);
    }
  }

  return (
    <CartLineRowLayout
      imageUrl={imageUrl}
      productName={productName}
      unitPrice={unitPrice}
      subtotal={subtotal}
      lineLabel={item.transactionType === "rental" ? "Alquiler" : null}
      warnings={
        <>
          {warnings.isUnavailable && (
            <span className="inline-block text-xs text-destructive font-medium mt-1">
              Ya no está disponible
            </span>
          )}
          {warnings.isOutOfStock && (
            <span className="inline-block text-xs text-destructive font-medium mt-1">
              Sin stock
            </span>
          )}
          {warnings.quantityExceedsStock && (
            <span className="inline-block text-xs text-amber-600 dark:text-amber-400 font-medium mt-1">
              Solo quedan {warnings.availableStock}
            </span>
          )}
        </>
      }
      quantityControl={
        availableStock === 0 ? (
          <span className="text-xs text-muted-foreground">
            Cantidad: {localQty}
          </span>
        ) : (
          <Select
            value={String(localQty)}
            onValueChange={handleQuantitySelect}
            disabled={pending}
          >
            <SelectTrigger
              className="h-7 w-16 text-sm"
              aria-label={`Cantidad de ${productName}`}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Array.from({ length: maxQty }, (_, i) => i + 1).map((n) => (
                <SelectItem key={n} value={String(n)}>
                  {n}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )
      }
      onRemove={handleRemove}
      removeDisabled={pending}
    />
  );
}
