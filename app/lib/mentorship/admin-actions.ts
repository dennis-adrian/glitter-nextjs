"use server";

import {
  and,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  gte,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { loggableError } from "@/app/lib/errors/loggable-error";
import { isUniqueViolationOn } from "@/app/lib/errors/postgres";
import { IMPERSONATION_READ_ONLY_RESULT } from "@/app/lib/impersonation/definitions";
import { getMentorshipAdmin } from "@/app/lib/mentorship/admin-access";
import {
  MENTORSHIP_ADMIN_COPY,
  MENTORSHIP_STATUS_LABELS,
} from "@/app/lib/mentorship/admin-definitions";
import {
  MentorshipResultEmailNotReadyError,
  sendMentorshipResultEmail,
} from "@/app/lib/mentorship/email";
import {
  decideMentorshipStatusChange,
  isMentorshipConfirmByPast,
  isMentorshipResultClaimInFlight,
  isMentorshipResultRetryExpired,
  MENTORSHIP_RESULT_CLAIM_STALE_MS,
  MENTORSHIP_REVIEW_COPY,
  type MentorshipAdminResult,
  mentorshipCallEditWarnings,
  type MentorshipCallInput,
  mentorshipCallInputSchema,
  mentorshipCallInstants,
  type MentorshipNoteInput,
  mentorshipNoteInputSchema,
  type MentorshipResultEmailKind,
  type MentorshipResultEmailRound,
  type MentorshipResultResolveInput,
  mentorshipResultResolveInputSchema,
  type MentorshipResultSendInput,
  mentorshipResultSendInputSchema,
  type MentorshipResultSendOutcome,
  type MentorshipResultSendReviewed,
  type MentorshipResultSendResult,
  type MentorshipStatusInput,
  mentorshipStatusInputSchema,
  planMentorshipResultEmail,
  warningsConfirmed,
} from "@/app/lib/mentorship/review";
import { EmailSendError, sendFailureType } from "@/app/vendors/resend-result";
import { db } from "@/db";
import {
  festivals,
  mentorshipApplicationNotes,
  mentorshipApplications,
  mentorshipCalls,
  mentorshipResultEmails,
} from "@/db/schema";
import { isImpersonationReadOnlyError } from "@/db/write-guard";

/**
 * The writes of the Programa de Apadrinamiento's admin: status changes,
 * internal notes, the round's setup and the result emails
 * (docs/PRD-mentorship-program.md §7, phase 3).
 *
 * Global admins only, with the flag visible to them, and each action asks
 * that itself (`getMentorshipAdmin`): a server action is reachable without
 * the page that shows its button. Every write is scoped by the row's id AND
 * the round in the URL, so an id from another round finds nothing.
 *
 * Changing a status NEVER sends an email. Results reach everyone on one day,
 * and reviewers move applications many times before it: only
 * `sendMentorshipResultEmails`, a button of its own, writes to applicants.
 *
 * Applications hold strangers' personal data: errors are logged only through
 * `loggableError`, never as they come (drizzle's carry the query's params).
 */

/** A refusal decided inside a transaction; rolls it back. */
class Refusal extends Error {}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const UNAUTHORIZED = {
  success: false,
  message: MENTORSHIP_ADMIN_COPY.unauthorized,
} as const;

function refused(message: string) {
  return { success: false as const, message };
}

function invalid(error: { issues: { message: string }[] }) {
  return refused(
    error.issues[0]?.message ?? "Revisá los datos e intentá de nuevo.",
  );
}

function failure(
  error: unknown,
  context: string,
  ids: { callId?: number; applicationId?: number },
): MentorshipAdminResult {
  if (error instanceof Refusal) return refused(error.message);
  if (isImpersonationReadOnlyError(error))
    return IMPERSONATION_READ_ONLY_RESULT;
  console.error(context, { ...ids, ...loggableError(error) });
  return refused(MENTORSHIP_REVIEW_COPY.genericError);
}

/** The admin screens of every round, and the public call they configure. */
function revalidateAdmin() {
  revalidatePath("/(site)/dashboard/apadrinamiento", "layout");
}

function revalidateCall() {
  revalidateAdmin();
  revalidatePath("/(site)/(routes)/apadrinamiento", "layout");
}

/** Locks the application of that round; refuses when there is none. */
async function lockApplication(tx: Tx, callId: number, applicationId: number) {
  const [application] = await tx
    .select({
      id: mentorshipApplications.id,
      status: mentorshipApplications.status,
      fullName: mentorshipApplications.fullName,
      email: mentorshipApplications.email,
    })
    .from(mentorshipApplications)
    .where(
      and(
        eq(mentorshipApplications.id, applicationId),
        eq(mentorshipApplications.callId, callId),
      ),
    )
    .for("update");
  if (!application) throw new Refusal(MENTORSHIP_ADMIN_COPY.notFound);
  return application;
}

function resultEmailsOf(tx: Tx, applicationId: number) {
  return tx
    .select({
      id: mentorshipResultEmails.id,
      kind: mentorshipResultEmails.kind,
      claimedAt: mentorshipResultEmails.claimedAt,
      firstAttemptAt: mentorshipResultEmails.firstAttemptAt,
      sentAt: mentorshipResultEmails.sentAt,
      places: mentorshipResultEmails.places,
      confirmBy: mentorshipResultEmails.confirmBy,
    })
    .from(mentorshipResultEmails)
    .where(eq(mentorshipResultEmails.applicationId, applicationId));
}

/** The round as the result emails word it, locked against a setup edit. */
async function lockRoundForEmails(
  tx: Tx,
  callId: number,
): Promise<MentorshipResultSendReviewed | null> {
  const [call] = await tx
    .select({
      places: mentorshipCalls.places,
      confirmBy: mentorshipCalls.confirmBy,
      resultsOn: mentorshipCalls.resultsOn,
    })
    .from(mentorshipCalls)
    .where(eq(mentorshipCalls.id, callId))
    .for("share");
  return call ?? null;
}

/**
 * Why the round cannot send what the admin reviewed, or null when it can:
 * it was edited since, or the selected email has no deadline to state. The
 * results day counts as reviewed too: the page warns of a send before it,
 * and a page that showed another day gave another warning, or none.
 * `sendsSelected` is whether a selected email is really about to leave: a
 * recipient that will be skipped anyway refuses nothing.
 */
function roundRefusal(
  round: MentorshipResultSendReviewed,
  reviewed: MentorshipResultSendReviewed,
  sendsSelected: boolean,
): string | null {
  if (
    round.places !== reviewed.places ||
    round.confirmBy !== reviewed.confirmBy ||
    round.resultsOn !== reviewed.resultsOn
  ) {
    return MENTORSHIP_REVIEW_COPY.callChanged;
  }
  return sendsSelected ? deadlineRefusal(round) : null;
}

/** Why the selected email cannot state its deadline now, or null. */
function deadlineRefusal(round: MentorshipResultEmailRound): string | null {
  if (!round.confirmBy) return MENTORSHIP_REVIEW_COPY.confirmByMissing;
  // The email would ask to confirm by a day that is gone. The deadline day
  // itself is still fine.
  if (isMentorshipConfirmByPast(round.confirmBy)) {
    return MENTORSHIP_REVIEW_COPY.confirmByPast;
  }
  return null;
}

const NO_LONGER_UNCONFIRMED =
  "Ese envío ya no está sin confirmar. Actualizá la página.";

/** The round stopped being what the admin reviewed; ends the batch. */
class RoundRefusal extends Error {}

/* ------------------------------------------------------------------ */
/* Status                                                              */
/* ------------------------------------------------------------------ */

/**
 * Shortlist, accept, reject, waitlist, or back to pending, recording who did
 * it and when. Sends nothing.
 *
 * The round's row is locked first, so two admins accepting at once are
 * counted one after the other and neither slips past the places. When the
 * change needs a confirmation (review.ts, `decideMentorshipStatusChange`)
 * nothing is saved and the warnings come back; the same call with those
 * warnings as `confirmedWarnings` saves it, unless they changed meanwhile.
 */
export async function updateMentorshipApplicationStatus(
  input: MentorshipStatusInput,
): Promise<MentorshipAdminResult> {
  const admin = await getMentorshipAdmin();
  if (!admin) return UNAUTHORIZED;
  const parsed = mentorshipStatusInputSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { callId, applicationId, status, expectedStatus, confirmedWarnings } =
    parsed.data;

  let warnings: string[] | null = null;
  try {
    warnings = await db.transaction(async (tx) => {
      const [call] = await tx
        .select({ places: mentorshipCalls.places })
        .from(mentorshipCalls)
        .where(eq(mentorshipCalls.id, callId))
        .for("update");
      if (!call) throw new Refusal(MENTORSHIP_REVIEW_COPY.callNotFound);

      const application = await lockApplication(tx, callId, applicationId);
      const [[accepted], emails] = await Promise.all([
        tx
          .select({ total: sql<number>`count(*)::int`.mapWith(Number) })
          .from(mentorshipApplications)
          .where(
            and(
              eq(mentorshipApplications.callId, callId),
              eq(mentorshipApplications.status, "accepted"),
              ne(mentorshipApplications.id, applicationId),
            ),
          ),
        resultEmailsOf(tx, applicationId),
      ]);

      // Oldest first: the last one is where the person thinks they stand.
      const sent = emails
        .filter(
          (email): email is typeof email & { sentAt: Date } =>
            email.sentAt !== null,
        )
        .sort((a, b) => a.sentAt.getTime() - b.sentAt.getTime());
      // Read after the locks, by the clock the claims were stamped with.
      const now = new Date();
      const decision = decideMentorshipStatusChange({
        from: application.status,
        to: status,
        expectedFrom: expectedStatus,
        acceptedOthers: accepted?.total ?? 0,
        places: call.places,
        told: sent.map((email) => email.kind),
        latestTold: sent.at(-1)?.kind ?? null,
        // A send claimed this email for the status it read and has not
        // handed it over yet: the change waits for it.
        sending: emails.some((email) =>
          isMentorshipResultClaimInFlight(email, now),
        ),
        // Started and never confirmed: said as that, not as received.
        unconfirmed: emails
          .filter((email) => email.sentAt === null)
          .map((email) => email.kind),
        confirmedWarnings,
      });
      if (decision.outcome === "refuse") throw new Refusal(decision.message);
      if (decision.outcome === "confirm") return decision.warnings;

      await tx
        .update(mentorshipApplications)
        .set({
          status,
          reviewedByUserId: admin.id,
          reviewedAt: now,
          updatedAt: now,
        })
        .where(
          and(
            eq(mentorshipApplications.id, applicationId),
            eq(mentorshipApplications.callId, callId),
          ),
        );
      return null;
    });
  } catch (error) {
    return failure(error, "Error updating a mentorship status", {
      callId,
      applicationId,
    });
  }

  if (warnings) {
    return {
      success: false,
      message: MENTORSHIP_REVIEW_COPY.confirmChange,
      warnings,
    };
  }

  revalidateAdmin();
  return {
    success: true,
    message: `Estado actualizado: ${MENTORSHIP_STATUS_LABELS[status]}.`,
  };
}

/* ------------------------------------------------------------------ */
/* Notes                                                               */
/* ------------------------------------------------------------------ */

/** One more internal note, signed by whoever wrote it. Never shown outside. */
export async function addMentorshipApplicationNote(
  input: MentorshipNoteInput,
): Promise<MentorshipAdminResult> {
  const admin = await getMentorshipAdmin();
  if (!admin) return UNAUTHORIZED;
  const parsed = mentorshipNoteInputSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { callId, applicationId, body } = parsed.data;

  try {
    await db.transaction(async (tx) => {
      await lockApplication(tx, callId, applicationId);
      await tx.insert(mentorshipApplicationNotes).values({
        applicationId,
        authorUserId: admin.id,
        body,
      });
    });
  } catch (error) {
    return failure(error, "Error adding a mentorship note", {
      callId,
      applicationId,
    });
  }

  revalidateAdmin();
  return { success: true, message: MENTORSHIP_REVIEW_COPY.noteSaved };
}

/* ------------------------------------------------------------------ */
/* Round setup                                                         */
/* ------------------------------------------------------------------ */

/** Any constant: every save of a round waits on it, so dates never race. */
const CALL_SETUP_LOCK_KEY = 2027_0332;

const count = sql<number>`count(*)::int`.mapWith(Number);

/**
 * Creates a round, or edits one (`callId`). The dates arrive as La Paz
 * calendar days and are stored as the first round was: open from the first
 * instant of the opening day through the last one of the closing day.
 *
 * Refused: dates that overlap another round's, because the public page and
 * the form serve one round at a time. Not refused, but returned as warnings
 * to confirm: what the edit changes for a round people already applied to
 * (review.ts, `mentorshipCallEditWarnings`). The round's row is locked, which
 * the public form's insert waits on, so an application and an edit of the
 * dates are counted one after the other. The places and the deadline to
 * confirm are also refused a change while a result email that states them
 * is leaving. No edit touches an application or sends anything.
 */
export async function saveMentorshipCall(
  input: MentorshipCallInput,
): Promise<MentorshipAdminResult> {
  const admin = await getMentorshipAdmin();
  if (!admin) return UNAUTHORIZED;
  const parsed = mentorshipCallInputSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const values = parsed.data;

  let outcome: { callId: number; created: boolean } | { warnings: string[] };
  try {
    outcome = await db.transaction(
      async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(${CALL_SETUP_LOCK_KEY})`,
        );

        let current: {
          places: number;
          applicationsOpenAt: Date;
          applicationsCloseAt: Date;
          resultsOn: string;
          confirmBy: string | null;
        } | null = null;
        if (values.callId !== undefined) {
          const [row] = await tx
            .select({
              places: mentorshipCalls.places,
              applicationsOpenAt: mentorshipCalls.applicationsOpenAt,
              applicationsCloseAt: mentorshipCalls.applicationsCloseAt,
              resultsOn: mentorshipCalls.resultsOn,
              confirmBy: mentorshipCalls.confirmBy,
            })
            .from(mentorshipCalls)
            .where(eq(mentorshipCalls.id, values.callId))
            .for("update");
          if (!row) throw new Refusal(MENTORSHIP_REVIEW_COPY.callNotFound);
          current = row;
        }

        const instants = mentorshipCallInstants(values, current);

        const [overlapping] = await tx
          .select({ title: mentorshipCalls.title })
          .from(mentorshipCalls)
          .where(
            and(
              values.callId === undefined
                ? undefined
                : ne(mentorshipCalls.id, values.callId),
              lte(
                mentorshipCalls.applicationsOpenAt,
                instants.applicationsCloseAt,
              ),
              gte(
                mentorshipCalls.applicationsCloseAt,
                instants.applicationsOpenAt,
              ),
            ),
          )
          .limit(1);
        if (overlapping) {
          throw new Refusal(
            `Esas fechas se superponen con las de «${overlapping.title}». Solo una convocatoria puede recibir postulaciones a la vez.`,
          );
        }

        if (values.targetFestivalId !== null) {
          const [festival] = await tx
            .select({ id: festivals.id })
            .from(festivals)
            .where(eq(festivals.id, values.targetFestivalId))
            .limit(1);
          if (!festival) {
            throw new Refusal(
              "No encontramos ese festival. Actualizá la página.",
            );
          }
        }

        const row = {
          title: values.title,
          places: values.places,
          ...instants,
          resultsOn: values.resultsOn,
          confirmBy: values.confirmBy,
          targetFestivalId: values.targetFestivalId,
        };

        if (values.callId === undefined || !current) {
          const [created] = await tx
            .insert(mentorshipCalls)
            .values(row)
            .returning({ id: mentorshipCalls.id });
          return { callId: created!.id, created: true };
        }

        const inCall = eq(mentorshipApplications.callId, values.callId);

        // A send claims each email under this row's lock and hands it to
        // Resend after releasing it, with the places and the deadline it
        // read. Those do not change under an email that is leaving: the
        // edit waits until the send has recorded it or given it up.
        if (
          current.places !== values.places ||
          current.confirmBy !== values.confirmBy
        ) {
          const [leaving] = await tx
            .select({ id: mentorshipResultEmails.id })
            .from(mentorshipResultEmails)
            .innerJoin(
              mentorshipApplications,
              eq(
                mentorshipApplications.id,
                mentorshipResultEmails.applicationId,
              ),
            )
            .where(
              and(
                inCall,
                isNull(mentorshipResultEmails.sentAt),
                gt(
                  mentorshipResultEmails.claimedAt,
                  new Date(Date.now() - MENTORSHIP_RESULT_CLAIM_STALE_MS),
                ),
              ),
            )
            .limit(1);
          if (leaving) {
            throw new Refusal(MENTORSHIP_REVIEW_COPY.setupWhileSending);
          }
        }

        const sentEmails = () =>
          tx
            .select({ total: count })
            .from(mentorshipResultEmails)
            .innerJoin(
              mentorshipApplications,
              eq(
                mentorshipApplications.id,
                mentorshipResultEmails.applicationId,
              ),
            );
        const isSent = isNotNull(mentorshipResultEmails.sentAt);
        const isUnconfirmed = isNull(mentorshipResultEmails.sentAt);
        const isSelected = eq(mentorshipResultEmails.kind, "accepted");
        const [
          [applications],
          [outside],
          [accepted],
          [sent],
          [selected],
          [unconfirmed],
          [selectedUnconfirmed],
          selectedDeadlines,
        ] = await Promise.all([
          tx
            .select({ total: count })
            .from(mentorshipApplications)
            .where(inCall),
          tx
            .select({ total: count })
            .from(mentorshipApplications)
            .where(
              and(
                inCall,
                or(
                  lt(
                    mentorshipApplications.createdAt,
                    instants.applicationsOpenAt,
                  ),
                  gt(
                    mentorshipApplications.createdAt,
                    instants.applicationsCloseAt,
                  ),
                ),
              ),
            ),
          tx
            .select({ total: count })
            .from(mentorshipApplications)
            .where(and(inCall, eq(mentorshipApplications.status, "accepted"))),
          sentEmails().where(and(inCall, isSent)),
          sentEmails().where(and(inCall, isSent, isSelected)),
          // A send that was started and never confirmed may have arrived.
          sentEmails().where(and(inCall, isUnconfirmed)),
          sentEmails().where(and(inCall, isUnconfirmed, isSelected)),
          // The deadline each selected email stated, sent or not confirmed.
          tx
            .select({
              confirmBy: mentorshipResultEmails.confirmBy,
              sentAt: mentorshipResultEmails.sentAt,
            })
            .from(mentorshipResultEmails)
            .innerJoin(
              mentorshipApplications,
              eq(
                mentorshipApplications.id,
                mentorshipResultEmails.applicationId,
              ),
            )
            .where(and(inCall, isSelected)),
        ]);

        const warnings = mentorshipCallEditWarnings({
          current,
          next: {
            ...instants,
            places: values.places,
            resultsOn: values.resultsOn,
            confirmBy: values.confirmBy,
          },
          applications: applications?.total ?? 0,
          outsideNewDates: outside?.total ?? 0,
          accepted: accepted?.total ?? 0,
          resultEmailsSent: sent?.total ?? 0,
          selectedEmailsSent: selected?.total ?? 0,
          resultEmailsUnconfirmed: unconfirmed?.total ?? 0,
          selectedEmailsUnconfirmed: selectedUnconfirmed?.total ?? 0,
          selectedEmailDeadlines: selectedDeadlines
            .filter((row) => row.sentAt !== null)
            .map((row) => row.confirmBy),
          selectedUnconfirmedEmailDeadlines: selectedDeadlines
            .filter((row) => row.sentAt === null)
            .map((row) => row.confirmBy),
        });
        // Recomputed under the lock: accepting one set of warnings does not
        // accept another, e.g. once more applications have arrived.
        if (!warningsConfirmed(warnings, values.confirmedWarnings)) {
          return { warnings };
        }

        await tx
          .update(mentorshipCalls)
          .set({ ...row, updatedAt: new Date() })
          .where(eq(mentorshipCalls.id, values.callId));
        return { callId: values.callId, created: false };
      },
      // The overlap check after the wait must see the other save's round.
      { isolationLevel: "read committed" },
    );
  } catch (error) {
    return failure(error, "Error saving a mentorship call", {
      callId: values.callId,
    });
  }

  if ("warnings" in outcome) {
    return {
      success: false,
      message: MENTORSHIP_REVIEW_COPY.confirmChange,
      warnings: outcome.warnings,
    };
  }

  revalidateCall();
  return {
    success: true,
    callId: outcome.callId,
    message: outcome.created
      ? "Convocatoria creada."
      : "Convocatoria guardada.",
  };
}

/* ------------------------------------------------------------------ */
/* Result emails                                                       */
/* ------------------------------------------------------------------ */

/**
 * Claims one result email. The round is locked first, as every write here
 * does, so a setup edit and a claim are ordered: if the round is no longer
 * what the admin reviewed, a `RoundRefusal` ends the batch. Then, under the
 * application's lock, it checks that the application is still owed exactly
 * the email reviewed and writes the row that says it is being sent.
 *
 * Null when it is not owed (already sent, being sent by another request,
 * left for an admin to settle, or the status changed since): then nothing
 * is sent.
 *
 * A retry of an unfinished send keeps its row: the first attempt's time and
 * words stay, and only the claim's time moves.
 */
async function claimResultEmail(
  callId: number,
  applicationId: number,
  kind: MentorshipResultEmailKind,
  adminId: number,
  reviewed: MentorshipResultSendReviewed,
) {
  try {
    return await db.transaction(async (tx) => {
      const round = await lockRoundForEmails(tx, callId);
      if (!round) throw new RoundRefusal(MENTORSHIP_REVIEW_COPY.callNotFound);
      const refusal = roundRefusal(round, reviewed, false);
      if (refusal) throw new RoundRefusal(refusal);

      const application = await lockApplication(tx, callId, applicationId);
      const emails = await resultEmailsOf(tx, applicationId);
      // Read after the locks: a wait for them may have crossed midnight.
      const now = new Date();
      const plan = planMentorshipResultEmail(
        application.status,
        emails,
        now,
        round,
      );
      if (plan.group !== "send" || plan.kind !== kind) return null;
      // Only now is a selected email really about to leave.
      const noDeadline = kind === "accepted" ? deadlineRefusal(round) : null;
      if (noDeadline) throw new RoundRefusal(noDeadline);

      // Stamped by this server's clock, the one its age is later read by.
      const unfinished = emails.find(
        (email) => email.kind === kind && email.sentAt === null,
      );
      let claimId: number;
      if (unfinished) {
        await tx
          .update(mentorshipResultEmails)
          .set({ claimedAt: now, sentByUserId: adminId })
          .where(eq(mentorshipResultEmails.id, unfinished.id));
        claimId = unfinished.id;
      } else {
        const [claim] = await tx
          .insert(mentorshipResultEmails)
          .values({
            applicationId,
            kind,
            sentByUserId: adminId,
            claimedAt: now,
            firstAttemptAt: now,
            places: round.places,
            confirmBy: round.confirmBy,
          })
          .returning({ id: mentorshipResultEmails.id });
        claimId = claim!.id;
      }
      return {
        claimId,
        // This attempt's own mark on the row: its later writes name it, so
        // they touch nothing once another request has taken the send over.
        claimedAt: now,
        firstAttemptAt: unfinished?.firstAttemptAt ?? now,
        // A retry is not a first attempt: its claim stays if it fails too.
        isRetry: Boolean(unfinished),
        fullName: application.fullName,
        email: application.email,
        round,
      };
    });
  } catch (error) {
    if (error instanceof Refusal) return null;
    if (
      isUniqueViolationOn(
        error,
        (constraint) =>
          constraint === "mentorship_result_emails_application_kind_unique",
      )
    ) {
      return null;
    }
    throw error;
  }
}

/**
 * Whether a failed send certainly left nothing behind. Resend refusing the
 * request (a 4xx: validation, quota, rate limit) does, except when it says
 * an earlier request under the same key is still running. A server error
 * (5xx) may come after the email was taken, and a timeout or a dropped
 * connection says nothing either way.
 */
function nothingWentOut(error: unknown) {
  if (error instanceof MentorshipResultEmailNotReadyError) return true;
  if (isImpersonationReadOnlyError(error)) return true;
  return (
    error instanceof EmailSendError &&
    error.code !== "concurrent_idempotent_requests" &&
    error.statusCode !== null &&
    error.statusCode >= 400 &&
    error.statusCode < 500
  );
}

/**
 * "Enviar resultados": sends the result emails the admin reviewed, a few per
 * request (the screen calls again with the next ones).
 *
 * Idempotent. Each email is claimed in `mentorship_result_emails` before it
 * leaves and stamped once Resend accepts it; the unique (application, kind)
 * keeps anyone from getting the same result twice. A send Resend refused
 * gives its claim back, so a retry sends only what is missing. A send whose
 * outcome is unknown (a timeout, a server that died) keeps its claim: it is
 * retried under the same idempotency key while Resend remembers it, and
 * after that only once an admin says whether it arrived
 * (`resolveMentorshipResultEmail`).
 *
 * The request carries what the admin's page showed of the round (places,
 * deadline to confirm). It is checked again with each claim: once the round
 * is edited, nothing more is sent and the request says what it did.
 *
 * Applications still pending or shortlisted are never emailed, nor is anyone
 * whose status changed after the admin's screen loaded: those come back as
 * `skipped`.
 */
export async function sendMentorshipResultEmails(
  input: MentorshipResultSendInput,
): Promise<MentorshipResultSendResult> {
  const admin = await getMentorshipAdmin();
  if (!admin) return UNAUTHORIZED;
  const parsed = mentorshipResultSendInputSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { callId, recipients, reviewed } = parsed.data;

  const outcomes: MentorshipResultSendOutcome[] = [];
  try {
    const [call] = await db
      .select({
        places: mentorshipCalls.places,
        confirmBy: mentorshipCalls.confirmBy,
        resultsOn: mentorshipCalls.resultsOn,
      })
      .from(mentorshipCalls)
      .where(eq(mentorshipCalls.id, callId))
      .limit(1);
    if (!call) return refused(MENTORSHIP_REVIEW_COPY.callNotFound);
    // Before anything is claimed, for the whole request at once. The
    // deadline matters only if a selected email is really about to leave,
    // which the claim's own planner says: a recipient listed as accepted
    // that no longer is, or that already has the email, will be skipped and
    // refuses nothing. Each claim checks again, under its locks.
    const selectedIds = recipients
      .filter((recipient) => recipient.kind === "accepted")
      .map((recipient) => recipient.applicationId);
    let sendsSelected = false;
    if (selectedIds.length > 0) {
      const [selected, records] = await Promise.all([
        db
          .select({
            id: mentorshipApplications.id,
            status: mentorshipApplications.status,
          })
          .from(mentorshipApplications)
          .where(
            and(
              eq(mentorshipApplications.callId, callId),
              inArray(mentorshipApplications.id, selectedIds),
            ),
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
          })
          .from(mentorshipResultEmails)
          .where(inArray(mentorshipResultEmails.applicationId, selectedIds)),
      ]);
      const now = new Date();
      sendsSelected = selected.some((application) => {
        const plan = planMentorshipResultEmail(
          application.status,
          records.filter((record) => record.applicationId === application.id),
          now,
          call,
        );
        return plan.group === "send" && plan.kind === "accepted";
      });
    }
    const refusal = roundRefusal(call, reviewed, sendsSelected);
    if (refusal) return refused(refusal);

    // One at a time: Resend's rate limit is per second, and each claim
    // commits before its email leaves.
    for (const { applicationId, kind } of recipients) {
      let claim: Awaited<ReturnType<typeof claimResultEmail>>;
      try {
        claim = await claimResultEmail(
          callId,
          applicationId,
          kind,
          admin.id,
          reviewed,
        );
      } catch (error) {
        if (!(error instanceof RoundRefusal)) throw error;
        // Edited while this request ran: stop here, with what was done.
        revalidateAdmin();
        return { success: false, message: error.message, outcomes };
      }
      if (!claim) {
        outcomes.push({ applicationId, outcome: "skipped" });
        continue;
      }

      // A retry reuses its first attempt's idempotency key, which Resend
      // forgets after a day. The claim checked the window before waiting on
      // its locks: checked again here, with only the request ahead, a retry
      // that outlived it is left for a person instead of sent as new.
      if (
        claim.isRetry &&
        isMentorshipResultRetryExpired(claim.firstAttemptAt)
      ) {
        outcomes.push({ applicationId, outcome: "unconfirmed" });
        continue;
      }

      try {
        await sendMentorshipResultEmail({
          applicationId,
          kind,
          fullName: claim.fullName,
          email: claim.email,
          places: claim.round.places,
          confirmBy: claim.round.confirmBy,
          firstAttemptAt: claim.firstAttemptAt,
        });
      } catch (error) {
        // Resend said no, or nothing was handed to it: a first attempt's
        // claim goes back and the next one sends it. Anything else may have
        // landed, and so may an earlier attempt of a retry: the claim stays.
        const definite = nothingWentOut(error);
        if (definite && !claim.isRetry) {
          await db
            .delete(mentorshipResultEmails)
            .where(
              and(
                eq(mentorshipResultEmails.id, claim.claimId),
                eq(mentorshipResultEmails.claimedAt, claim.claimedAt),
                isNull(mentorshipResultEmails.sentAt),
              ),
            );
        }
        if (isImpersonationReadOnlyError(error)) {
          return IMPERSONATION_READ_ONLY_RESULT;
        }
        // The application's id and the kind of failure: never the address.
        console.error("Mentorship result email failed", {
          applicationId,
          kind,
          errorType:
            error instanceof MentorshipResultEmailNotReadyError
              ? error.name
              : sendFailureType(error),
        });
        outcomes.push({
          applicationId,
          outcome: definite && !claim.isRetry ? "failed" : "unconfirmed",
        });
        continue;
      }

      let recorded: boolean;
      try {
        const stamped = await db
          .update(mentorshipResultEmails)
          .set({ sentAt: new Date() })
          .where(
            and(
              eq(mentorshipResultEmails.id, claim.claimId),
              eq(mentorshipResultEmails.claimedAt, claim.claimedAt),
            ),
          )
          .returning({ id: mentorshipResultEmails.id });
        recorded = stamped.length > 0;
        if (!recorded) {
          // The claim is no longer this attempt's: another request took the
          // send over, or an admin settled it. It counts as sent only if
          // the row says so.
          const [row] = await db
            .select({ sentAt: mentorshipResultEmails.sentAt })
            .from(mentorshipResultEmails)
            .where(eq(mentorshipResultEmails.id, claim.claimId))
            .limit(1);
          recorded = Boolean(row?.sentAt);
        }
      } catch (error) {
        // Resend took the email and it could not be recorded. The claim
        // stays, so nothing is sent on top of it; the request stops here
        // rather than send more it may not be able to record either.
        console.error("Mentorship result email sent but not recorded", {
          applicationId,
          kind,
          ...loggableError(error),
        });
        outcomes.push({ applicationId, outcome: "unconfirmed" });
        revalidateAdmin();
        return {
          success: false,
          message: MENTORSHIP_REVIEW_COPY.sendInterrupted,
          outcomes,
        };
      }
      outcomes.push({
        applicationId,
        outcome: recorded ? "sent" : "unconfirmed",
      });
    }
  } catch (error) {
    if (isImpersonationReadOnlyError(error))
      return IMPERSONATION_READ_ONLY_RESULT;
    console.error("Error sending mentorship result emails", {
      callId,
      ...loggableError(error),
    });
    // What was sent before the failure stays recorded. The caller gets what
    // was done and stops: the rest of this request was not attempted.
    revalidateAdmin();
    return {
      success: false,
      message: MENTORSHIP_REVIEW_COPY.sendInterrupted,
      outcomes,
    };
  }

  revalidateAdmin();
  return { success: true, outcomes };
}

/**
 * Settles a send nobody could confirm (`unresolved` in review.ts): the admin
 * checked whether that email reached the person. Delivered: it is recorded
 * as sent, at the time it was first attempted. Not delivered: the claim is dropped,
 * and the application is owed whatever its status says now. Sends nothing.
 */
export async function resolveMentorshipResultEmail(
  input: MentorshipResultResolveInput,
): Promise<MentorshipAdminResult> {
  const admin = await getMentorshipAdmin();
  if (!admin) return UNAUTHORIZED;
  const parsed = mentorshipResultResolveInputSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { callId, applicationId, kind, claimedAt, delivered } = parsed.data;

  try {
    await db.transaction(async (tx) => {
      const round = await lockRoundForEmails(tx, callId);
      if (!round) throw new Refusal(MENTORSHIP_REVIEW_COPY.callNotFound);
      const application = await lockApplication(tx, callId, applicationId);
      const emails = await resultEmailsOf(tx, applicationId);
      const plan = planMentorshipResultEmail(
        application.status,
        emails,
        new Date(),
        round,
      );
      const claim = emails.find(
        (email) => email.kind === kind && email.sentAt === null,
      );
      // The answer is about the attempt the page showed, and no other.
      if (
        plan.group !== "unresolved" ||
        plan.kind !== kind ||
        !claim ||
        claim.claimedAt.getTime() !== new Date(claimedAt).getTime()
      ) {
        throw new Refusal(NO_LONGER_UNCONFIRMED);
      }
      // The request that made the attempt holds none of these locks when
      // it records or gives back its claim: the write names the attempt as
      // it was read, and settles nothing if it is no longer that.
      const stillThatAttempt = and(
        eq(mentorshipResultEmails.id, claim.id),
        eq(mentorshipResultEmails.claimedAt, claim.claimedAt),
        isNull(mentorshipResultEmails.sentAt),
      );
      const settled = delivered
        ? await tx
            .update(mentorshipResultEmails)
            .set({ sentAt: claim.firstAttemptAt })
            .where(stillThatAttempt)
            .returning({ id: mentorshipResultEmails.id })
        : await tx
            .delete(mentorshipResultEmails)
            .where(stillThatAttempt)
            .returning({ id: mentorshipResultEmails.id });
      if (settled.length === 0) throw new Refusal(NO_LONGER_UNCONFIRMED);
    });
  } catch (error) {
    return failure(error, "Error resolving a mentorship result email", {
      callId,
      applicationId,
    });
  }

  revalidateAdmin();
  return {
    success: true,
    message: delivered
      ? "Quedó registrado como enviado."
      : "Quedó registrado como no enviado.",
  };
}
