"use server";

import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { after } from "next/server";
import { z } from "zod";

import { featureFlagGuard } from "@/app/lib/feature_flags/helpers";
import {
  MENTORSHIP_PRIVACY_NOTICE_VERSION,
  MENTORSHIP_TERMS_VERSION,
} from "@/app/lib/mentorship/content";
import {
  MENTORSHIP_COPY,
  type SubmitMentorshipApplicationResult,
} from "@/app/lib/mentorship/definitions";
import {
  sendMentorshipApplicationReceivedEmail,
  sendMentorshipApplicationRepeatedEmail,
} from "@/app/lib/mentorship/email";
import {
  mentorshipCallState,
  mentorshipToday,
} from "@/app/lib/mentorship/format";
import { fetchMentorshipCall } from "@/app/lib/mentorship/queries";
import { buildMentorshipApplicationSchema } from "@/app/lib/mentorship/schema";
import {
  callerFingerprint,
  consumeActionRateLimit,
} from "@/app/lib/rate-limit";
import { db } from "@/db";
import { mentorshipApplications, mentorshipCalls } from "@/db/schema";

/**
 * Per network address. Generous on purpose: applicants share a university's
 * or a family's connection, and one person may take a few tries to get the
 * form right. It only stops floods; the unique email bounds the rest.
 */
const RATE_LIMIT = { limit: 60, windowMs: 60 * 60 * 1000 };

const callIdSchema = z.number().int().positive();

/** Same answer for a new application, a repeated one and a bot. */
const RECEIVED: SubmitMentorshipApplicationResult = { success: true };

/** The round stopped being open between the first check and the insert. */
class RoundNotOpen extends Error {
  constructor(readonly closed: boolean) {
    super("The round is not open");
  }
}

/**
 * Whether the form that was sent showed the bases and the data note this
 * server would record. A tab left open across a release that changed either
 * sends the old versions, and must not be stored as accepting the new ones.
 */
function acceptedCurrentVersions(input: unknown): boolean {
  if (typeof input !== "object" || input === null) return false;
  const sent = input as {
    termsVersion?: unknown;
    privacyNoticeVersion?: unknown;
  };
  return (
    sent.termsVersion === MENTORSHIP_TERMS_VERSION &&
    sent.privacyNoticeVersion === MENTORSHIP_PRIVACY_NOTICE_VERSION
  );
}

