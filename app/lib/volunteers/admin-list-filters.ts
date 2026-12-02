import { DateTime } from "luxon";

import { STORE_TIMEZONE } from "@/app/lib/formatters";
import {
  VOLUNTEER_EXPERIENCE_OPTIONS,
  VOLUNTEER_EXPERIENCE_VALUES,
  type VolunteerExperience,
} from "@/app/lib/volunteers/definitions";
import {
  compareShiftsByStart,
  formatShiftWhenShort,
} from "@/app/lib/volunteers/format";

/**
 * Search, filters and order of Revisar's list and of "Por persona": what the
 * URL carries, so a narrowed list can be reloaded or shared and the
 * application open beside it flips through the same people in the same
 * order. Pure and client-safe; the SQL is in admin-task-queries.ts.
 */

/* ------------------------------------------------------------------ */
/* Order                                                               */
/* ------------------------------------------------------------------ */

export const VOLUNTEER_REVIEW_SORTS = [
  "antiguas",
  "nuevas",
  "turnos",
  "menores",
  "mayores",
  "nombre",
] as const;
export type VolunteerReviewSort = (typeof VOLUNTEER_REVIEW_SORTS)[number];
export const DEFAULT_VOLUNTEER_REVIEW_SORT: VolunteerReviewSort = "antiguas";

export const VOLUNTEER_PEOPLE_SORTS = [
  "sin-turnos",
  "nombre",
  "menores",
  "mayores",
  "turnos",
] as const;
export type VolunteerPeopleSort = (typeof VOLUNTEER_PEOPLE_SORTS)[number];
export const DEFAULT_VOLUNTEER_PEOPLE_SORT: VolunteerPeopleSort = "sin-turnos";

export const VOLUNTEER_LIST_SORT_LABELS: Record<
  VolunteerReviewSort | VolunteerPeopleSort,
  string
> = {
  antiguas: "Fecha: más antiguas primero",
  nuevas: "Fecha: más nuevas primero",
  turnos: "Turnos que puede: más primero",
  menores: "Edad: menores primero",
  mayores: "Edad: mayores primero",
  nombre: "Nombre: A a Z",
  "sin-turnos": "Sin turnos primero",
};

function parseSort<T extends string>(
  raw: unknown,
  sorts: readonly T[],
  fallback: T,
): T {
  return typeof raw === "string" && (sorts as readonly string[]).includes(raw)
    ? (raw as T)
    : fallback;
}

/** The `orden` param; anything else is the default (oldest first). */
export function parseVolunteerReviewSort(raw: unknown): VolunteerReviewSort {
  return parseSort(raw, VOLUNTEER_REVIEW_SORTS, DEFAULT_VOLUNTEER_REVIEW_SORT);
}

/** "Por persona"'s `orden`; anything else puts those without shifts first. */
export function parseVolunteerPeopleSort(raw: unknown): VolunteerPeopleSort {
  return parseSort(raw, VOLUNTEER_PEOPLE_SORTS, DEFAULT_VOLUNTEER_PEOPLE_SORT);
}

/* ------------------------------------------------------------------ */
/* Filters                                                             */
/* ------------------------------------------------------------------ */

export type VolunteerYesNo = "si" | "no";

export type VolunteerListFilters = {
  /** Name or email, every word of it. */
  query: string;
  ageMin: number | null;
  ageMax: number | null;
  /** Left a portfolio, CV or social link, or did not. */
  link: VolunteerYesNo | null;
  /** Authorised the use of their image, or did not. */
  image: VolunteerYesNo | null;
  /** Named any of these as their 1st or 2nd choice. */
  roleIds: number[];
  /** Marked at least one of these shifts. */
  shiftIds: number[];
  /** Ticked every one of these on the form. */
  skills: VolunteerExperience[];
  /** "Por persona" only: already holds a shift, or none yet. */
  assigned: "con" | "sin" | null;
};

