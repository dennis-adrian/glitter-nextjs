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
  return roundToCents(result);
}

/**
 * To two decimals, half up. Shifting the decimal point in the number's text
 * instead of multiplying by 100 keeps a half cent a half cent: 1.005 * 100
 * is 100.49999999999999 in binary, which rounds down to 1.00.
 */
function roundToCents(value: number): number {
  const [mantissa, exponent = "0"] = String(value).split("e");
  const cents = Math.round(Number(`${mantissa}e${Number(exponent) + 2}`));
  return Number(`${cents}e-2`);
}
