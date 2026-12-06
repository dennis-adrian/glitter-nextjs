"use server";

import {
  and,
  eq,
  gt,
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
  MENTORSHIP_REVIEW_COPY,
  type MentorshipAdminResult,
  mentorshipCallEditWarnings,
  type MentorshipCallInput,
  mentorshipCallInputSchema,
  mentorshipCallInstants,
  type MentorshipNoteInput,
  mentorshipNoteInputSchema,
  type MentorshipResultEmailKind,
  type MentorshipResultResolveInput,
  mentorshipResultResolveInputSchema,
  type MentorshipResultSendInput,
  mentorshipResultSendInputSchema,
  type MentorshipResultSendOutcome,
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
      sentAt: mentorshipResultEmails.sentAt,
    })
    .from(mentorshipResultEmails)
    .where(eq(mentorshipResultEmails.applicationId, applicationId));
}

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

      const decision = decideMentorshipStatusChange({
        from: application.status,
        to: status,
        expectedFrom: expectedStatus,
        acceptedOthers: accepted?.total ?? 0,
        places: call.places,
        // A send in flight counts: the email is on its way.
        told: emails.map((email) => email.kind),
        confirmedWarnings,
      });
      if (decision.outcome === "refuse") throw new Refusal(decision.message);
      if (decision.outcome === "confirm") return decision.warnings;

      const now = new Date();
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
 * dates are counted one after the other. No edit touches an application or
 * sends anything.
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
        const [[applications], [outside], [accepted], [sent], [selected]] =
          await Promise.all([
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
              .where(
                and(inCall, eq(mentorshipApplications.status, "accepted")),
              ),
            sentEmails().where(
              and(inCall, isNotNull(mentorshipResultEmails.sentAt)),
            ),
            sentEmails().where(
              and(
                inCall,
                isNotNull(mentorshipResultEmails.sentAt),
                eq(mentorshipResultEmails.kind, "accepted"),
              ),
            ),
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
 * Claims one result email: under the application's lock, checks that it is
 * still owed exactly the email the admin reviewed, and writes the row that
 * says it is being sent. Null when it is not owed (already sent, being sent
 * by another request, or the status changed since): then nothing is sent.
 */
async function claimResultEmail(
  callId: number,
  applicationId: number,
  kind: MentorshipResultEmailKind,
  adminId: number,
) {
  try {
    return await db.transaction(async (tx) => {
      const application = await lockApplication(tx, callId, applicationId);
      const emails = await resultEmailsOf(tx, applicationId);
      const plan = planMentorshipResultEmail(application.status, emails);
      if (plan.group !== "send" || plan.kind !== kind) return null;

      // A claim that outlived its request is retaken: the plan allows it only
      // while Resend still remembers its key, so it cannot deliver twice.
      await tx
        .delete(mentorshipResultEmails)
        .where(
          and(
            eq(mentorshipResultEmails.applicationId, applicationId),
            eq(mentorshipResultEmails.kind, kind),
            isNull(mentorshipResultEmails.sentAt),
          ),
        );
      const [claim] = await tx
        .insert(mentorshipResultEmails)
        // Stamped by this server's clock, the one its age is later read by.
        .values({
          applicationId,
          kind,
          sentByUserId: adminId,
          claimedAt: new Date(),
        })
        .returning({ id: mentorshipResultEmails.id });
      return {
        claimId: claim!.id,
        fullName: application.fullName,
        email: application.email,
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
 * deadline to confirm): if the round was edited since, nothing is sent.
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
      })
      .from(mentorshipCalls)
      .where(eq(mentorshipCalls.id, callId))
      .limit(1);
    if (!call) return refused(MENTORSHIP_REVIEW_COPY.callNotFound);
    if (
      call.places !== reviewed.places ||
      call.confirmBy !== reviewed.confirmBy
    ) {
      return refused(MENTORSHIP_REVIEW_COPY.callChanged);
    }
    if (recipients.some((recipient) => recipient.kind === "accepted")) {
      if (!call.confirmBy) {
        return refused(MENTORSHIP_REVIEW_COPY.confirmByMissing);
      }
      // The email would ask to confirm by a day that is gone. The deadline
      // day itself is still fine.
      if (isMentorshipConfirmByPast(call.confirmBy)) {
        return refused(MENTORSHIP_REVIEW_COPY.confirmByPast);
      }
    }

    // One at a time: Resend's rate limit is per second, and each claim
    // commits before its email leaves.
    for (const { applicationId, kind } of recipients) {
      const claim = await claimResultEmail(
        callId,
        applicationId,
        kind,
        admin.id,
      );
      if (!claim) {
        outcomes.push({ applicationId, outcome: "skipped" });
        continue;
      }

      try {
        await sendMentorshipResultEmail({
          applicationId,
          kind,
          fullName: claim.fullName,
          email: claim.email,
          places: call.places,
          confirmBy: call.confirmBy,
        });
      } catch (error) {
        // Resend said no, or nothing was handed to it: the claim goes back
        // and the next attempt sends this one. Anything else (a timeout, a
        // dropped connection) may have landed, so the claim stays.
        const nothingLeft =
          error instanceof EmailSendError ||
          error instanceof MentorshipResultEmailNotReadyError ||
          isImpersonationReadOnlyError(error);
        if (nothingLeft) {
          await db
            .delete(mentorshipResultEmails)
            .where(
              and(
                eq(mentorshipResultEmails.id, claim.claimId),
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
        outcomes.push({ applicationId, outcome: "failed" });
        continue;
      }

      await db
        .update(mentorshipResultEmails)
        .set({ sentAt: new Date() })
        .where(eq(mentorshipResultEmails.id, claim.claimId));
      outcomes.push({ applicationId, outcome: "sent" });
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
 * as sent, at the time it was attempted. Not delivered: the claim is dropped,
 * and the application is owed whatever its status says now. Sends nothing.
 */
export async function resolveMentorshipResultEmail(
  input: MentorshipResultResolveInput,
): Promise<MentorshipAdminResult> {
  const admin = await getMentorshipAdmin();
  if (!admin) return UNAUTHORIZED;
  const parsed = mentorshipResultResolveInputSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { callId, applicationId, kind, delivered } = parsed.data;

  try {
    await db.transaction(async (tx) => {
      const application = await lockApplication(tx, callId, applicationId);
      const emails = await resultEmailsOf(tx, applicationId);
      const plan = planMentorshipResultEmail(application.status, emails);
      const claim = emails.find(
        (email) => email.kind === kind && email.sentAt === null,
      );
      if (plan.group !== "unresolved" || plan.kind !== kind || !claim) {
        throw new Refusal(
          "Ese envío ya no está sin confirmar. Actualizá la página.",
        );
      }
      if (delivered) {
        await tx
          .update(mentorshipResultEmails)
          .set({ sentAt: claim.claimedAt })
          .where(eq(mentorshipResultEmails.id, claim.id));
      } else {
        await tx
          .delete(mentorshipResultEmails)
          .where(eq(mentorshipResultEmails.id, claim.id));
      }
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