function honeypotFilled(input: unknown): boolean {
  if (typeof input !== "object" || input === null) return false;
  const value = (input as { website?: unknown }).website;
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * Stores an application to a round of the Programa de Apadrinamiento. Server
 * actions are reachable by anyone, so everything is re-checked here: the
 * feature flag, the round's dates and the whole form, the age and every
 * required declaration included.
 *
 * One application per email and round. A second one answers exactly like the
 * first, so the form never reveals that an address has already applied; the
 * first application stands and its address is told so by email.
 */
export async function submitMentorshipApplication(
  callId: number,
  input: unknown,
): Promise<SubmitMentorshipApplicationResult> {
  const blocked = await featureFlagGuard("mentorship_program");
  if (blocked) return blocked;

  const parsedCallId = callIdSchema.safeParse(callId);
  if (!parsedCallId.success) {
    return { success: false, message: MENTORSHIP_COPY.genericError };
  }

  let allowed: boolean;
  try {
    allowed = await consumeActionRateLimit({
      key: `mentorship-application:ip:${callerFingerprint(await headers())}`,
      ...RATE_LIMIT,
    });
  } catch {
    allowed = false;
  }
  if (!allowed) {
    return { success: false, message: MENTORSHIP_COPY.tooManyRequests };
  }

  if (honeypotFilled(input)) return RECEIVED;

  const call = await fetchMentorshipCall(parsedCallId.data);
  if (!call) return { success: false, message: MENTORSHIP_COPY.genericError };

  const now = new Date();
  const state = mentorshipCallState(call, now);
  if (state === "closed") {
    return {
      success: false,
      closed: true,
      message: MENTORSHIP_COPY.closedLabel,
    };
  }
  if (state !== "open") {
    return { success: false, message: MENTORSHIP_COPY.notOpen };
  }

  if (!acceptedCurrentVersions(input)) {
    return { success: false, message: MENTORSHIP_COPY.termsChanged };
  }

  const parsed = buildMentorshipApplicationSchema({
    today: mentorshipToday(now),
    applicationsOpenAt: call.applicationsOpenAt,
    applicationsCloseAt: call.applicationsCloseAt,
    now: () => now,
  }).safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? MENTORSHIP_COPY.reviewFields,
    };
  }
  const values = parsed.data;

  let applicationId: number | null;
  let earlier: { id: number; fullName: string; createdAt: Date } | null = null;
  try {
    const saved = await db.transaction(async (tx) => {
      // The round is read again, locked against an edit of its dates
      // (saveMentorshipCall locks the same row): whichever commits first
      // decides. An edit that closed the round refuses this application, and
      // one still waiting counts it.
      const [round] = await tx
        .select({
          applicationsOpenAt: mentorshipCalls.applicationsOpenAt,
          applicationsCloseAt: mentorshipCalls.applicationsCloseAt,
        })
        .from(mentorshipCalls)
        .where(eq(mentorshipCalls.id, call.id))
        .for("share");
      // The wait for the lock may have been long: the round is judged by
      // the clock now, not by when the request arrived. `now` stays the
      // moment of consent.
      const state = round ? mentorshipCallState(round, new Date()) : "closed";
      if (state !== "open") throw new RoundNotOpen(state === "closed");

      const [inserted] = await tx
        .insert(mentorshipApplications)
        .values({
          callId: call.id,
          fullName: values.fullName,
          artistName: values.artistName,
          email: values.email,
          phone: values.phone,
          birthdate: values.birthdate,
          department: values.department,
          city: values.city,
          portfolioUrl: values.portfolioUrl,
          socialLinks: values.socialLinks,
          artDescription: values.artDescription,
          productIdeas: values.productIdeas,
          motivation: values.motivation,
          salesExperience: values.salesExperience,
          weeklyHours: values.weeklyHours,
          merchBudget: values.merchBudget,
          referralSource: values.referralSource,
          termsVersion: MENTORSHIP_TERMS_VERSION,
          privacyNoticeVersion: MENTORSHIP_PRIVACY_NOTICE_VERSION,
          consentedAt: now,
        })
        .onConflictDoNothing({
          target: [mentorshipApplications.callId, mentorshipApplications.email],
        })
        .returning({ id: mentorshipApplications.id });
      if (inserted) return { applicationId: inserted.id, earlier: null };
      {
        const [existing] = await tx
          .select({
            id: mentorshipApplications.id,
            fullName: mentorshipApplications.fullName,
            createdAt: mentorshipApplications.createdAt,
          })
          .from(mentorshipApplications)
          .where(
            and(
              eq(mentorshipApplications.callId, call.id),
              eq(mentorshipApplications.email, values.email),
            ),
          )
          .limit(1);
        return { applicationId: null, earlier: existing ?? null };
      }
    });
    applicationId = saved.applicationId;
    earlier = saved.earlier;
  } catch (error) {
    if (error instanceof RoundNotOpen) {
      return error.closed
        ? { success: false, closed: true, message: MENTORSHIP_COPY.closedLabel }
        : { success: false, message: MENTORSHIP_COPY.notOpen };
    }
    // Drizzle's error message lists every param: the applicant's name,
    // phone, email and free text. Log only what Postgres says went wrong.
    const cause = error instanceof Error && error.cause ? error.cause : error;
    const { code, constraint } = (cause ?? {}) as {
      code?: unknown;
      constraint?: unknown;
    };
    console.error("Mentorship application insert failed", {
      callId: call.id,
      code,
      constraint,
    });
    return { success: false, message: MENTORSHIP_COPY.genericError };
  }

  if (applicationId === null) {
    // A repeated email: the same screen, and a note to the address that the
    // first application is the one that counts.
    if (earlier) {
      const first = earlier;
      after(() =>
        sendMentorshipApplicationRepeatedEmail({
          applicationId: first.id,
          email: values.email,
          fullName: first.fullName,
          appliedAt: first.createdAt,
          call,
          now,
        }),
      );
    }
    return RECEIVED;
  }

  after(() =>
    sendMentorshipApplicationReceivedEmail({
      applicationId,
      call,
      values,
      termsVersion: MENTORSHIP_TERMS_VERSION,
    }),
  );

  return RECEIVED;
}
