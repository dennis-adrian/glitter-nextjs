import { eq, sql } from "drizzle-orm";

import { db, pool } from "@/db";
import { mentorshipCalls } from "@/db/schema";

/**
 * One-off: creates the first round of the Programa de Apadrinamiento
 * (docs/PRD-mentorship-program.md §4.6). Later rounds are created and edited
 * in the dashboard (/dashboard/apadrinamiento/nueva), which stores the dates
 * the same way; this stays for a database that has no round yet.
 * Idempotent: a round with this title is left as it is.
 *
 *   POSTGRES_URL=… pnpm exec tsx scripts/create-mentorship-call.ts
 *
 * It writes to whatever the connection resolves to, so check the host, port
 * and database first. With POSTGRES_URL unset, env.ts builds the URL from
 * POSTGRES_HOST, POSTGRES_USER, POSTGRES_PASSWORD and POSTGRES_DATABASE, so
 * the script still runs, against whatever those four name.
 * Importing `@/db` validates the whole server environment (env.ts), so
 * CLERK_SECRET_KEY, RESEND_API_KEY and UPLOADTHING_TOKEN have to be set as
 * well, as for `pnpm migrate`; the script uses none of them.
 *
 * Columns are `timestamp` holding UTC wall-clock. La Paz is UTC−4 all year:
 * the round opens at 00:00 on 5 December 2026 and closes with the last
 * millisecond of 20 December 2026, both on La Paz's clock.
 */
const FIRST_CALL = {
  title: "Programa de Apadrinamiento 2027",
  places: 1,
  applicationsOpenAt: new Date("2026-12-05T04:00:00.000Z"),
  applicationsCloseAt: new Date("2026-12-21T03:59:59.999Z"),
  resultsOn: "2027-01-08",
  targetFestivalId: null,
};

/** Any constant: it only has to be the same in every run of this script. */
const LOCK_KEY = 2027_0105;

async function main() {
  const result = await db.transaction(
    async (tx) => {
      // Two runs at once wait here, so the second sees the first one's round.
      await tx.execute(sql`select pg_advisory_xact_lock(${LOCK_KEY})`);

      const [existing] = await tx
        .select({ id: mentorshipCalls.id })
        .from(mentorshipCalls)
        .where(eq(mentorshipCalls.title, FIRST_CALL.title))
        .limit(1);
      if (existing) return { id: existing.id, created: false };

      const [created] = await tx
        .insert(mentorshipCalls)
        .values(FIRST_CALL)
        .returning({ id: mentorshipCalls.id });
      return { id: created!.id, created: true };
    },
    // Each statement sees what committed before it: the lookup after the
    // wait must see the other run's round, whatever the database's default.
    { isolationLevel: "read committed" },
  );

  console.info(
    result.created
      ? `Created "${FIRST_CALL.title}" (id ${result.id}).`
      : `"${FIRST_CALL.title}" already exists (id ${result.id}); nothing to do.`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
