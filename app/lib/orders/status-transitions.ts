import type { OrderStatus } from "@/app/lib/orders/definitions";

const TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ["processing", "paid", "cancelled"],
  payment_verification: ["processing", "paid", "cancelled"],
  processing: ["paid", "cancelled"],
  // Preparation is optional: an order handed over on the spot goes straight
  // from paid to delivered.
  paid: ["preparing", "ready", "delivered"],
  preparing: ["ready", "delivered"],
  ready: ["delivered"],
  delivered: [],
  cancelled: [],
};

export function canTransitionOrderStatus(
  from: OrderStatus,
  to: OrderStatus,
): boolean {
  return TRANSITIONS[from].includes(to);
}

/**
 * Every status an order holds once its payment is confirmed. Revenue, returns
 * and profitability count all of them, not only `paid` and `delivered`.
 */
export const PAID_ORDER_STATUSES = [
  "paid",
  "preparing",
  "ready",
  "delivered",
] as const satisfies readonly OrderStatus[];

export function isPaidOrderStatus(status: OrderStatus): boolean {
  return (PAID_ORDER_STATUSES as readonly OrderStatus[]).includes(status);
}

export function canCancelOrderStatus(status: OrderStatus): boolean {
  return canTransitionOrderStatus(status, "cancelled");
}

/**
 * Upper bound for a single bulk status change. Each order is updated in its own
 * transaction, so this keeps one request from holding locks for too long.
 */
export const BULK_ORDER_STATUS_LIMIT = 100;
