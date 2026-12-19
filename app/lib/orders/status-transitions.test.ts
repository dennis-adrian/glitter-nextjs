import { describe, expect, it } from "vitest";

import {
  canCancelOrderStatus,
  canTransitionOrderStatus,
  isPaidOrderStatus,
} from "@/app/lib/orders/status-transitions";

describe("canTransitionOrderStatus", () => {
  it("allows active operational transitions", () => {
    expect(canTransitionOrderStatus("pending", "processing")).toBe(true);
    expect(canTransitionOrderStatus("payment_verification", "processing")).toBe(
      true,
    );
    expect(canTransitionOrderStatus("payment_verification", "paid")).toBe(true);
    expect(canTransitionOrderStatus("paid", "delivered")).toBe(true);
  });

  it("moves a paid order through preparation, letting steps be skipped", () => {
    expect(canTransitionOrderStatus("paid", "preparing")).toBe(true);
    expect(canTransitionOrderStatus("preparing", "ready")).toBe(true);
    expect(canTransitionOrderStatus("ready", "delivered")).toBe(true);
    expect(canTransitionOrderStatus("paid", "ready")).toBe(true);
    expect(canTransitionOrderStatus("preparing", "delivered")).toBe(true);
  });

  it("keeps preparation for paid orders and never moves it backwards", () => {
    expect(canTransitionOrderStatus("pending", "preparing")).toBe(false);
    expect(canTransitionOrderStatus("payment_verification", "ready")).toBe(
      false,
    );
    expect(canTransitionOrderStatus("ready", "preparing")).toBe(false);
    expect(canTransitionOrderStatus("preparing", "paid")).toBe(false);
    expect(canTransitionOrderStatus("delivered", "ready")).toBe(false);
  });

  it("locks terminal states and rejects backwards transitions", () => {
    expect(canTransitionOrderStatus("delivered", "paid")).toBe(false);
    expect(canTransitionOrderStatus("cancelled", "pending")).toBe(false);
    expect(canTransitionOrderStatus("paid", "pending")).toBe(false);
  });

  it("allows cancel only before paid", () => {
    expect(canCancelOrderStatus("pending")).toBe(true);
    expect(canCancelOrderStatus("payment_verification")).toBe(true);
    expect(canCancelOrderStatus("processing")).toBe(true);
    expect(canCancelOrderStatus("paid")).toBe(false);
    expect(canCancelOrderStatus("preparing")).toBe(false);
    expect(canCancelOrderStatus("ready")).toBe(false);
    expect(canCancelOrderStatus("delivered")).toBe(false);
    expect(canCancelOrderStatus("cancelled")).toBe(false);
  });
});

describe("isPaidOrderStatus", () => {
  it("covers every status from paid to delivered", () => {
    expect(isPaidOrderStatus("paid")).toBe(true);
    expect(isPaidOrderStatus("preparing")).toBe(true);
    expect(isPaidOrderStatus("ready")).toBe(true);
    expect(isPaidOrderStatus("delivered")).toBe(true);
    expect(isPaidOrderStatus("pending")).toBe(false);
    expect(isPaidOrderStatus("payment_verification")).toBe(false);
    expect(isPaidOrderStatus("processing")).toBe(false);
    expect(isPaidOrderStatus("cancelled")).toBe(false);
  });
});
