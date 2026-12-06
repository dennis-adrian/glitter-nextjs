import "server-only";

import {
  and,
  asc,
  desc,
  eq,
  inArray,
  or,
  type AnyColumn,
  type SQL,
  sql,
} from "drizzle-orm";

import { assertMentorshipAdmin } from "@/app/lib/mentorship/admin-access";
import {
  MENTORSHIP_APPLICATION_STATUSES,
  type MentorshipAdminCall,
  type MentorshipApplicationDetail,
  type MentorshipApplicationsPage,
  type MentorshipApplicationStatus,
  type MentorshipStatusTotals,
} from "@/app/lib/mentorship/admin-definitions";
import type { MentorshipListFilters } from "@/app/lib/mentorship/admin-list-filters";
import {
  type MentorshipApplicationReview,
  planMentorshipResultEmail,
  type MentorshipResultEmailRecord,
  type MentorshipResultEmailRow,
} from "@/app/lib/mentorship/review";
import { escapeLikePattern } from "@/app/lib/programs/search";
import { getUserName } from "@/app/lib/users/utils";
import {
  SEARCH_FOLD_FROM,
  SEARCH_FOLD_TO,
  searchWords,
} from "@/app/lib/volunteers/admin-list-filters";
import { db } from "@/db";
import {
  festivals,
  mentorshipApplicationNotes,
  mentorshipApplications,
  mentorshipCalls,
  mentorshipResultEmails,
  users,
} from "@/db/schema";

/**
 * Admin reads for the Programa de Apadrinamiento: the rounds, one round's
 * applications, one application with its review, and who is owed which
 * result email. The writes are in admin-actions.ts.
 *
 * Unlike most admin reads, each of these checks who is asking before it
 * touches the database (`assertMentorshipAdmin`): applications hold birth
 * dates and phone numbers, and the dashboard layout lets festival admins in.
 * Nothing here logs an application.
 */

const callColumns = {
  id: mentorshipCalls.id,
  title: mentorshipCalls.title,
  places: mentorshipCalls.places,
  applicationsOpenAt: mentorshipCalls.applicationsOpenAt,
  applicationsCloseAt: mentorshipCalls.applicationsCloseAt,
  resultsOn: mentorshipCalls.resultsOn,
  confirmBy: mentorshipCalls.confirmBy,
  targetFestivalId: mentorshipCalls.targetFestivalId,
  festivalName: festivals.name,
};

function emptyTotals(): MentorshipStatusTotals {
  return {
    all: 0,
    pending: 0,
    shortlisted: 0,
    accepted: 0,
    waitlist: 0,
    rejected: 0,
  };
}

function tallyStatuses(
  rows: ReadonlyArray<{ status: MentorshipApplicationStatus; total: number }>,
): MentorshipStatusTotals {
  const totals = emptyTotals();
  for (const row of rows) {
    if (!MENTORSHIP_APPLICATION_STATUSES.includes(row.status)) continue;
    totals[row.status] += row.total;
    totals.all += row.total;
  }
  return totals;
}

const countSql = sql<number>`count(*)::int`.mapWith(Number);

/** Every round, newest first, with its applications per status. */
export async function fetchMentorshipAdminCalls(): Promise<
  MentorshipAdminCall[]
> {
  await assertMentorshipAdmin();

  const calls = await db
    .select(callColumns)
    .from(mentorshipCalls)
    .leftJoin(festivals, eq(festivals.id, mentorshipCalls.targetFestivalId))
    .orderBy(
      desc(mentorshipCalls.applicationsOpenAt),
      desc(mentorshipCalls.id),
    );
  if (calls.length === 0) return [];

  const statusRows = await db
    .select({
      callId: mentorshipApplications.callId,
      status: mentorshipApplications.status,
      total: countSql,
    })
    .from(mentorshipApplications)
    .where(
      inArray(
        mentorshipApplications.callId,
        calls.map((call) => call.id),
      ),
    )
    .groupBy(mentorshipApplications.callId, mentorshipApplications.status);

  return calls.map((call) => ({
    ...call,
    statusTotals: tallyStatuses(
      statusRows.filter((row) => row.callId === call.id),
    ),
  }));
}

/** One round with its applications per status; null when it does not exist. */
export async function fetchMentorshipAdminCall(
  callId: number,
): Promise<MentorshipAdminCall | null> {
  await assertMentorshipAdmin();

  const [[call], statusRows] = await Promise.all([
    db
      .select(callColumns)
      .from(mentorshipCalls)
      .leftJoin(festivals, eq(festivals.id, mentorshipCalls.targetFestivalId))
      .where(eq(mentorshipCalls.id, callId))
      .limit(1),
    db
      .select({ status: mentorshipApplications.status, total: countSql })
      .from(mentorshipApplications)
      .where(eq(mentorshipApplications.callId, callId))
      .groupBy(mentorshipApplications.status),
  ]);
  if (!call) return null;
  return { ...call, statusTotals: tallyStatuses(statusRows) };
}

