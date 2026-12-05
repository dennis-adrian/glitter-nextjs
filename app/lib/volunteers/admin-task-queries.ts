import "server-only";

import {
  and,
  type AnyColumn,
  arrayContains,
  asc,
  desc,
  eq,
  gt,
  inArray,
  lte,
  notInArray,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { escapeLikePattern } from "@/app/lib/programs/search";
import { getUserName } from "@/app/lib/users/utils";
import type {
  VolunteerAdminCall,
  VolunteerShiftCoverage,
} from "@/app/lib/volunteers/admin-definitions";
import { fetchVolunteerAdminCall } from "@/app/lib/volunteers/admin-queries";
import {
  birthdateBounds,
  NO_VOLUNTEER_LIST_FILTERS,
  SEARCH_FOLD_FROM,
  SEARCH_FOLD_TO,
  searchWords,
  type VolunteerListFilters,
  type VolunteerPeopleSort,
  type VolunteerReviewSort,
} from "@/app/lib/volunteers/admin-list-filters";
import { db } from "@/db";
import {
  users,
  volunteerApplicationAssignedShifts,
  volunteerApplicationAvailableShifts,
  volunteerApplicationNotes,
  volunteerApplications,
  volunteerRoles,
  volunteerShifts,
} from "@/db/schema";

/**
 * Reads for the volunteer admin by task (Revisar, Asignar): the call with the
 * extra counts those screens show, the pending applications in the review
 * order, the accepted people, and an application's notes. Every read is
 * scoped by the festival; the pages and actions check who is asking.
 */

export type VolunteerTaskShift = VolunteerShiftCoverage & {
  /** Accepted applications that marked it and are not assigned to it. */
  acceptedUnassignedCount: number;
  /** Pending applications that marked it. */
  pendingAvailableCount: number;
  /** Roles of the accepted people assigned to it, distinct. */
  assignedRoleIds: number[];
};

export type VolunteerTaskCall = Omit<VolunteerAdminCall, "shifts" | "roles"> & {
  shifts: VolunteerTaskShift[];
  roles: (VolunteerAdminCall["roles"][number] & {
    /** Accepted applications holding it as their assigned role. */
    acceptedCount: number;
  })[];
  /** Accepted applications with no assigned shift. */
  acceptedWithoutShifts: number;
};

/** The call, with what Revisar and Asignar count. Null without a festival. */
export async function fetchVolunteerTaskCall(
  festivalId: number,
): Promise<VolunteerTaskCall | null> {
  const call = await fetchVolunteerAdminCall(festivalId);
  if (!call) return null;

  const [shiftRows, roleShiftRows, roleRows, [withoutShifts]] =
    await Promise.all([
      db
        .select({
          shiftId: volunteerApplicationAvailableShifts.shiftId,
          acceptedUnassigned: sql<number>`(count(*) filter (
            where ${volunteerApplications.status} = 'accepted'
              and not exists (
                select 1 from ${volunteerApplicationAssignedShifts}
                where ${volunteerApplicationAssignedShifts.applicationId} =
                    ${volunteerApplicationAvailableShifts.applicationId}
                  and ${volunteerApplicationAssignedShifts.shiftId} =
                    ${volunteerApplicationAvailableShifts.shiftId}
              )
          ))::int`.mapWith(Number),
          pending: sql<number>`(count(*) filter (
            where ${volunteerApplications.status} = 'pending'
          ))::int`.mapWith(Number),
        })
        .from(volunteerApplicationAvailableShifts)
        .innerJoin(
          volunteerApplications,
          eq(
            volunteerApplications.id,
            volunteerApplicationAvailableShifts.applicationId,
          ),
        )
        .where(eq(volunteerApplicationAvailableShifts.festivalId, festivalId))
        .groupBy(volunteerApplicationAvailableShifts.shiftId),
      db
        .selectDistinct({
          shiftId: volunteerApplicationAssignedShifts.shiftId,
          roleId: volunteerApplications.assignedRoleId,
        })
        .from(volunteerApplicationAssignedShifts)
        .innerJoin(
          volunteerApplications,
          eq(
            volunteerApplications.id,
            volunteerApplicationAssignedShifts.applicationId,
          ),
        )
        .where(
          and(
            eq(volunteerApplicationAssignedShifts.festivalId, festivalId),
            eq(volunteerApplications.status, "accepted"),
          ),
        ),
      db
        .select({
          roleId: volunteerApplications.assignedRoleId,
          total: sql<number>`count(*)::int`.mapWith(Number),
        })
        .from(volunteerApplications)
        .where(
          and(
            eq(volunteerApplications.festivalId, festivalId),
            eq(volunteerApplications.status, "accepted"),
          ),
        )
        .groupBy(volunteerApplications.assignedRoleId),
      db
        .select({ total: sql<number>`count(*)::int`.mapWith(Number) })
        .from(volunteerApplications)
        .where(
          and(
            eq(volunteerApplications.festivalId, festivalId),
            eq(volunteerApplications.status, "accepted"),
            sql`not exists (
              select 1 from ${volunteerApplicationAssignedShifts}
              where ${volunteerApplicationAssignedShifts.applicationId} = ${volunteerApplications.id}
            )`,
          ),
        ),
    ]);

  const byShift = new Map(shiftRows.map((row) => [row.shiftId, row]));
  const rolesByShift = new Map<number, number[]>();
  for (const row of roleShiftRows) {
    if (row.roleId === null) continue;
    rolesByShift.set(row.shiftId, [
      ...(rolesByShift.get(row.shiftId) ?? []),
      row.roleId,
    ]);
  }
  const acceptedByRole = new Map(
    roleRows.map((row) => [row.roleId, row.total]),
  );

  return {
    ...call,
    shifts: call.shifts.map((shift) => ({
      ...shift,
      acceptedUnassignedCount: byShift.get(shift.id)?.acceptedUnassigned ?? 0,
      pendingAvailableCount: byShift.get(shift.id)?.pending ?? 0,
      assignedRoleIds: rolesByShift.get(shift.id) ?? [],
    })),
    roles: call.roles.map((role) => ({
      ...role,
      acceptedCount: acceptedByRole.get(role.id) ?? 0,
    })),
    acceptedWithoutShifts: withoutShifts?.total ?? 0,
  };
}

/** The outer application's id inside a correlated subquery. */
const OUTER_APPLICATION_ID = sql.raw(`"volunteer_applications"."id"`);

/** Active shifts the application marked. */
const activeAvailableCountSql = sql<number>`(
  select count(*)::int
  from ${volunteerApplicationAvailableShifts}
  inner join ${volunteerShifts}
    on ${volunteerShifts.id} = ${volunteerApplicationAvailableShifts.shiftId}
  where ${volunteerApplicationAvailableShifts.applicationId} = ${OUTER_APPLICATION_ID}
    and ${volunteerShifts.isActive}
)`.mapWith(Number);

function idArray(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return value.map(Number);
}

const availableShiftIdsSql = sql<number[]>`coalesce((
  select array_agg(${volunteerApplicationAvailableShifts.shiftId} order by ${volunteerApplicationAvailableShifts.shiftId})
  from ${volunteerApplicationAvailableShifts}
  where ${volunteerApplicationAvailableShifts.applicationId} = ${OUTER_APPLICATION_ID}
), '{}'::int[])`.mapWith(idArray);

const assignedShiftIdsSql = sql<number[]>`coalesce((
  select array_agg(${volunteerApplicationAssignedShifts.shiftId} order by ${volunteerApplicationAssignedShifts.shiftId})
  from ${volunteerApplicationAssignedShifts}
  where ${volunteerApplicationAssignedShifts.applicationId} = ${OUTER_APPLICATION_ID}
), '{}'::int[])`.mapWith(idArray);

const hasAssignedShiftSql = sql<boolean>`exists (
  select 1 from ${volunteerApplicationAssignedShifts}
  where ${volunteerApplicationAssignedShifts.applicationId} = ${OUTER_APPLICATION_ID}
)`;

const firstChoiceRole = alias(volunteerRoles, "first_choice_role");
const assignedRole = alias(volunteerRoles, "assigned_role");

/** A text column as the search compares it: lowercase, without accents. */
const folded = (column: AnyColumn) =>
  sql`translate(lower(${column}), ${SEARCH_FOLD_FROM}, ${SEARCH_FOLD_TO})`;

/**
 * What the search and the filters ask of an application, on top of its
 * festival and status. Ages are whole years on `today` (La Paz).
 */
function listFilterConditions(
  filters: VolunteerListFilters,
  today: Date = new Date(),
): SQL[] {
  const conditions: SQL[] = [];

  // Every word, in the name or the email: "ana mamani" finds "Ana Paulhina
  // Choque Mamani".
  for (const word of searchWords(filters.query)) {
    const pattern = `%${escapeLikePattern(word)}%`;
    conditions.push(
      or(
        sql`${folded(volunteerApplications.fullName)} like ${pattern}`,
        sql`${folded(volunteerApplications.email)} like ${pattern}`,
      )!,
    );
  }

  const { bornOnOrBefore, bornAfter } = birthdateBounds(filters, today);
  if (bornOnOrBefore) {
    conditions.push(lte(volunteerApplications.birthdate, bornOnOrBefore));
  }
  if (bornAfter)
    conditions.push(gt(volunteerApplications.birthdate, bornAfter));

  if (filters.link) {
    const hasLink = sql`coalesce(btrim(${volunteerApplications.portfolio}), '') <> ''`;
    conditions.push(filters.link === "si" ? hasLink : sql`not (${hasLink})`);
  }
  if (filters.image) {
    conditions.push(
      eq(volunteerApplications.imageConsent, filters.image === "si"),
    );
  }
  if (filters.roleIds.length > 0) {
    conditions.push(
      or(
        inArray(volunteerApplications.firstChoiceRoleId, filters.roleIds),
        inArray(volunteerApplications.secondChoiceRoleId, filters.roleIds),
      )!,
    );
  }
  // Any of the shifts asked for: who is free for at least one of these.
  if (filters.shiftIds.length > 0) {
    conditions.push(sql`exists (
      select 1 from ${volunteerApplicationAvailableShifts}
      where ${volunteerApplicationAvailableShifts.applicationId} = ${OUTER_APPLICATION_ID}
        and ${inArray(volunteerApplicationAvailableShifts.shiftId, filters.shiftIds)}
    )`);
  }
  if (filters.skills.length > 0) {
    conditions.push(
      arrayContains(volunteerApplications.experience, filters.skills),
    );
  }
  if (filters.assigned) {
    conditions.push(
      filters.assigned === "con"
        ? hasAssignedShiftSql
        : sql`not ${hasAssignedShiftSql}`,
    );
  }
  return conditions;
}

const byName = () => [
  asc(sql`lower(${volunteerApplications.fullName})`),
  asc(volunteerApplications.id),
];
/** Younger first is the later birth date first. */
const byAge = (youngerFirst: boolean) => [
  youngerFirst
    ? desc(volunteerApplications.birthdate)
    : asc(volunteerApplications.birthdate),
  ...byName(),
];

function reviewOrder(sort: VolunteerReviewSort): SQL[] {
  switch (sort) {
    case "nuevas":
      return [
        desc(volunteerApplications.createdAt),
        desc(volunteerApplications.id),
      ];
    case "turnos":
      return [
        desc(activeAvailableCountSql),
        asc(volunteerApplications.createdAt),
        asc(volunteerApplications.id),
      ];
    case "menores":
      return byAge(true);
    case "mayores":
      return byAge(false);
    case "nombre":
      return byName();
    case "antiguas":
      return [
        asc(volunteerApplications.createdAt),
        asc(volunteerApplications.id),
      ];
  }
}

const pendingOf = (
  festivalId: number,
  filters: VolunteerListFilters = NO_VOLUNTEER_LIST_FILTERS,
) =>
  and(
    eq(volunteerApplications.festivalId, festivalId),
    eq(volunteerApplications.status, "pending"),
    ...listFilterConditions(filters),
  );

/**
 * Every pending application's id that passes `filters`, in the review
 * order.
 */
export async function fetchPendingReviewIds(
  festivalId: number,
  sort: VolunteerReviewSort,
  filters: VolunteerListFilters = NO_VOLUNTEER_LIST_FILTERS,
): Promise<number[]> {
  const rows = await db
    .select({ id: volunteerApplications.id })
    .from(volunteerApplications)
    .where(pendingOf(festivalId, filters))
    .orderBy(...reviewOrder(sort));
  return rows.map((row) => row.id);
}

/** How many pending applications pass `filters`. */
export async function countPendingReview(
  festivalId: number,
  filters: VolunteerListFilters,
): Promise<number> {
  const [row] = await db
    .select({ total: sql<number>`count(*)::int`.mapWith(Number) })
    .from(volunteerApplications)
    .where(pendingOf(festivalId, filters));
  return row?.total ?? 0;
}

export type VolunteerReviewItem = {
  id: number;
  fullName: string;
  /** yyyy-MM-dd */
  birthdate: string;
  motivation: string;
  firstChoiceRoleName: string;
  /** Active shifts they marked. */
  availableCount: number;
};

/** The rows already shown, left out of the next batch. */
function excluding(ids: readonly number[]) {
  return ids.length > 0
    ? notInArray(volunteerApplications.id, [...ids])
    : undefined;
}

/** One batch of Revisar's list, in its order, without `seenIds`. */
export async function fetchPendingReviewPage(
  festivalId: number,
  sort: VolunteerReviewSort,
  seenIds: readonly number[],
  limit: number,
  filters: VolunteerListFilters = NO_VOLUNTEER_LIST_FILTERS,
): Promise<VolunteerReviewItem[]> {
  return db
    .select({
      id: volunteerApplications.id,
      fullName: volunteerApplications.fullName,
      birthdate: volunteerApplications.birthdate,
      motivation: volunteerApplications.motivation,
      firstChoiceRoleName: firstChoiceRole.name,
      availableCount: activeAvailableCountSql,
    })
    .from(volunteerApplications)
    .innerJoin(
      firstChoiceRole,
      eq(firstChoiceRole.id, volunteerApplications.firstChoiceRoleId),
    )
    .where(and(pendingOf(festivalId, filters), excluding(seenIds)))
    .orderBy(...reviewOrder(sort))
    .limit(limit);
}

/** Accepted people: those without shifts first unless another order is asked. */
function peopleOrder(sort: VolunteerPeopleSort = "sin-turnos"): SQL[] {
  switch (sort) {
    case "nombre":
      return byName();
    case "menores":
      return byAge(true);
    case "mayores":
      return byAge(false);
    case "turnos":
      return [desc(activeAvailableCountSql), ...byName()];
    case "sin-turnos":
      return [asc(hasAssignedShiftSql), ...byName()];
  }
}

const acceptedOf = (
  festivalId: number,
  filters: VolunteerListFilters = NO_VOLUNTEER_LIST_FILTERS,
) =>
  and(
    eq(volunteerApplications.festivalId, festivalId),
    eq(volunteerApplications.status, "accepted"),
    ...listFilterConditions(filters),
  );

/**
 * Accepted ids in "Por persona"'s order, those that pass `filters`; only
 * those without shifts when `withoutShifts` is set.
 */
export async function fetchAcceptedPeopleIds(
  festivalId: number,
  {
    withoutShifts = false,
    sort = "sin-turnos",
    filters = NO_VOLUNTEER_LIST_FILTERS,
  }: {
    withoutShifts?: boolean;
    sort?: VolunteerPeopleSort;
    filters?: VolunteerListFilters;
  } = {},
): Promise<number[]> {
  const rows = await db
    .select({ id: volunteerApplications.id })
    .from(volunteerApplications)
    .where(
      withoutShifts
        ? and(acceptedOf(festivalId, filters), sql`not ${hasAssignedShiftSql}`)
        : acceptedOf(festivalId, filters),
    )
    .orderBy(...peopleOrder(sort));
  return rows.map((row) => row.id);
}

/** How many accepted people pass `filters`. */
export async function countAcceptedPeople(
  festivalId: number,
  filters: VolunteerListFilters,
): Promise<number> {
  const [row] = await db
    .select({ total: sql<number>`count(*)::int`.mapWith(Number) })
    .from(volunteerApplications)
    .where(acceptedOf(festivalId, filters));
  return row?.total ?? 0;
}

export type VolunteerPersonItem = {
  id: number;
  fullName: string;
  firstChoiceRoleName: string;
  assignedRoleName: string | null;
  availableShiftIds: number[];
  assignedShiftIds: number[];
};

/** One batch of "Por persona", in its order, without `seenIds`. */
export async function fetchAcceptedPeoplePage(
  festivalId: number,
  seenIds: readonly number[],
  limit: number,
  {
    sort = "sin-turnos",
    filters = NO_VOLUNTEER_LIST_FILTERS,
  }: { sort?: VolunteerPeopleSort; filters?: VolunteerListFilters } = {},
): Promise<VolunteerPersonItem[]> {
  return db
    .select({
      id: volunteerApplications.id,
      fullName: volunteerApplications.fullName,
      firstChoiceRoleName: firstChoiceRole.name,
      assignedRoleName: assignedRole.name,
      availableShiftIds: availableShiftIdsSql,
      assignedShiftIds: assignedShiftIdsSql,
    })
    .from(volunteerApplications)
    .innerJoin(
      firstChoiceRole,
      eq(firstChoiceRole.id, volunteerApplications.firstChoiceRoleId),
    )
    .leftJoin(
      assignedRole,
      eq(assignedRole.id, volunteerApplications.assignedRoleId),
    )
    .where(and(acceptedOf(festivalId, filters), excluding(seenIds)))
    .orderBy(...peopleOrder(sort))
    .limit(limit);
}

export type VolunteerNote = {
  id: number;
  body: string;
  /** Null for a note whose author was deleted. */
  authorName: string | null;
  createdAt: Date;
};

/** An application's notes, oldest first. */
export async function fetchVolunteerNotes(
  festivalId: number,
  applicationId: number,
): Promise<VolunteerNote[]> {
  const rows = await db
    .select({
      id: volunteerApplicationNotes.id,
      body: volunteerApplicationNotes.body,
      createdAt: volunteerApplicationNotes.createdAt,
      author: {
        id: users.id,
        displayName: users.displayName,
        firstName: users.firstName,
        lastName: users.lastName,
        email: users.email,
      },
    })
    .from(volunteerApplicationNotes)
    .leftJoin(users, eq(users.id, volunteerApplicationNotes.authorUserId))
    .where(
      and(
        eq(volunteerApplicationNotes.applicationId, applicationId),
        eq(volunteerApplicationNotes.festivalId, festivalId),
      ),
    )
    .orderBy(
      asc(volunteerApplicationNotes.createdAt),
      asc(volunteerApplicationNotes.id),
    );
  return rows.map(({ author, ...note }) => ({
    ...note,
    authorName: author ? getUserName(author) || author.email : null,
  }));
}

/** The shifts an admin added to the application (not marked on the form). */
export async function fetchAdminAddedShiftIds(
  festivalId: number,
  applicationId: number,
): Promise<number[]> {
  const rows = await db
    .select({ shiftId: volunteerApplicationAvailableShifts.shiftId })
    .from(volunteerApplicationAvailableShifts)
    .where(
      and(
        eq(volunteerApplicationAvailableShifts.applicationId, applicationId),
        eq(volunteerApplicationAvailableShifts.festivalId, festivalId),
        eq(volunteerApplicationAvailableShifts.addedByAdmin, true),
      ),
    );
  return rows.map((row) => row.shiftId);
}

/**
 * The other shifts each of `applicationIds` holds, with their starts, to
 * count them per day on the shift screen.
 */
export async function fetchHeldShiftStarts(
  festivalId: number,
  applicationIds: number[],
): Promise<Map<number, Date[]>> {
  const held = new Map<number, Date[]>();
  if (applicationIds.length === 0) return held;
  const rows = await db
    .select({
      applicationId: volunteerApplicationAssignedShifts.applicationId,
      startsAt: volunteerShifts.startsAt,
    })
    .from(volunteerApplicationAssignedShifts)
    .innerJoin(
      volunteerShifts,
      eq(volunteerShifts.id, volunteerApplicationAssignedShifts.shiftId),
    )
    .where(
      and(
        eq(volunteerApplicationAssignedShifts.festivalId, festivalId),
        inArray(
          volunteerApplicationAssignedShifts.applicationId,
          applicationIds,
        ),
      ),
    );
  for (const row of rows) {
    held.set(row.applicationId, [
      ...(held.get(row.applicationId) ?? []),
      row.startsAt,
    ]);
  }
  return held;
}
