import "server-only";

import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import { cache } from "react";

import type { MentorshipCall } from "@/app/lib/mentorship/definitions";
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
 * The round `/apadrinamiento` shows: the one that is open, or else the most
 * recent one, which is either still to open or the last one that closed.
 * Null when none has been created.
 */
export const fetchCurrentMentorshipCall = cache(
  async (): Promise<MentorshipCall | null> => {
    const now = new Date();
    const [call] = await db
      .select(callColumns)
      .from(mentorshipCalls)
      .leftJoin(festivals, eq(festivals.id, mentorshipCalls.targetFestivalId))
      .orderBy(
        // The open round first, however many newer ones are scheduled. The
        // comparisons go through the columns, which encode the clock as UTC
        // like the stored values, whatever the host's time zone.
        desc(
          sql`(${and(
            lte(mentorshipCalls.applicationsOpenAt, now),
            gte(mentorshipCalls.applicationsCloseAt, now),
          )})`,
        ),
        desc(mentorshipCalls.applicationsOpenAt),
        desc(mentorshipCalls.id),
      )
      .limit(1);
    return call ?? null;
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
