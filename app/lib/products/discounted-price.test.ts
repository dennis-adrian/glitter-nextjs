import { describe, expect, it } from "vitest";

import { priceWithDiscount } from "./discounted-price";

describe("priceWithDiscount", () => {
  it("takes a percentage off the price", () => {
    expect(priceWithDiscount(160, 35, "percentage")).toBe(104);
    expect(priceWithDiscount(95, 5, "percentage")).toBe(90.25);
  });

  it("takes an amount off the price", () => {
    expect(priceWithDiscount(98, 8, "amount")).toBe(90);
  });

  it("has nothing to show without a discount", () => {
    expect(priceWithDiscount(160, 0, "percentage")).toBeNull();
    expect(priceWithDiscount(160, null, "percentage")).toBeNull();
    expect(priceWithDiscount(160, Number.NaN, "amount")).toBeNull();
    expect(priceWithDiscount(Number.NaN, 10, "amount")).toBeNull();
  });

  it("never goes below zero", () => {
    expect(priceWithDiscount(50, 80, "amount")).toBe(0);
    expect(priceWithDiscount(50, 150, "percentage")).toBe(0);
  });

  it("rounds to cents", () => {
    expect(priceWithDiscount(19.99, 33, "percentage")).toBe(13.39);
    // A half cent goes up: 1.005 is 100.4999… once multiplied by 100.
    expect(priceWithDiscount(2.01, 50, "percentage")).toBe(1.01);
    expect(priceWithDiscount(0.03, 50, "percentage")).toBe(0.02);
  });
});
