type DiscountWindow = {
  discount: number | null;
  discountStartsAt: Date | string | null;
  discountEndsAt: Date | string | null;
};

function toTime(value: Date | string | null): number | null {
  if (value == null) return null;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? null : time;
}

/**
 * Whether the product is discounted at some point of the campaign: it has a
 * discount, and its window overlaps the campaign's. Client-safe.
 */
export function discountsDuring(
  product: DiscountWindow,
  campaign: { startsAt: Date; endsAt: Date },
): boolean {
  if (!product.discount) return false;
  const startsAt = toTime(product.discountStartsAt);
  const endsAt = toTime(product.discountEndsAt);
  if (startsAt != null && startsAt >= campaign.endsAt.getTime()) return false;
  if (endsAt != null && endsAt <= campaign.startsAt.getTime()) return false;
  return true;
}
