import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import {
  STAND_OPENING_TRIGGERS,
  type StandOpeningTrigger,
} from "@/app/lib/stands/stand-openings";

/**
 * Proof that a stand save really opened these stands, for these reasons.
 *
 * The stand actions sign what they found after their write committed; the
 * notice's preview and send take only this receipt, so a browser cannot name
 * stands or reasons of its own. Stands still have to be `available` when the
 * notice is written: the receipt says what opened, not what is still free.
 *
 * Bound to the admin who saved and to the festival, and valid for a day:
 * the dialog that holds it is open for minutes.
 *
 * The MAC key is derived from `CLERK_SECRET_KEY` with a label for this use,
 * as visitor access tokens are; that key already lets its holder act as any
 * admin, which is more than a receipt grants.
 */

const RECEIPT_CONTEXT = "glitter:stand-opening-receipt:v1";

export const STAND_OPENING_RECEIPT_TTL_MS = 24 * 60 * 60 * 1000;

/** Far above a real one (500 stands is about 8 KB). */
const MAX_RECEIPT_LENGTH = 64 * 1024;

export type StandOpeningClaim = {
  festivalId: number;
  actorUserId: number;
  stands: { id: number; triggers: StandOpeningTrigger[] }[];
};

type Payload = {
  f: number;
  a: number;
  /** [stand id, trigger bitmask in STAND_OPENING_TRIGGERS order]. */
  s: [number, number][];
  /** Expiry, epoch milliseconds. */
  x: number;
};

function signingKey(): Buffer {
  const secret = process.env.CLERK_SECRET_KEY;
  if (!secret) {
    throw new Error("CLERK_SECRET_KEY is required to sign stand openings");
  }
  return createHmac("sha256", secret).update(RECEIPT_CONTEXT).digest();
}

function mac(body: string): Buffer {
  return createHmac("sha256", signingKey()).update(body).digest();
}

function maskOf(triggers: readonly StandOpeningTrigger[]) {
  return STAND_OPENING_TRIGGERS.reduce(
    (mask, trigger, bit) =>
      triggers.includes(trigger) ? mask | (1 << bit) : mask,
    0,
  );
}

function triggersOf(mask: number): StandOpeningTrigger[] {
  return STAND_OPENING_TRIGGERS.filter((_, bit) => (mask & (1 << bit)) !== 0);
}

export function signStandOpening(
  claim: StandOpeningClaim,
  now: number = Date.now(),
): string {
  const payload: Payload = {
    f: claim.festivalId,
    a: claim.actorUserId,
    s: claim.stands.map((stand) => [stand.id, maskOf(stand.triggers)]),
    x: now + STAND_OPENING_RECEIPT_TTL_MS,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${mac(body).toString("base64url")}`;
}

function isPositiveInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

/**
 * The opening when the receipt is genuine, unexpired and was issued to
 * `actorUserId`; null otherwise. Never throws on malformed input.
 */
export function verifyStandOpening(
  receipt: unknown,
  actorUserId: number,
  now: number = Date.now(),
): StandOpeningClaim | null {
  if (typeof receipt !== "string" || receipt.length > MAX_RECEIPT_LENGTH) {
    return null;
  }
  const [body, signature, extra] = receipt.split(".");
  if (!body || !signature || extra !== undefined) return null;

  const expected = mac(body);
  const presented = Buffer.from(signature, "base64url");
  // timingSafeEqual throws on a length mismatch, and the length is not secret.
  if (presented.length !== expected.length) return null;
  if (!timingSafeEqual(presented, expected)) return null;

  let payload: Payload;
  try {
    payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (
    !payload ||
    !isPositiveInt(payload.f) ||
    !isPositiveInt(payload.a) ||
    typeof payload.x !== "number" ||
    !Array.isArray(payload.s) ||
    payload.s.length === 0
  ) {
    return null;
  }
  if (payload.x <= now || payload.a !== actorUserId) return null;
  const stands: StandOpeningClaim["stands"] = [];
  for (const entry of payload.s) {
    if (!Array.isArray(entry) || !isPositiveInt(entry[0])) return null;
    const triggers = triggersOf(Number(entry[1]));
    if (triggers.length === 0) return null;
    stands.push({ id: entry[0], triggers });
  }
  return { festivalId: payload.f, actorUserId: payload.a, stands };
}
