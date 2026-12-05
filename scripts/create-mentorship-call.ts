import { eq } from "drizzle-orm";

import { MENTORSHIP_TERMS_VERSION } from "@/app/lib/mentorship/content";
import { db, pool } from "@/db";
import { mentorshipCalls } from "@/db/schema";

/**
 * One-off: creates the first round of the Programa de Apadrinamiento
 * (docs/PRD-mentorship-program.md §4.6), until the dashboard has a setup
 * page for rounds. Idempotent: a round with this title is left as it is.
 *
 *   POSTGRES_URL=… pnpm exec tsx scripts/create-mentorship-call.ts
 *
 * It writes to whatever POSTGRES_URL resolves to, so check that first.
 *
 * Columns are `timestamp` holding UTC wall-clock. La Paz is UTC−4 all year:
 * the round opens at 00:00 on 5 December 2026 and closes at the end of
 * 20 December 2026, both on La Paz's clock.
 */
const FIRST_CALL = {
  title: "Programa de Apadrinamiento 2027",
  places: 2,
  applicationsOpenAt: new Date("2026-12-05T04:00:00.000Z"),
  applicationsCloseAt: new Date("2026-12-21T03:59:59.000Z"),
  resultsOn: "2027-01-08",
  targetFestivalId: null,
  termsVersion: MENTORSHIP_TERMS_VERSION,
};

async function main() {
  const [existing] = await db
    .select({ id: mentorshipCalls.id })
    .from(mentorshipCalls)
    .where(eq(mentorshipCalls.title, FIRST_CALL.title))
    .limit(1);
  if (existing) {
    console.info(
      `"${FIRST_CALL.title}" already exists (id ${existing.id}); nothing to do.`,
    );
    return;
  }

  const [created] = await db
    .insert(mentorshipCalls)
    .values(FIRST_CALL)
    .returning({ id: mentorshipCalls.id });
  console.info(`Created "${FIRST_CALL.title}" (id ${created!.id}).`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
