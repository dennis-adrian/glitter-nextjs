import type { Metadata } from "next";

import MentorshipCallsList from "@/app/components/mentorship/admin/mentorship-calls-list";
import { requireMentorshipAdmin } from "@/app/lib/mentorship/admin-access";
import { fetchMentorshipAdminCalls } from "@/app/lib/mentorship/admin-queries";

export const metadata: Metadata = { title: "Programa de Apadrinamiento" };

/**
 * The rounds of the Programa de Apadrinamiento, newest first, each with its
 * application counts (docs/PRD-mentorship-program.md §5). Global admins
 * only: the dashboard layout also admits festival admins.
 */
export default async function MentorshipAdminPage() {
  await requireMentorshipAdmin();
  const calls = await fetchMentorshipAdminCalls();
  return <MentorshipCallsList calls={calls} />;
}