export const NO_VOLUNTEER_LIST_FILTERS: VolunteerListFilters = {
  query: "",
  ageMin: null,
  ageMax: null,
  link: null,
  image: null,
  roleIds: [],
  shiftIds: [],
  skills: [],
  assigned: null,
};

export const VOLUNTEER_LIST_QUERY_MAX_LENGTH = 80;
/** More ids than a call has roles or shifts; the rest are dropped. */
const MAX_IDS = 30;
const MAX_AGE = 120;
const POSTGRES_INT_MAX = 2_147_483_647;

/** The URL's keys. `orden` is the sort; the rest are the filters. */
export const VOLUNTEER_LIST_PARAMS = {
  sort: "orden",
  query: "q",
  ageMin: "edadMin",
  ageMax: "edadMax",
  link: "enlace",
  image: "imagen",
  roleIds: "rol",
  shiftIds: "turno",
  skills: "habilidad",
  assigned: "asignados",
} as const;

type RawParams =
  | URLSearchParams
  | Record<string, string | string[] | undefined>;

function read(params: RawParams, key: string): string | undefined {
  if (params instanceof URLSearchParams) return params.get(key) ?? undefined;
  const raw = params[key];
  return Array.isArray(raw) ? raw[0] : raw;
}

function parseAge(raw: string | undefined): number | null {
  if (raw === undefined || !/^\d{1,3}$/.test(raw.trim())) return null;
  const age = Number(raw);
  return age <= MAX_AGE ? age : null;
}

function parseIds(raw: string | undefined): number[] {
  if (!raw) return [];
  const ids = raw
    .split(",")
    .filter((part) => /^\d{1,10}$/.test(part))
    .map(Number)
    .filter((id) => id > 0 && id <= POSTGRES_INT_MAX);
  return [...new Set(ids)].slice(0, MAX_IDS).sort((a, b) => a - b);
}

function parseYesNo(raw: string | undefined): VolunteerYesNo | null {
  return raw === "si" || raw === "no" ? raw : null;
}

/** The filters a query string names; whatever it does not, or names wrong, is off. */
export function parseVolunteerListFilters(
  params: RawParams,
  { people = false }: { people?: boolean } = {},
): VolunteerListFilters {
  const keys = VOLUNTEER_LIST_PARAMS;
  let ageMin = parseAge(read(params, keys.ageMin));
  let ageMax = parseAge(read(params, keys.ageMax));
  if (ageMin !== null && ageMax !== null && ageMin > ageMax) {
    [ageMin, ageMax] = [ageMax, ageMin];
  }
  const skills = (read(params, keys.skills) ?? "").split(",");
  const assigned = read(params, keys.assigned);
  return {
    query: (read(params, keys.query) ?? "")
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, VOLUNTEER_LIST_QUERY_MAX_LENGTH),
    ageMin,
    ageMax,
    link: parseYesNo(read(params, keys.link)),
    image: parseYesNo(read(params, keys.image)),
    roleIds: parseIds(read(params, keys.roleIds)),
    shiftIds: parseIds(read(params, keys.shiftIds)),
    // In the form's order, so the same choice always writes the same URL.
    skills: VOLUNTEER_EXPERIENCE_VALUES.filter((value) =>
      skills.includes(value),
    ),
    assigned:
      people && (assigned === "con" || assigned === "sin") ? assigned : null,
  };
}

/** The filters as query params, off ones left out. */
function filterParams(filters: VolunteerListFilters) {
  const keys = VOLUNTEER_LIST_PARAMS;
  const params = new URLSearchParams();
  if (filters.query) params.set(keys.query, filters.query);
  if (filters.ageMin !== null) params.set(keys.ageMin, String(filters.ageMin));
  if (filters.ageMax !== null) params.set(keys.ageMax, String(filters.ageMax));
  if (filters.link) params.set(keys.link, filters.link);
  if (filters.image) params.set(keys.image, filters.image);
  if (filters.roleIds.length > 0) {
    params.set(keys.roleIds, filters.roleIds.join(","));
  }
  if (filters.shiftIds.length > 0) {
    params.set(keys.shiftIds, filters.shiftIds.join(","));
  }
  if (filters.skills.length > 0) {
    params.set(keys.skills, filters.skills.join(","));
  }
  if (filters.assigned) params.set(keys.assigned, filters.assigned);
  return params;
}

