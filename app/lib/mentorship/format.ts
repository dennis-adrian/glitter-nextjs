import { DateTime } from "luxon";

import { STORE_TIMEZONE } from "@/app/lib/formatters";
import { MENTORSHIP_DEFAULT_FESTIVAL } from "@/app/lib/mentorship/content";
import type {
  MentorshipCall,
  MentorshipCallState,
} from "@/app/lib/mentorship/definitions";

/**
 * Dates of the Programa de Apadrinamiento as the pages and emails say them.
 * Pure and client-safe; every instant is read on La Paz's clock.
 */

const laPaz = (date: Date) =>
  DateTime.fromJSDate(date, { zone: STORE_TIMEZONE }).setLocale("es");

/** "5 de diciembre". */
export function formatMentorshipDay(date: Date): string {
  return laPaz(date).toFormat("d 'de' LLLL");
}

/** "20 de diciembre de 2026". */
export function formatMentorshipDate(date: Date): string {
  return laPaz(date).toFormat("d 'de' LLLL 'de' yyyy");
}

/** A stored calendar date (yyyy-MM-dd): "8 de enero de 2027". */
export function formatMentorshipIsoDate(isoDate: string): string {
  return DateTime.fromISO(isoDate, { zone: "utc" })
    .setLocale("es")
    .toFormat("d 'de' LLLL 'de' yyyy");
}

/**
 * "entre el 5 y el 20 de diciembre de 2026", naming the month and the year
 * once when both ends share them.
 */
export function formatMentorshipPeriod(opensAt: Date, closesAt: Date): string {
  const { start, end } = periodEnds(opensAt, closesAt);
  return `entre el ${start} y el ${end}`;
}

/** The same days as the bases say them: "del 5 al 20 de diciembre de 2026". */
export function formatMentorshipRange(opensAt: Date, closesAt: Date): string {
  const { start, end } = periodEnds(opensAt, closesAt);
  return `del ${start} al ${end}`;
}

function periodEnds(opensAt: Date, closesAt: Date) {
  const open = laPaz(opensAt);
  const close = laPaz(closesAt);
  return {
    start:
      open.year !== close.year
        ? open.toFormat("d 'de' LLLL 'de' yyyy")
        : open.month !== close.month
          ? open.toFormat("d 'de' LLLL")
          : open.toFormat("d"),
    end: close.toFormat("d 'de' LLLL 'de' yyyy"),
  };
}

/** Today on La Paz's calendar, as yyyy-MM-dd. */
export function mentorshipToday(now: Date = new Date()): string {
  return laPaz(now).toISODate()!;
}

/** Applications are accepted from the opening instant through the closing one. */
export function mentorshipCallState(
  call: Pick<MentorshipCall, "applicationsOpenAt" | "applicationsCloseAt">,
  now: Date = new Date(),
): MentorshipCallState {
  const time = now.getTime();
  if (time < call.applicationsOpenAt.getTime()) return "upcoming";
  if (time <= call.applicationsCloseAt.getTime()) return "open";
  return "closed";
}

/** "2 cupos", "1 cupo". */
export function formatMentorshipSeats(places: number): string {
  return places === 1 ? "1 cupo" : `${places} cupos`;
}

/** "2 personas", "1 persona". */
export function formatMentorshipPlaces(places: number): string {
  return places === 1 ? "1 persona" : `${places} personas`;
}

/**
 * What the pages show, derived once from the round so the landing, the bases
 * buttons, the form and the emails say the same dates. `now` is injectable.
 */
export function mentorshipCallView(call: MentorshipCall, now = new Date()) {
  const state = mentorshipCallState(call, now);
  const opensOn = formatMentorshipDay(call.applicationsOpenAt);
  const closesOn = formatMentorshipDay(call.applicationsCloseAt);
  return {
    state,
    /** "5 de diciembre" */
    opensOn,
    /** "20 de diciembre" */
    closesOn,
    /** "20 de diciembre de 2026" */
    closesOnLong: formatMentorshipDate(call.applicationsCloseAt),
    /** "entre el 5 y el 20 de diciembre de 2026" */
    period: formatMentorshipPeriod(
      call.applicationsOpenAt,
      call.applicationsCloseAt,
    ),
    /** "del 5 al 20 de diciembre de 2026" */
    range: formatMentorshipRange(
      call.applicationsOpenAt,
      call.applicationsCloseAt,
    ),
    /** "2 cupos" */
    seats: formatMentorshipSeats(call.places),
    /** "8 de enero de 2027" */
    resultsOn: formatMentorshipIsoDate(call.resultsOn),
    /** "2 personas" */
    places: formatMentorshipPlaces(call.places),
    /** "el primer festival Glitter del 2027", or the festival's name. */
    festival: call.festivalName?.trim() || MENTORSHIP_DEFAULT_FESTIVAL,
    /** The main button's label, by the round's dates. */
    applyLabel:
      state === "upcoming"
        ? `Postulá desde el ${opensOn}`
        : state === "open"
          ? `Postulá hasta el ${closesOn}`
          : "Convocatoria cerrada",
  };
}

export type MentorshipCallView = ReturnType<typeof mentorshipCallView>;
