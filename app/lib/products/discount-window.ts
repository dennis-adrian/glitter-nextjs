import { parseStoreDateTimeLocal } from "@/app/lib/schedule-time";

/**
 * One side of a discount window as the product form sends it: a
 * `datetime-local` value on Bolivia's clock ("2026-12-06T23:59"), an instant,
 * or nothing for an open side.
 */
export type DiscountWindowInput = Date | string | null | undefined;

export const DISCOUNT_WINDOW_INVALID_DATE =
  "Revisá la fecha y la hora de la vigencia del descuento.";
export const DISCOUNT_WINDOW_ORDER_ERROR =
  "La vigencia del descuento tiene que terminar después de que empieza.";

/**
 * Reads one side of the window. The browser never converts it: the wall-clock
 * string travels as typed and is read here as La Paz time (UTC-4, no daylight
 * saving), so an admin on a laptop set to another zone still gets the Bolivian
 * hour they picked. `undefined` means the side is not being changed.
 */
export function parseDiscountWindowBound(
  value: DiscountWindowInput,
): { ok: true; value: Date | null | undefined } | { ok: false } {
  if (value === undefined) return { ok: true, value: undefined };
  if (value === null) return { ok: true, value: null };
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? { ok: false } : { ok: true, value };
  }
  if (value.trim() === "") return { ok: true, value: null };
  const parsed = parseStoreDateTimeLocal(value.trim());
  return parsed ? { ok: true, value: parsed } : { ok: false };
}

/** Mirrors the table's check: with both sides set, the end is after the start. */
export function isDiscountWindowOrdered(
  startsAt: Date | null | undefined,
  endsAt: Date | null | undefined,
): boolean {
  if (startsAt == null || endsAt == null) return true;
  return endsAt.getTime() > startsAt.getTime();
}