/**
 * A list's query string, without the "?": the sort unless it is the default,
 * then the filters that are on. Empty for the plain list.
 */
export function volunteerListQuery(
  sort: string,
  defaultSort: string,
  filters: VolunteerListFilters = NO_VOLUNTEER_LIST_FILTERS,
): string {
  // Ids and skills are joined by commas, which read better left as they are.
  const query = filterParams(filters).toString().replace(/%2C/g, ",");
  if (sort === defaultSort) return query;
  const order = `${VOLUNTEER_LIST_PARAMS.sort}=${sort}`;
  return query ? `${order}&${query}` : order;
}

/** `path` with `query` (as `volunteerListQuery` builds it), if there is one. */
export function withListQuery(path: string, query: string) {
  if (!query) return path;
  return `${path}${path.includes("?") ? "&" : "?"}${query}`;
}

/** How many filters are on, the search aside; an age range counts once. */
export function countVolunteerListFilters(filters: VolunteerListFilters) {
  return (
    Number(filters.ageMin !== null || filters.ageMax !== null) +
    Number(filters.link !== null) +
    Number(filters.image !== null) +
    Number(filters.assigned !== null) +
    filters.roleIds.length +
    filters.shiftIds.length +
    filters.skills.length
  );
}

/** Whether the list is narrowed at all, by the search or a filter. */
export function hasVolunteerListFilters(filters: VolunteerListFilters) {
  return Boolean(filters.query) || countVolunteerListFilters(filters) > 0;
}

/* ------------------------------------------------------------------ */
/* What is on, in words                                                */
/* ------------------------------------------------------------------ */

export type VolunteerFilterOption = {
  id: number;
  label: string;
  /** A second line under the label: a shift's name. */
  detail?: string;
};

export type VolunteerFilterOptions = {
  roles: VolunteerFilterOption[];
  shifts: VolunteerFilterOption[];
};

/** The roles and shifts the filters offer: the call's active ones. */
export function volunteerFilterOptions(call: {
  roles: ReadonlyArray<{ id: number; name: string; isActive: boolean }>;
  shifts: ReadonlyArray<{
    id: number;
    label: string;
    startsAt: Date;
    endsAt: Date;
    isActive: boolean;
  }>;
}): VolunteerFilterOptions {
  return {
    roles: call.roles
      .filter((role) => role.isActive)
      .map((role) => ({ id: role.id, label: role.name })),
    shifts: call.shifts
      .filter((shift) => shift.isActive)
      .sort(compareShiftsByStart)
      .map((shift) => ({
        id: shift.id,
        label: formatShiftWhenShort(shift),
        detail: shift.label,
      })),
  };
}

export type VolunteerFilterChip = {
  key: string;
  label: string;
  /** The filters without this one. */
  without: VolunteerListFilters;
};

function ageLabel(min: number | null, max: number | null) {
  if (min !== null && max !== null) {
    return min === max ? `${min} años` : `${min} a ${max} años`;
  }
  return min !== null ? `Desde ${min} años` : `Hasta ${max} años`;
}

/**
 * One chip per filter that is on, each with the filters left once it is
 * removed. A role or shift the call no longer has is named by what it was
 * asked for, so it can still be taken off.
 */
