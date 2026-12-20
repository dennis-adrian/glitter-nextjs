export const ORDER_TAB_VALUES = [
  "pending",
  "payment_verification",
  "paid",
  "preparing",
  "ready",
  "delivered",
  "cancelled",
] as const;

export type OrderTabValue = (typeof ORDER_TAB_VALUES)[number];
