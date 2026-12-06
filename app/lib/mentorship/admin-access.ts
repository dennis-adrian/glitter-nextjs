import "server-only";

import { notFound } from "next/navigation";

import { isFeatureEnabled } from "@/app/lib/feature_flags/helpers";
import { MENTORSHIP_ADMIN_COPY } from "@/app/lib/mentorship/admin-definitions";
import { requireAdmin } from "@/app/lib/users/helpers";

/**
 * Who may read the applications of the Programa de Apadrinamiento
 * (docs/PRD-mentorship-program.md §5): global admins only, with the
 * `mentorship_program` flag visible to them.
 *
 * The dashboard layout admits festival admins too, and applications hold
 * birth dates and phone numbers, so the layout's check is not enough: every
 * page asks here, and so does every query in admin-queries.ts, so that a
 * read reached from anywhere else still answers nobody but an admin.
 */

/** The admin asking, or null for anyone else or while the flag is off. */
export async function getMentorshipAdmin() {
  const viewer = await requireAdmin();
  if (!viewer) return null;
  return (await isFeatureEnabled("mentorship_program", viewer)) ? viewer : null;
}

/** The pages' gate: to anyone but an admin the section is a 404. */
export async function requireMentorshipAdmin() {
  const viewer = await getMentorshipAdmin();
  if (!viewer) notFound();
  return viewer;
}

export class MentorshipAdminAccessError extends Error {
  constructor() {
    super(MENTORSHIP_ADMIN_COPY.unauthorized);
    this.name = "MentorshipAdminAccessError";
  }
}

/** The queries' gate: throws instead of returning anything to anyone else. */
export async function assertMentorshipAdmin() {
  const viewer = await getMentorshipAdmin();
  if (!viewer) throw new MentorshipAdminAccessError();
  return viewer;
}