/** A text column as the search compares it: lowercase, without accents. */
const folded = (column: AnyColumn) =>
  sql`translate(lower(coalesce(${column}, '')), ${SEARCH_FOLD_FROM}, ${SEARCH_FOLD_TO})`;

/** The search and every filter but the status, which the counts ignore. */
function applicationConditions(
  callId: number,
  filters: Pick<
    MentorshipListFilters,
    "query" | "departments" | "referralSources"
  >,
): SQL[] {
  const conditions: SQL[] = [eq(mentorshipApplications.callId, callId)];

  // Every word, in the name, the artist name or the email: "cami rojas"
  // finds "Camila Rojas Vaca", and "dibuja" finds who signs as "Cami Dibuja".
  for (const word of searchWords(filters.query)) {
    const pattern = `%${escapeLikePattern(word)}%`;
    conditions.push(
      or(
        sql`${folded(mentorshipApplications.fullName)} like ${pattern}`,
        sql`${folded(mentorshipApplications.artistName)} like ${pattern}`,
        sql`${folded(mentorshipApplications.email)} like ${pattern}`,
      )!,
    );
  }

  if (filters.departments.length > 0) {
    conditions.push(
      inArray(mentorshipApplications.department, filters.departments),
    );
  }
  if (filters.referralSources.length > 0) {
    conditions.push(
      inArray(mentorshipApplications.referralSource, filters.referralSources),
    );
  }

  return conditions;
}

/**
 * One page of a round's applications in the order asked, with how many there
 * are per status under the same search and filters. The page carries what
 * the list shows and no more: the phone and the long answers stay on the
 * application's own page.
 */
