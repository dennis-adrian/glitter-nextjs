import { DateTime } from "luxon";

import { formatDateTime } from "@/app/lib/formatters";

/** "Termina el 6 dic 2026, 11:59 p. m.", on La Paz's clock. Client-safe. */
export function campaignEndsLabel(endsAt: Date): string {
  return `Termina el ${formatDateTime(endsAt)}`;
}

/** "1 dic 2026, 12:00 a. m. – 7 dic 2026, 12:00 a. m." */
export function campaignWindowLabel(startsAt: Date, endsAt: Date): string {
  return `${formatDateTime(startsAt, DateTime.DATETIME_MED)} – ${formatDateTime(endsAt, DateTime.DATETIME_MED)}`;
}
