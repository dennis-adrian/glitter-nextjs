import "server-only";

import { desc, eq } from "drizzle-orm";

import { loggableError } from "@/app/lib/errors/loggable-error";
import type { SurveyLinkRow } from "@/app/lib/surveys/definitions";
import {
  isSurveyDestination,
  isSurveySlug,
  SURVEY_DESTINATIONS,
  surveyDestination,
} from "@/app/lib/surveys/destinations";
import { db } from "@/db";
import { surveyLinks } from "@/db/schema";

/**
 * Where `/survey/{slug}` leads, or null for home. A stored link wins over
 * the code's entry of the same slug, and is checked against the allowed
 * hosts again here: what the table holds is not trusted to have been.
 *
 * A database that cannot be read falls back on the code's list, so a link
 * already sent keeps working through an outage.
 */
export async function resolveSurveyDestination(
  slug: string,
): Promise<string | null> {
  if (!isSurveySlug(slug)) return null;
  let stored: { url: string } | undefined;
  try {
    [stored] = await db
      .select({ url: surveyLinks.url })
      .from(surveyLinks)
      .where(eq(surveyLinks.slug, slug))
      .limit(1);
  } catch (error) {
    console.error("survey link: could not be read", loggableError(error));
    return surveyDestination(slug);
  }
  if (stored) return isSurveyDestination(stored.url) ? stored.url : null;
  return surveyDestination(slug);
}

/** Every link for the dashboard: stored ones, newest first, then the code's. */
export async function fetchSurveyLinks(): Promise<SurveyLinkRow[]> {
  const stored = await db
    .select()
    .from(surveyLinks)
    .orderBy(desc(surveyLinks.createdAt), desc(surveyLinks.id));
  const taken = new Set(stored.map((row) => row.slug));
  return [
    ...stored.map(
      (row): SurveyLinkRow => ({
        id: row.id,
        slug: row.slug,
        url: row.url,
        source: "stored",
        allowed: isSurveyDestination(row.url),
        updatedAt: row.updatedAt,
      }),
    ),
    ...Object.entries(SURVEY_DESTINATIONS)
      .filter(([slug]) => !taken.has(slug))
      .map(
        ([slug, url]): SurveyLinkRow => ({
          id: null,
          slug,
          url,
          source: "builtin",
          allowed: isSurveyDestination(url),
          updatedAt: null,
        }),
      ),
  ];
}
