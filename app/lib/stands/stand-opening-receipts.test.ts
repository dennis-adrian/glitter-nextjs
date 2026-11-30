// @vitest-environment node
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  signStandOpening,
  STAND_OPENING_RECEIPT_TTL_MS,
  verifyStandOpening,
} from "@/app/lib/stands/stand-opening-receipts";

const NOW = Date.UTC(2026, 10, 30, 20, 0, 0);
const claim = {
  festivalId: 3,
  actorUserId: 7,
  stands: [
    { id: 11, triggers: ["enabled" as const, "category_changed" as const] },
    { id: 12, triggers: ["subcategories_loosened" as const] },
  ],
};

describe("stand opening receipts", () => {
  beforeAll(() => {
    process.env.CLERK_SECRET_KEY ??= "receipt-unit-test";
  });

  it("round-trips the opening for the admin who saved", () => {
    const receipt = signStandOpening(claim, NOW);
    expect(verifyStandOpening(receipt, 7, NOW + 60_000)).toEqual(claim);
  });

  it("refuses another admin, an expired receipt and junk", () => {
    const receipt = signStandOpening(claim, NOW);
    expect(verifyStandOpening(receipt, 8, NOW)).toBeNull();
    expect(
      verifyStandOpening(receipt, 7, NOW + STAND_OPENING_RECEIPT_TTL_MS),
    ).toBeNull();
    for (const junk of [
      undefined,
      42,
      "",
      "a.b.c",
      "abc",
      "x".repeat(70_000),
    ]) {
      expect(verifyStandOpening(junk, 7, NOW)).toBeNull();
    }
  });

  it("refuses any change to what was signed", () => {
    const [body, signature] = signStandOpening(claim, NOW).split(".");
    const payload = JSON.parse(Buffer.from(body!, "base64url").toString());
    for (const change of [
      { f: 4 },
      { a: 8 },
      { s: [[99, 1]] },
      { x: payload.x + STAND_OPENING_RECEIPT_TTL_MS },
    ]) {
      const forged = Buffer.from(
        JSON.stringify({ ...payload, ...change }),
      ).toString("base64url");
      expect(verifyStandOpening(`${forged}.${signature}`, 7, NOW)).toBeNull();
    }
  });
});
