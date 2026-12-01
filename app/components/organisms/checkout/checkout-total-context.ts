"use client";

import { createContext, useContext } from "react";

/**
 * The total the checkout is showing right now. Whatever confirms the order
 * sends it along, so the server can refuse to charge a different one.
 */
export const CheckoutTotalContext = createContext<number | undefined>(
  undefined,
);

export function useCheckoutTotal() {
  return useContext(CheckoutTotalContext);
}
