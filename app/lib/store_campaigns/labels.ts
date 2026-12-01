import { DateTime } from "luxon";

import { formatDateTime } from "@/app/lib/formatters";

/**
 * "Hasta el 6 de diciembre": the last day the campaign runs, on La Paz's
 * clock. The end is exclusive, so a campaign that ends at midnight on the 7th
 * runs through the 6th. Client-safe.
 */
export function campaignEndsLabel(endsAt: Date): string {
  const lastMoment = new Date(endsAt.getTime() - 1);
  return `Hasta el ${formatDateTime(lastMoment, { day: "numeric", month: "long" })}`;
}

/** "1 dic 2026, 12:00 a. m. – 7 dic 2026, 12:00 a. m." */
export function campaignWindowLabel(startsAt: Date, endsAt: Date): string {
  return `${formatDateTime(startsAt, DateTime.DATETIME_MED)} – ${formatDateTime(endsAt, DateTime.DATETIME_MED)}`;
}
