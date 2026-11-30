import { describe, expect, it } from "vitest";

import { toStoreDateTimeLocal } from "@/app/lib/schedule-time";
import {
  isDiscountWindowOrdered,
  parseDiscountWindowBound,
} from "@/app/lib/products/discount-window";

describe("parseDiscountWindowBound", () => {
  it("reads a datetime-local value as Bolivia time (UTC-4)", () => {
    expect(parseDiscountWindowBound("2026-12-06T23:59")).toEqual({
      ok: true,
      value: new Date("2026-12-07T03:59:00.000Z"),
    });
    expect(parseDiscountWindowBound("2026-12-07T00:00")).toEqual({
      ok: true,
      value: new Date("2026-12-07T04:00:00.000Z"),
    });
  });

  it("round-trips: what was typed is what the form shows again", () => {
    const parsed = parseDiscountWindowBound("2026-12-01T00:00");
    expect(parsed).toEqual({
      ok: true,
      value: new Date("2026-12-01T04:00:00.000Z"),
    });
    if (!parsed.ok || !parsed.value) throw new Error("expected an instant");
    expect(toStoreDateTimeLocal(parsed.value)).toBe("2026-12-01T00:00");
  });

  it("keeps open sides and untouched sides apart", () => {
    expect(parseDiscountWindowBound(null)).toEqual({ ok: true, value: null });
    expect(parseDiscountWindowBound("  ")).toEqual({ ok: true, value: null });
    expect(parseDiscountWindowBound(undefined)).toEqual({
      ok: true,
      value: undefined,
    });
  });

  it("passes instants through and rejects what it cannot read", () => {
    const instant = new Date("2026-12-07T04:00:00.000Z");
    expect(parseDiscountWindowBound(instant)).toEqual({
      ok: true,
      value: instant,
    });
    expect(parseDiscountWindowBound("el domingo")).toEqual({ ok: false });
    expect(parseDiscountWindowBound(new Date("nope"))).toEqual({ ok: false });
  });
});

describe("isDiscountWindowOrdered", () => {
  const start = new Date("2026-12-01T04:00:00.000Z");
  const end = new Date("2026-12-07T04:00:00.000Z");

  it("accepts any window with an open side", () => {
    expect(isDiscountWindowOrdered(null, null)).toBe(true);
    expect(isDiscountWindowOrdered(start, null)).toBe(true);
    expect(isDiscountWindowOrdered(undefined, end)).toBe(true);
  });

  it("requires the end to be after the start", () => {
    expect(isDiscountWindowOrdered(start, end)).toBe(true);
    expect(isDiscountWindowOrdered(end, start)).toBe(false);
    expect(isDiscountWindowOrdered(start, start)).toBe(false);
  });
});
