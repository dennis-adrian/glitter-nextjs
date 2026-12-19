import {
  BaseProduct,
  ProductVariantWithSelections,
} from "@/app/lib/products/definitions";
import {
  toConcreteStoreCategory,
  type StoreCategory,
  type StoreCategoryScope,
} from "@/app/lib/store/category";
import {
  AdminOrderListRow,
  OrderBundleWithItems,
  OrderItemWithRelations,
  OrderStatus,
  OrderWithRelations,
} from "./definitions";

export function getOrderItemCount(order: OrderWithRelations): number {
  const itemQuantities = order.orderItems.map((item) => item.quantity);
  return itemQuantities.reduce((acc, quantity) => acc + quantity, 0);
}

/**
 * Describes a complete order under one scope. Effective lines already exclude
 * zeroed quantities, so a fully returned line never marks an order as mixed.
 */
export function toAdminOrderListRow(
  order: OrderWithRelations,
  scope: StoreCategoryScope,
): AdminOrderListRow {
  const positiveLines = order.orderItems.filter((item) => item.quantity > 0);
  const storeCategories = [
    ...new Set(positiveLines.map((item) => item.storeCategoryAtPurchase)),
  ] as StoreCategory[];
  const category = toConcreteStoreCategory(scope);
  const scopedLines =
    category == null
      ? positiveLines
      : positiveLines.filter(
          (item) => item.storeCategoryAtPurchase === category,
        );

  return {
    ...order,
    storeCategories,
    scopedSubtotal: scopedLines.reduce(
      (total, item) => total + item.quantity * item.priceAtPurchase,
      0,
    ),
    isMixedCategory: storeCategories.length > 1,
  };
}

export function hasPreorders(order: OrderWithRelations): boolean {
  const presaleItems = order.orderItems.find(
    (item) => item.product.status === "presale",
  );
  return !!presaleItems;
}

export function getOrderStatusLabel(status: OrderStatus): string {
  switch (status) {
    case "pending":
      return "Pendiente";
    case "payment_verification":
      return "Pago en verificación";
    case "processing":
      return "En proceso";
    case "delivered":
      return "Entregado";
    case "cancelled":
      return "Cancelado";
    case "paid":
      return "Pagado";
    case "preparing":
      return "En preparación";
    case "ready":
      return "Listo para entregar";
    default:
      return "Desconocido";
  }
}

export function validatedDiscount(
  price: number,
  discount: number,
  discountUnit: BaseProduct["discountUnit"],
): number {
  switch (discountUnit) {
    case "percentage":
      return Math.min(Math.max(discount, 0), 100);
    case "amount":
      return Math.min(Math.max(discount, 0), price);
    default:
      return 0;
  }
}

export function getRentalPriceAtPurchase(
  product: Pick<BaseProduct, "rentalPrice">,
): number {
  if (product.rentalPrice == null) {
    throw new Error("Missing rental price");
  }
  return product.rentalPrice;
}

type DiscountWindowBound = Date | string | null | undefined;

/**
 * What a discount needs to be priced. The window bounds are optional and
 * accept strings because guest carts keep products in localStorage, where
 * dates come back as ISO strings and older entries lack the fields.
 */
export type DiscountedProduct = Pick<
  BaseProduct,
  "price" | "discount" | "discountUnit"
> & {
  discountStartsAt?: DiscountWindowBound;
  discountEndsAt?: DiscountWindowBound;
};

export type ActiveDiscount = {
  /** Clamped to the price (amount) or to 100 (percentage); always above 0. */
  value: number;
  unit: BaseProduct["discountUnit"];
};

function toTimestamp(bound: DiscountWindowBound): number | null {
  if (bound == null) return null;
  const time = bound instanceof Date ? bound.getTime() : Date.parse(bound);
  return Number.isNaN(time) ? null : time;
}

/**
 * The single rule for whether a product's discount applies at `now`: the
 * discount is non-zero and `now` falls inside
 * `[discountStartsAt, discountEndsAt)`. A missing bound is open, so a
 * discount with no dates applies until it is removed.
 *
 * Every price and every discount label goes through here. Server code that
 * charges (order creation, adjustments) runs it on the server clock; a
 * browser only ever uses it to display.
 */
export function getActiveDiscount(
  product: DiscountedProduct,
  now: Date = new Date(),
): ActiveDiscount | null {
  if (!product.discount) return null;

  const time = now.getTime();
  const startsAt = toTimestamp(product.discountStartsAt);
  const endsAt = toTimestamp(product.discountEndsAt);
  if (startsAt != null && time < startsAt) return null;
  if (endsAt != null && time >= endsAt) return null;

  const value = validatedDiscount(
    product.price,
    product.discount,
    product.discountUnit,
  );
  return value > 0 ? { value, unit: product.discountUnit } : null;
}

export function getLineUnitPrice(
  product: BaseProduct,
  variant: Pick<ProductVariantWithSelections, "price"> | null | undefined,
  transactionType: "purchase" | "rental" = "purchase",
  now: Date = new Date(),
): number {
  if (transactionType === "rental") {
    return getRentalPriceAtPurchase(product);
  }
  return getProductPriceAtPurchase(product, variant, now);
}

