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

/**
 * The instant a mounted component should price a product at. It moves when
 * the product's discount window opens or closes and when the page comes back
 * from the background, so a card left open never keeps advertising a discount
 * that ended (or hides one that started). Products without a window never
 * schedule anything.
 *
 * Display only: what an order charges is decided on the server.
 */
export function useDiscountClock(product: {
  discountStartsAt?: Bound;
  discountEndsAt?: Bound;
}): Date {
  const [now, setNow] = useState(() => new Date());
  const startsAt = toTime(product.discountStartsAt);
  const endsAt = toTime(product.discountEndsAt);

  useEffect(() => {
    if (startsAt == null && endsAt == null) return;

    const refresh = () => setNow(new Date());
    const current = Date.now();
    const next = [startsAt, endsAt]
      .filter((time): time is number => time != null && time > current)
      .sort((a, b) => a - b)[0];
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
  }, [startsAt, endsAt, now]);

  return now;
}
