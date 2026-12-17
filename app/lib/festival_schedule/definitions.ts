import type { InferSelectModel } from "drizzle-orm";
import { DateTime } from "luxon";

import { STORE_TIMEZONE } from "@/app/lib/formatters";
import type { festivalScheduleItems } from "@/db/schema";

/**
 * A festival's public schedule ("Cronograma"): what happens on stage and in
 * the workshop room, and when. Shared types, limits, copy and the grouping
 * by day. Client-safe and pure.
 */

export type FestivalScheduleItem = InferSelectModel<
  typeof festivalScheduleItems
>;
export type ScheduleCategory = FestivalScheduleItem["category"];

/** What the public page and the admin list read. */
export type ScheduleEntry = Pick<
  FestivalScheduleItem,
  | "id"
  | "title"
  | "category"
  | "categoryLabel"
  | "description"
  | "location"
  | "startsAt"
  | "endsAt"
>;

export const SCHEDULE_TITLE_MAX = 120;
export const SCHEDULE_CATEGORY_LABEL_MAX = 40;
export const SCHEDULE_DESCRIPTION_MAX = 300;
export const SCHEDULE_LOCATION_MAX = 80;
export const POSTGRES_INT_MAX = 2_147_483_647;

/** Display order in the form. */
export const SCHEDULE_CATEGORIES = [
  "music",
  "dance",
  "talk",
  "workshop",
  "other",
] as const satisfies readonly ScheduleCategory[];

export const SCHEDULE_CATEGORY_LABELS: Record<ScheduleCategory, string> = {
  music: "Música",
  dance: "Danza",
  talk: "Charla",
  workshop: "Taller",
  other: "Actividad",
};

/** The word beside the title: the entry's own label, else its category's. */
export function scheduleEntryLabel(
  entry: Pick<ScheduleEntry, "category" | "categoryLabel">,
): string {
  return entry.categoryLabel?.trim() || SCHEDULE_CATEGORY_LABELS[entry.category];
}

export type ScheduleResult =
  | { success: true; message: string }
  | { success: false; message: string };

export const SCHEDULE_COPY = {
  title: "Cronograma",
  adminSubtitle:
    "Música, danza, charlas, talleres y todo lo que pasa en el festival, con su hora. Se publica en la página del festival.",
  publicLead: "Música, talleres y presentaciones del festival, día por día.",
  empty: "Todavía no hay nada en el cronograma.",
  noDates:
    "Este festival no tiene fechas. Agregalas en los datos del festival para armar el cronograma.",
  add: "Agregar al cronograma",
  unauthorized: "No tenés permiso para hacer esto.",
  genericError: "No pudimos guardar los cambios. Intentá de nuevo.",
  festivalNotFound: "No encontramos ese festival. Actualizá la página.",
  entryNotFound: "Esa entrada ya no existe. Actualizá la página.",
  dayNotInFestival: "Elegí uno de los días del festival.",
  created: "Agregado al cronograma.",
  saved: "Cambios guardados.",
  removed: "Quitado del cronograma.",
} as const;

const DAY_FORMAT = "yyyy-MM-dd";
const TIME_FORMAT = "HH:mm";

/** The instant's La Paz calendar day, as "yyyy-MM-dd". */
export function scheduleDayKey(date: Date): string {
  return DateTime.fromJSDate(date, { zone: STORE_TIMEZONE }).toFormat(
    DAY_FORMAT,
  );
}

/** The instant's La Paz time, as a `type="time"` value ("HH:mm"). */
export function scheduleTimeValue(date: Date): string {
  return DateTime.fromJSDate(date, { zone: STORE_TIMEZONE }).toFormat(
    TIME_FORMAT,
  );
}

/** "sábado 19 de diciembre", on La Paz's calendar. */
export function scheduleDayLabel(dayKey: string): string {
  const day = DateTime.fromFormat(dayKey, DAY_FORMAT, {
    zone: STORE_TIMEZONE,
  }).setLocale("es");
  return day.isValid ? day.toFormat("cccc d 'de' LLLL") : dayKey;
}

/**
 * A day ("yyyy-MM-dd") and a time ("HH:mm") as the instant on La Paz's
 * clock, wherever the admin's browser thinks it is. Null when either is
 * malformed or names a day that does not exist.
 */
export function parseScheduleInstant(day: string, time: string): Date | null {
  const parsed = DateTime.fromFormat(
    `${day} ${time}`,
    `${DAY_FORMAT} ${TIME_FORMAT}`,
    { zone: STORE_TIMEZONE },
  );
  return parsed.isValid ? parsed.toJSDate() : null;
}

/** The festival's days as La Paz calendar days, deduped and in order. */
export function festivalDayKeys(
  dates: readonly { startDate: Date }[],
): string[] {
  return [...new Set(dates.map((date) => scheduleDayKey(date.startDate)))].sort();
}

export type ScheduleDay<T extends Pick<ScheduleEntry, "startsAt">> = {
  /** "yyyy-MM-dd" on La Paz's calendar. */
  day: string;
  label: string;
  entries: T[];
};

/**
 * The entries by La Paz day, days in order and each day's entries by start
 * time. Entries that start together keep the order they were given in.
 */
export function groupScheduleByDay<T extends Pick<ScheduleEntry, "startsAt">>(
  entries: readonly T[],
): ScheduleDay<T>[] {
  const byDay = new Map<string, T[]>();
  const sorted = entries
    .map((entry, index) => ({ entry, index }))
    .sort(
      (a, b) =>
        a.entry.startsAt.getTime() - b.entry.startsAt.getTime() ||
        a.index - b.index,
    );
  for (const { entry } of sorted) {
    const day = scheduleDayKey(entry.startsAt);
    const list = byDay.get(day);
    if (list) list.push(entry);
    else byDay.set(day, [entry]);
  }
  return [...byDay.entries()].map(([day, list]) => ({
    day,
    label: scheduleDayLabel(day),
    entries: list,
  }));
}

/** Each distinct label once, in the order the schedule first uses it. */
export function scheduleLabels(
  entries: readonly Pick<ScheduleEntry, "category" | "categoryLabel">[],
): string[] {
  return [...new Set(entries.map(scheduleEntryLabel))];
}
