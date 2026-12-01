import { validatedDiscount } from "@/app/lib/orders/utils";
import type { BaseProduct } from "@/app/lib/products/definitions";

/**
 * What a product costs with its discount applied, or `null` when it has
 * none. It ignores the discount's dates: the admin screens that use it show
 * what the price becomes while the discount runs, whenever that is. What a
 * customer is charged goes through `getProductPriceAtPurchase`, which does
 * check them. Pass a variant's own price to get that variant's. Client-safe.
 */
export function priceWithDiscount(
  price: number,
  discount: number | null | undefined,
  discountUnit: BaseProduct["discountUnit"],
): number | null {
  if (!Number.isFinite(price) || price < 0) return null;
  if (discount == null || !Number.isFinite(discount)) return null;
  const value = validatedDiscount(price, discount, discountUnit);
  if (value <= 0) return null;
  const result =
    discountUnit === "percentage" ? price * (1 - value / 100) : price - value;
  // Money has two decimals; floats would otherwise show 103.99999.
  return Math.round(result * 100) / 100;
}
