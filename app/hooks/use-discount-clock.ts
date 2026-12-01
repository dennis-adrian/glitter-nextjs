"use client";

import { useEffect, useState } from "react";

type Bound = Date | string | null | undefined;

/** `setTimeout` fires at once past this delay (2^31 - 1 ms, about 24 days). */
const MAX_TIMEOUT_MS = 2_147_483_647;

function toTime(bound: Bound): number | null {
  if (bound == null) return null;
  const time = bound instanceof Date ? bound.getTime() : Date.parse(bound);
  return Number.isNaN(time) ? null : time;
}

type DiscountWindow = {
  discountStartsAt?: Bound;
  discountEndsAt?: Bound;
};

/**
 * The instant a mounted component should price products at. It moves when
 * any of their discount windows opens or closes and when the page comes back
 * from the background, so a card, cart or checkout left open never keeps
 * advertising a discount that ended (or hides one that started). Products
 * without a window never schedule anything.
 *
 * Display only: what an order charges is decided on the server.
 */
export function useDiscountsClock(products: readonly DiscountWindow[]): Date {
  const [now, setNow] = useState(() => new Date());
  // A string, so a new array of the same products does not re-run the effect.
  const bounds = products
    .flatMap((product) => [
      toTime(product.discountStartsAt),
      toTime(product.discountEndsAt),
    ])
    .filter((time): time is number => time != null)
    .sort((a, b) => a - b)
    .join(",");

  useEffect(() => {
    if (!bounds) return;

    const refresh = () => setNow(new Date());
    const current = Date.now();
    const next = bounds
      .split(",")
      .map(Number)
      .find((time) => time > current);
    // A boundary further away than a timer can hold wakes up early and
    // schedules again, because `now` changes and the effect re-runs.
    const timer =
      next == null
        ? null
        : setTimeout(refresh, Math.min(next - current, MAX_TIMEOUT_MS));

    // Timers are throttled or dropped while a tab is hidden or the phone
    // sleeps; catch up as soon as the page is looked at again.
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", refresh);

    return () => {
      if (timer != null) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", refresh);
    };
  }, [bounds, now]);

  return now;
}

/** `useDiscountsClock` for a single product. */
export function useDiscountClock(product: DiscountWindow): Date {
  return useDiscountsClock([product]);
}
