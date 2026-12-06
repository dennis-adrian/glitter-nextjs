import type { Metadata } from "next";
import { notFound } from "next/navigation";

import MentorshipApplicationsView from "@/app/components/mentorship/admin/mentorship-applications-view";
import { ScreenTitle } from "@/app/components/navbar/screen-bar";
import type { RawSearchParams } from "@/app/lib/credits/admin-definitions";
import { requireMentorshipAdmin } from "@/app/lib/mentorship/admin-access";
import { MENTORSHIP_ADMIN_PATH } from "@/app/lib/mentorship/admin-definitions";
import {
  parseMentorshipAdminId,
  parseMentorshipListFilters,
} from "@/app/lib/mentorship/admin-list-filters";
import {
  fetchMentorshipAdminCall,
  fetchMentorshipApplicationsPage,
} from "@/app/lib/mentorship/admin-queries";

export const metadata: Metadata = { title: "Postulaciones de apadrinamiento" };

/**
 * A round's applications: totals per status, and the list, searchable by
 * name, artist name or email, filterable by status, department and how they
 * heard of the program, ordered by date. Read-only. Global admins only.
 */
export default async function MentorshipCallAdminPage(props: {
  params: Promise<{ callId: string }>;
  searchParams: Promise<RawSearchParams>;
}) {
  await requireMentorshipAdmin();

  const callId = parseMentorshipAdminId((await props.params).callId);
  if (callId === null) notFound();
  const filters = parseMentorshipListFilters(await props.searchParams);

  const [call, page] = await Promise.all([
    fetchMentorshipAdminCall(callId),
    fetchMentorshipApplicationsPage(callId, filters),
  ]);
  if (!call) notFound();

  return (
    <>
      <ScreenTitle title={call.title} backHref={MENTORSHIP_ADMIN_PATH} />
      <MentorshipApplicationsView call={call} page={page} filters={filters} />
    </>
  );
}
