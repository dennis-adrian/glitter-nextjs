import { formatDisplayDate, formatTime } from "@/app/lib/formatters";
import { sortFestivalDates } from "@/app/lib/festivals/utils";

type PickupFestival = {
  name: string;
  status: string;
  locationLabel?: string | null;
  festivalDates: { startDate: Date; endDate: Date }[];
};

export type OrderPickupInfo = {
  festivalName: string;
  locationLabel: string | null;
  /** One line per remaining festival day, with its opening hours. */
  schedule: string[];
};

/**
 * Where a ready order can be collected while a festival is on: the Glitter
 * Merch stand, on the festival days that have not ended yet. Null when no
 * festival is active or all of its days are over, so a message never sends
 * a customer to a stand that is no longer there.
 */
export function getOrderPickupInfo(
  festival: PickupFestival | null | undefined,
  now: Date = new Date(),
): OrderPickupInfo | null {
  if (!festival || festival.status !== "active") return null;

  const remaining = sortFestivalDates(festival.festivalDates).filter(
    (date) => date.endDate.getTime() > now.getTime(),
  );
  if (remaining.length === 0) return null;

  return {
    festivalName: festival.name,
    locationLabel: festival.locationLabel?.trim() || null,
    schedule: remaining.map((date) => {
      const day = formatDisplayDate(date.startDate, {
        weekday: "long",
        day: "numeric",
        month: "long",
      });
      return `${day}, de ${formatTime(date.startDate)} a ${formatTime(date.endDate)}`;
    }),
  };
}
