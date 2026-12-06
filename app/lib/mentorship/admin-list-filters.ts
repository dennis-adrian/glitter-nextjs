import {
  MENTORSHIP_STATUS_FILTERS,
  type MentorshipStatusFilter,
} from "@/app/lib/mentorship/admin-definitions";
import {
  MENTORSHIP_REFERRAL_VALUES,
  type MentorshipReferralSource,
} from "@/app/lib/mentorship/definitions";
import { stateOptions } from "@/app/lib/utils";

/**
 * Search, filters, order and page of a round's applications: what the URL
 * carries, so a narrowed list can be reloaded or shared, and the application
 * opened from it leads back to the same list. Pure and client-safe; the SQL
 * is in admin-queries.ts.
 *
 * The keys are the ones the dashboard's server tables already write
 * (`query`, `sort`, `direction`, `limit`, `offset`), plus one per filter.
 */

export const MENTORSHIP_LIST_PARAMS = {
  status: "status",
  query: "query",
  departments: "department",
  referralSources: "referral",
  sort: "sort",
  direction: "direction",
  limit: "limit",
  offset: "offset",
} as const;

/** The only column the list sorts by: when the application arrived. */
export const MENTORSHIP_LIST_SORT_COLUMN = "createdAt";

export type MentorshipListDirection = "desc" | "asc";
/** Newest first, as the mockup shows the list. */
export const DEFAULT_MENTORSHIP_LIST_DIRECTION: MentorshipListDirection =
  "desc";

export const MENTORSHIP_LIST_DIRECTION_LABELS: Record<
  MentorshipListDirection,
  string
> = {
  desc: "Más recientes primero",
  asc: "Más antiguas primero",
};

export const MENTORSHIP_ADMIN_PAGE_SIZES = [25, 50, 100] as const;
export const DEFAULT_MENTORSHIP_PAGE_SIZE = 25;
export const MENTORSHIP_LIST_QUERY_MAX_LENGTH = 80;
/** Largest Postgres int4; a bigger offset or id would make the query throw. */
export const POSTGRES_INT_MAX = 2_147_483_647;

const DEPARTMENTS: readonly string[] = stateOptions.map(
  (option) => option.value,
);

export type MentorshipListFilters = {
  status: MentorshipStatusFilter;
  /** Name, artist name or email: every word of it. */
  query: string;
  /** Lives in any of these; none means everywhere. */
  departments: string[];
  /** Heard of the program through any of these. */
  referralSources: MentorshipReferralSource[];
  direction: MentorshipListDirection;
  limit: number;
  offset: number;
};

export const NO_MENTORSHIP_LIST_FILTERS: MentorshipListFilters = {
  status: "all",
  query: "",
  departments: [],
  referralSources: [],
  direction: DEFAULT_MENTORSHIP_LIST_DIRECTION,
  limit: DEFAULT_MENTORSHIP_PAGE_SIZE,
  offset: 0,
};

type RawParams =
  | URLSearchParams
  | Record<string, string | string[] | undefined>;

function readAll(params: RawParams, key: string): string[] {
  if (params instanceof URLSearchParams) return params.getAll(key);
  const raw = params[key];
  return Array.isArray(raw) ? raw : raw === undefined ? [] : [raw];
}

function read(params: RawParams, key: string): string | undefined {
  return readAll(params, key)[0];
}

/** The values the URL names among `allowed`, once each, in `allowed`'s order. */
function parseChoices<T extends string>(
  raw: readonly string[],
  allowed: readonly T[],
): T[] {
  // A table filter repeats its key; a hand-written link may use commas.
  const named = new Set(raw.flatMap((value) => value.split(",")));
  return allowed.filter((value) => named.has(value));
}

function parseInteger(raw: string | undefined): number | null {
  if (raw === undefined || !/^\d{1,10}$/.test(raw.trim())) return null;
  const value = Number(raw);
  return value <= POSTGRES_INT_MAX ? value : null;
}

