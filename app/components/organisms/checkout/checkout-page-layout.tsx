"use client";

import type { ReactNode } from "react";

import { useDiscountsClock } from "@/app/hooks/use-discount-clock";

import {
  checkoutTotal,
  type CheckoutBundleItem,
  type CheckoutLineItem,
} from "./checkout-line-item";
import { CheckoutTotalContext } from "./checkout-total-context";
import { CheckoutOrderSummary } from "./checkout-order-summary";
import { CheckoutPageHeader } from "./checkout-page-header";
import { CheckoutPresaleNotice } from "./checkout-presale-notice";

type CheckoutPageLayoutProps = {
  orderSummaryItems: CheckoutLineItem[];
  bundleItems?: CheckoutBundleItem[];
  presaleItems: CheckoutLineItem[];
  children: ReactNode;
};

export function CheckoutPageLayout({
  orderSummaryItems,
  bundleItems = [],
  presaleItems,
  children,
}: CheckoutPageLayoutProps) {
  // Priced here, on a clock, so a discount that ends while the page is open
  // drops out of the lines and the total, and the button sends what is shown.
  const now = useDiscountsClock(orderSummaryItems.map((item) => item.product));
  const total = checkoutTotal(orderSummaryItems, bundleItems, now);

  return (
    <CheckoutTotalContext.Provider value={total}>
      <div className="container p-3 pb-28 md:p-6 md:pb-6">
        <CheckoutPageHeader />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-6 mx-auto">
          <CheckoutOrderSummary
            items={orderSummaryItems}
            bundles={bundleItems}
            total={total}
            now={now}
          />
          <div className="flex flex-col gap-3 md:gap-6">
            <CheckoutPresaleNotice items={presaleItems} bundles={bundleItems} />
            {children}
          </div>
        </div>
      </div>
    </CheckoutTotalContext.Provider>
  );
}