export function volunteerFilterChips(
  filters: VolunteerListFilters,
  options: VolunteerFilterOptions,
): VolunteerFilterChip[] {
  const chips: VolunteerFilterChip[] = [];
  const name = (list: readonly VolunteerFilterOption[], id: number) =>
    list.find((option) => option.id === id)?.label;

  if (filters.ageMin !== null || filters.ageMax !== null) {
    chips.push({
      key: "edad",
      label: ageLabel(filters.ageMin, filters.ageMax),
      without: { ...filters, ageMin: null, ageMax: null },
    });
  }
  if (filters.link) {
    chips.push({
      key: "enlace",
      label: filters.link === "si" ? "Con enlace" : "Sin enlace",
      without: { ...filters, link: null },
    });
  }
  if (filters.image) {
    chips.push({
      key: "imagen",
      label:
        filters.image === "si" ? "Autorizó su imagen" : "No autorizó su imagen",
      without: { ...filters, image: null },
    });
  }
  if (filters.assigned) {
    chips.push({
      key: "asignados",
      label: filters.assigned === "sin" ? "Sin turnos" : "Con turnos",
      without: { ...filters, assigned: null },
    });
  }
  for (const id of filters.roleIds) {
    chips.push({
      key: `rol-${id}`,
      label: name(options.roles, id) ?? "Rol que ya no está",
      without: {
        ...filters,
        roleIds: filters.roleIds.filter((other) => other !== id),
      },
    });
  }
  for (const id of filters.shiftIds) {
    chips.push({
      key: `turno-${id}`,
      label: name(options.shifts, id) ?? "Turno que ya no está",
      without: {
        ...filters,
        shiftIds: filters.shiftIds.filter((other) => other !== id),
      },
    });
  }
  for (const skill of filters.skills) {
    chips.push({
      key: `habilidad-${skill}`,
      label: volunteerSkillLabel(skill),
      without: {
        ...filters,
        skills: filters.skills.filter((other) => other !== skill),
      },
    });
  }
  return chips;
}

/** A skill as the admin reads it: "Tiene cámara propia o iPhone". */
export function volunteerSkillLabel(skill: VolunteerExperience) {
  if (skill === "own_camera") return "Tiene cámara propia o iPhone";
  return (
    VOLUNTEER_EXPERIENCE_OPTIONS.find((option) => option.value === skill)
      ?.label ?? skill
  );
}

/* ------------------------------------------------------------------ */
/* For the queries                                                     */
/* ------------------------------------------------------------------ */

/**
 * The birth dates (yyyy-MM-dd, La Paz) an age range allows on `today`:
 * born on or before `bornOnOrBefore` to be at least `ageMin`, and after
 * `bornAfter` to be at most `ageMax`. Whole years, as `ageOn` counts them.
 */
export function birthdateBounds(
  filters: Pick<VolunteerListFilters, "ageMin" | "ageMax">,
  today: Date = new Date(),
): { bornOnOrBefore: string | null; bornAfter: string | null } {
  const now = DateTime.fromJSDate(today, { zone: STORE_TIMEZONE }).startOf(
    "day",
  );
  return {
    bornOnOrBefore:
      filters.ageMin === null
        ? null
        : now.minus({ years: filters.ageMin }).toISODate(),
    bornAfter:
      filters.ageMax === null
        ? null
        : now.minus({ years: filters.ageMax + 1 }).toISODate(),
  };
}

const ACCENTS: Record<string, string> = {
  á: "a",
  é: "e",
  í: "i",
  ó: "o",
  ú: "u",
  ü: "u",
};
/**
 * The letters `foldForSearch` folds and what each becomes, for SQL's
 * translate(). Capitals too: lower() leaves accented ones as they are under
 * a "C" collation.
 */
export const SEARCH_FOLD_FROM =
  Object.keys(ACCENTS).join("") + Object.keys(ACCENTS).join("").toUpperCase();
export const SEARCH_FOLD_TO = Object.values(ACCENTS).join("").repeat(2);

/** Lowercase and without accents, so "maria" finds "María". */
export function foldForSearch(text: string) {
  return text.toLowerCase().replace(/[áéíóúü]/g, (letter) => ACCENTS[letter]!);
}

/** The search's words, folded; each must be in the name or the email. */
export function searchWords(query: string): string[] {
  return foldForSearch(query).split(/\s+/).filter(Boolean).slice(0, 6);
}
