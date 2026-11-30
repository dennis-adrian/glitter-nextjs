import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useDiscountClock } from "@/app/hooks/use-discount-clock";
import { getActiveDiscount } from "@/app/lib/orders/utils";

const base = { price: 100, discount: 20, discountUnit: "percentage" as const };

describe("useDiscountClock", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-06T12:00:00.000Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("moves past the end of the window while mounted", () => {
    const product = {
      ...base,
      discountStartsAt: null,
      discountEndsAt: new Date("2026-12-06T12:01:00.000Z"),
    };
    const { result } = renderHook(() => useDiscountClock(product));
    expect(getActiveDiscount(product, result.current)).not.toBeNull();

    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(getActiveDiscount(product, result.current)).toBeNull();
  });

  it("moves past the start, then schedules the end", () => {
    const product = {
      ...base,
      discountStartsAt: "2026-12-06T12:01:00.000Z",
      discountEndsAt: "2026-12-06T12:05:00.000Z",
    };
    const { result } = renderHook(() => useDiscountClock(product));
    expect(getActiveDiscount(product, result.current)).toBeNull();

    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(getActiveDiscount(product, result.current)).not.toBeNull();

    act(() => {
      vi.advanceTimersByTime(4 * 60_000);
    });
    expect(getActiveDiscount(product, result.current)).toBeNull();
  });

  it("catches up when the page comes back from the background", () => {
    const product = {
      ...base,
      discountEndsAt: new Date("2026-12-06T12:01:00.000Z"),
    };
    const { result } = renderHook(() => useDiscountClock(product));
    // The timer never fired (a sleeping phone); only the clock moved.
    vi.setSystemTime(new Date("2026-12-06T13:00:00.000Z"));
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(getActiveDiscount(product, result.current)).toBeNull();
  });

  it("schedules nothing for a product without a window", () => {
    renderHook(() => useDiscountClock(base));
    expect(vi.getTimerCount()).toBe(0);
  });
});