export async function fetchMentorshipApplicationsPage(
  callId: number,
  filters: MentorshipListFilters,
): Promise<MentorshipApplicationsPage> {
  await assertMentorshipAdmin();

  const conditions = applicationConditions(callId, filters);
  const listConditions =
    filters.status === "all"
      ? conditions
      : [...conditions, eq(mentorshipApplications.status, filters.status)];
  const order = filters.direction === "asc" ? asc : desc;

  // One snapshot for the page and its counts: an application that arrives
  // between the two reads would otherwise be counted and not listed.
  const [items, countRows] = await db.transaction(
    async (tx) => {
      const items = await tx
        .select({
          id: mentorshipApplications.id,
          fullName: mentorshipApplications.fullName,
          artistName: mentorshipApplications.artistName,
          email: mentorshipApplications.email,
          birthdate: mentorshipApplications.birthdate,
          department: mentorshipApplications.department,
          city: mentorshipApplications.city,
          portfolioUrl: mentorshipApplications.portfolioUrl,
          weeklyHours: mentorshipApplications.weeklyHours,
          merchBudget: mentorshipApplications.merchBudget,
          hasSalesExperience:
            sql<boolean>`coalesce(btrim(${mentorshipApplications.salesExperience}), '') <> ''`.mapWith(
              Boolean,
            ),
          status: mentorshipApplications.status,
          createdAt: mentorshipApplications.createdAt,
        })
        .from(mentorshipApplications)
        .where(and(...listConditions))
        // The id breaks ties, so paging never repeats or skips a row.
        .orderBy(
          order(mentorshipApplications.createdAt),
          order(mentorshipApplications.id),
        )
        .limit(filters.limit)
        .offset(filters.offset);
      const countRows = await tx
        .select({ status: mentorshipApplications.status, total: countSql })
        .from(mentorshipApplications)
        .where(and(...conditions))
        .groupBy(mentorshipApplications.status);
      return [items, countRows] as const;
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );

  const counts = tallyStatuses(countRows);
  return { items, total: counts[filters.status], counts };
}

/** One application of the round, with every answer it stores. */
export async function fetchMentorshipApplicationDetail(
  callId: number,
  applicationId: number,
): Promise<MentorshipApplicationDetail | null> {
  await assertMentorshipAdmin();

  const [application] = await db
    .select()
    .from(mentorshipApplications)
    .where(
      and(
        eq(mentorshipApplications.id, applicationId),
        // An application is only ever read under its own round's address.
        eq(mentorshipApplications.callId, callId),
      ),
    )
    .limit(1);
  return application ?? null;
}

const authorColumns = {
  id: users.id,
  displayName: users.displayName,
  firstName: users.firstName,
  lastName: users.lastName,
  email: users.email,
};

/** An admin as the review names them; null once their account is gone. */
function adminName(
  author: {
    displayName: string | null;
    firstName: string | null;
    lastName: string | null;
    email: string;
  } | null,
): string | null {
  return author ? getUserName(author) || author.email : null;
}

/**
 * What the application's page shows besides its answers: who last changed
 * the status, the internal notes (oldest first) and the result emails that
 * went out. Null when the application is not in that round.
 */
export async function fetchMentorshipApplicationReview(
  callId: number,
  applicationId: number,
): Promise<MentorshipApplicationReview | null> {
  await assertMentorshipAdmin();

  const [application] = await db
    .select({ id: mentorshipApplications.id, reviewer: authorColumns })
    .from(mentorshipApplications)
    .leftJoin(users, eq(users.id, mentorshipApplications.reviewedByUserId))
    .where(
      and(
        eq(mentorshipApplications.id, applicationId),
        eq(mentorshipApplications.callId, callId),
      ),
    )
    .limit(1);
  if (!application) return null;

  const [notes, resultEmails] = await Promise.all([
    db
      .select({
        id: mentorshipApplicationNotes.id,
        body: mentorshipApplicationNotes.body,
        createdAt: mentorshipApplicationNotes.createdAt,
        author: authorColumns,
      })
      .from(mentorshipApplicationNotes)
      .leftJoin(users, eq(users.id, mentorshipApplicationNotes.authorUserId))
      .where(eq(mentorshipApplicationNotes.applicationId, applicationId))
      .orderBy(
        asc(mentorshipApplicationNotes.createdAt),
        asc(mentorshipApplicationNotes.id),
      ),
    db
      .select({
        kind: mentorshipResultEmails.kind,
        sentAt: mentorshipResultEmails.sentAt,
        sender: authorColumns,
      })
      .from(mentorshipResultEmails)
      .leftJoin(users, eq(users.id, mentorshipResultEmails.sentByUserId))
      .where(eq(mentorshipResultEmails.applicationId, applicationId))
      .orderBy(asc(mentorshipResultEmails.sentAt)),
  ]);

  return {
    reviewerName: adminName(application.reviewer),
    notes: notes.map(({ author, ...note }) => ({
      ...note,
      authorName: adminName(author),
    })),
    // A claim that was never stamped did not go out, as far as anyone knows.
    resultEmails: resultEmails.flatMap(({ sender, kind, sentAt }) =>
      sentAt ? [{ kind, sentAt, sentByName: adminName(sender) }] : [],
    ),
  };
}

/**
 * Every application of the round with the result email it is owed, already
 * has, or cannot be sent (review.ts, `planMentorshipResultEmail`), by name.
 * Not paged: "Enviar resultados" has to show everyone it will write to.
 */
export async function fetchMentorshipResultEmailRows(
  callId: number,
  now: Date = new Date(),
): Promise<MentorshipResultEmailRow[]> {
  await assertMentorshipAdmin();

  const [[round], applications, records] = await Promise.all([
    db
      .select({
        places: mentorshipCalls.places,
        confirmBy: mentorshipCalls.confirmBy,
      })
      .from(mentorshipCalls)
      .where(eq(mentorshipCalls.id, callId))
      .limit(1),
    db
      .select({
        applicationId: mentorshipApplications.id,
        fullName: mentorshipApplications.fullName,
        email: mentorshipApplications.email,
        status: mentorshipApplications.status,
      })
      .from(mentorshipApplications)
      .where(eq(mentorshipApplications.callId, callId))
      .orderBy(
        asc(mentorshipApplications.fullName),
        asc(mentorshipApplications.id),
      ),
    db
      .select({
        applicationId: mentorshipResultEmails.applicationId,
        kind: mentorshipResultEmails.kind,
        claimedAt: mentorshipResultEmails.claimedAt,
        firstAttemptAt: mentorshipResultEmails.firstAttemptAt,
        sentAt: mentorshipResultEmails.sentAt,
        places: mentorshipResultEmails.places,
        confirmBy: mentorshipResultEmails.confirmBy,
        sender: authorColumns,
      })
      .from(mentorshipResultEmails)
      .innerJoin(
        mentorshipApplications,
        eq(mentorshipApplications.id, mentorshipResultEmails.applicationId),
      )
      .leftJoin(users, eq(users.id, mentorshipResultEmails.sentByUserId))
      .where(eq(mentorshipApplications.callId, callId)),
  ]);

  return applications.map((application) => {
    const own = records.filter(
      (record) => record.applicationId === application.applicationId,
    );
    const plan = planMentorshipResultEmail(
      application.status,
      own satisfies MentorshipResultEmailRecord[],
      now,
      round,
    );
    return {
      ...application,
      plan,
      // A claim that was never stamped did not go out.
      sent: own.flatMap(({ kind, sentAt, sender }) =>
        sentAt ? [{ kind, sentAt, sentByName: adminName(sender) }] : [],
      ),
    };
  });
}

/** A festival the setup form can name as the round's target. */
export type MentorshipFestivalOption = { id: number; name: string };

/** Every festival, newest first, for the round's "Festival" select. */
export async function fetchMentorshipFestivalOptions(): Promise<
  MentorshipFestivalOption[]
> {
  await assertMentorshipAdmin();
  return db
    .select({ id: festivals.id, name: festivals.name })
    .from(festivals)
    .orderBy(desc(festivals.id));
}