export function getProductPriceAtPurchase(
  product: DiscountedProduct,
  variant?: Pick<ProductVariantWithSelections, "price"> | null,
  now: Date = new Date(),
): number {
  // A variant with a price of its own is discounted like the product is:
  // the discount comes off whichever price the line is sold at.
  const ownPrice = variant?.price ?? null;
  const basePrice = ownPrice ?? product.price;
  const discount = getActiveDiscount({ ...product, price: basePrice }, now);
  if (!discount) return basePrice;

  if (discount.unit === "percentage")
    return basePrice * (1 - discount.value / 100);
  // An amount is checked against the product's price when it is saved, not
  // against every variant's. One that is not below a cheaper variant's own
  // price would give that variant away, so that variant keeps its price.
  if (ownPrice != null && discount.value >= ownPrice) return ownPrice;
  return basePrice - discount.value;
}

export function getOrderItemDisplayName(item: {
  product: Pick<BaseProduct, "name">;
  productNameAtPurchase?: string | null;
  productVariantLabel?: string | null;
}): string {
  const productName = item.productNameAtPurchase ?? item.product.name;
  if (!item.productVariantLabel) {
    return productName;
  }

  return `${productName} (${item.productVariantLabel})`;
}

/** Display name for compact order lists, naming the bundle a line belongs to. */
export function getOrderLineLabel(
  item: Parameters<typeof getOrderItemDisplayName>[0] & {
    bundleAllocation?: { orderBundle: { nameSnapshot: string } } | null;
  },
): string {
  const name = getOrderItemDisplayName(item);
  const bundleName = item.bundleAllocation?.orderBundle.nameSnapshot;
  return bundleName ? `${name} · Combo ${bundleName}` : name;
}

export type OrderBundleGroup = {
  bundle: OrderBundleWithItems;
  /** Current (effective) component lines. */
  items: OrderItemWithRelations[];
  /**
   * Complete bundles still in the order, or null once single components were
   * adjusted and the lines no longer form whole bundles.
   */
  wholeQuantity: number | null;
  /** What the remaining component lines cost, from their paid allocations. */
  paidTotal: number;
};

/**
 * Splits effective order lines into bundle groups and individual lines.
 * Groups whose components were all removed are dropped.
 */
export function splitOrderItemsByBundle(
  order: Pick<OrderWithRelations, "orderItems" | "bundles">,
): { bundles: OrderBundleGroup[]; items: OrderItemWithRelations[] } {
  const bundles = order.bundles ?? [];
  const bundleByItemId = new Map<number, OrderBundleWithItems>();
  for (const bundle of bundles) {
    for (const allocation of bundle.items) {
      bundleByItemId.set(allocation.orderItemId, bundle);
    }
  }
  const itemsById = new Map(order.orderItems.map((item) => [item.id, item]));
  const groups = bundles.flatMap((bundle) => {
    const items = bundle.items
      .map((allocation) => itemsById.get(allocation.orderItemId))
      .filter((item): item is OrderItemWithRelations => item != null);
    if (items.length === 0) return [];
    const counts = bundle.items.map((allocation) => {
      const quantity = itemsById.get(allocation.orderItemId)?.quantity ?? 0;
      return quantity / allocation.unitsPerBundle;
    });
    const wholeQuantity =
      counts.every((count) => count === counts[0]) &&
      Number.isInteger(counts[0])
        ? counts[0]
        : null;
    return [
      {
        bundle,
        items,
        wholeQuantity,
        paidTotal: items.reduce(
          (sum, item) => sum + item.priceAtPurchase * item.quantity,
          0,
        ),
      },
    ];
  });
  return {
    bundles: groups,
    items: order.orderItems.filter((item) => !bundleByItemId.has(item.id)),
  };
}

export type OrderBundleContent = {
  key: string;
  label: string;
  quantity: number;
};

/**
 * What a bundle holds, one entry per product and variant. Whole bundles list
 * the units in one bundle, so the text holds whatever the quantity; a bundle
 * whose components were adjusted lists what is left of it. A component whose
 * units were allocated different cents spans two lines but is one entry.
 */
export function getOrderBundleContents(
  group: OrderBundleGroup,
): OrderBundleContent[] {
  const itemsById = new Map(group.items.map((item) => [item.id, item]));
  const contents = new Map<string, OrderBundleContent>();
  const allocations = [...group.bundle.items].sort(
    (a, b) => a.orderItemId - b.orderItemId,
  );
  for (const allocation of allocations) {
    const item = itemsById.get(allocation.orderItemId);
    if (!item) continue;
    const quantity =
      group.wholeQuantity == null ? item.quantity : allocation.unitsPerBundle;
    const key = JSON.stringify([item.productId, item.productVariantId]);
    const existing = contents.get(key);
    if (existing) existing.quantity += quantity;
    else
      contents.set(key, {
        key,
        label: getOrderItemDisplayName(item),
        quantity,
      });
  }
  return [...contents.values()];
}
