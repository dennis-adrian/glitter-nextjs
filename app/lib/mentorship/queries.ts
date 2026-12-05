import "server-only";

import { desc, eq } from "drizzle-orm";
import { cache } from "react";

import type { MentorshipCall } from "@/app/lib/mentorship/definitions";
import { mentorshipCallState } from "@/app/lib/mentorship/format";
import { db } from "@/db";
import { festivals, mentorshipCalls } from "@/db/schema";

/** Reads for the public call of the Programa de Apadrinamiento. */

const callColumns = {
  id: mentorshipCalls.id,
  title: mentorshipCalls.title,
  places: mentorshipCalls.places,
  applicationsOpenAt: mentorshipCalls.applicationsOpenAt,
  applicationsCloseAt: mentorshipCalls.applicationsCloseAt,
  resultsOn: mentorshipCalls.resultsOn,
  festivalName: festivals.name,
  termsVersion: mentorshipCalls.termsVersion,
};

/**
 * The round to show out of `calls` (newest opening first): the one that is
 * open, or else the most recent one, which is either still to open or the
 * last one that closed.
 */
export function pickCurrentMentorshipCall(
  calls: MentorshipCall[],
  now: Date = new Date(),
): MentorshipCall | null {
  return (
    calls.find((call) => mentorshipCallState(call, now) === "open") ??
    calls[0] ??
    null
  );
}

/** The round `/apadrinamiento` shows. Null when none has been created. */
export const fetchCurrentMentorshipCall = cache(
  async (): Promise<MentorshipCall | null> => {
    const calls = await db
      .select(callColumns)
      .from(mentorshipCalls)
      .leftJoin(festivals, eq(festivals.id, mentorshipCalls.targetFestivalId))
      .orderBy(
        desc(mentorshipCalls.applicationsOpenAt),
        desc(mentorshipCalls.id),
      )
      .limit(10);
    return pickCurrentMentorshipCall(calls);
  },
);

/** A specific round, for the server action. */
export async function fetchMentorshipCall(
  callId: number,
): Promise<MentorshipCall | null> {
  const [call] = await db
    .select(callColumns)
    .from(mentorshipCalls)
    .leftJoin(festivals, eq(festivals.id, mentorshipCalls.targetFestivalId))
    .where(eq(mentorshipCalls.id, callId))
    .limit(1);
  return call ?? null;
}