/** A round's or an application's id from the path; null when it is not one. */
export function parseMentorshipAdminId(raw: string | undefined): number | null {
  const id = parseInteger(raw);
  return id !== null && id > 0 ? id : null;
}

/**
 * What a query string asks of the list. Whatever it does not name, or names
 * wrong, falls back to its default instead of failing the page.
 */
export function parseMentorshipListFilters(
  params: RawParams,
): MentorshipListFilters {
  const keys = MENTORSHIP_LIST_PARAMS;
  const status = read(params, keys.status);
  const limit = parseInteger(read(params, keys.limit));
  return {
    status: (MENTORSHIP_STATUS_FILTERS as readonly string[]).includes(
      status ?? "",
    )
      ? (status as MentorshipStatusFilter)
      : "all",
    // Cut, not dropped: an over-long search still filters by its start.
    query: (read(params, keys.query) ?? "")
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, MENTORSHIP_LIST_QUERY_MAX_LENGTH)
      .trim(),
    departments: parseChoices(readAll(params, keys.departments), DEPARTMENTS),
    referralSources: parseChoices(
      readAll(params, keys.referralSources),
      MENTORSHIP_REFERRAL_VALUES,
    ),
    // Any other column in `sort` is ignored: the list has one order.
    direction:
      read(params, keys.sort) === MENTORSHIP_LIST_SORT_COLUMN &&
      read(params, keys.direction) === "asc"
        ? "asc"
        : DEFAULT_MENTORSHIP_LIST_DIRECTION,
    limit:
      limit !== null &&
      (MENTORSHIP_ADMIN_PAGE_SIZES as readonly number[]).includes(limit)
        ? limit
        : DEFAULT_MENTORSHIP_PAGE_SIZE,
    offset: parseInteger(read(params, keys.offset)) ?? 0,
  };
}

/**
 * The filters as a query string, without the "?": defaults left out, so the
 * plain list is the empty string and the same choice always writes the same
 * URL. `parseMentorshipListFilters` reads it back.
 */
export function mentorshipListQuery(
  filters: Partial<MentorshipListFilters>,
): string {
  const keys = MENTORSHIP_LIST_PARAMS;
  const all = { ...NO_MENTORSHIP_LIST_FILTERS, ...filters };
  const params = new URLSearchParams();
  if (all.status !== "all") params.set(keys.status, all.status);
  if (all.query) params.set(keys.query, all.query);
  for (const department of all.departments) {
    params.append(keys.departments, department);
  }
  for (const source of all.referralSources) {
    params.append(keys.referralSources, source);
  }
  if (all.direction !== DEFAULT_MENTORSHIP_LIST_DIRECTION) {
    params.set(keys.sort, MENTORSHIP_LIST_SORT_COLUMN);
    params.set(keys.direction, all.direction);
  }
  if (all.limit !== DEFAULT_MENTORSHIP_PAGE_SIZE) {
    params.set(keys.limit, String(all.limit));
  }
  if (all.offset > 0) params.set(keys.offset, String(all.offset));
  return params.toString();
}

/** `path` with `query` (as `mentorshipListQuery` builds it), if there is one. */
export function withMentorshipListQuery(path: string, query: string): string {
  return query ? `${path}?${query}` : path;
}

/**
 * The list under `changes`, back on its first page: a status chip or the
 * order's link. The search, the filters and the page size stay.
 */
export function mentorshipListHref(
  path: string,
  filters: MentorshipListFilters,
  changes: Partial<Pick<MentorshipListFilters, "status" | "direction">>,
): string {
  return withMentorshipListQuery(
    path,
    mentorshipListQuery({ ...filters, ...changes, offset: 0 }),
  );
}

/** Whether the list is narrowed by the search or a filter, the status aside. */
export function hasMentorshipListFilters(
  filters: Pick<
    MentorshipListFilters,
    "query" | "departments" | "referralSources"
  >,
): boolean {
  return (
    Boolean(filters.query) ||
    filters.departments.length > 0 ||
    filters.referralSources.length > 0
  );
}
