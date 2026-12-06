import type { Metadata } from "next";
import { notFound } from "next/navigation";

import MentorshipApplicationDetail from "@/app/components/mentorship/admin/mentorship-application-detail";
import { ScreenTitle } from "@/app/components/navbar/screen-bar";
import type { RawSearchParams } from "@/app/lib/credits/admin-definitions";
import { requireMentorshipAdmin } from "@/app/lib/mentorship/admin-access";
import { mentorshipCallAdminPath } from "@/app/lib/mentorship/admin-definitions";
import {
  mentorshipListQuery,
  parseMentorshipAdminId,
  parseMentorshipListFilters,
  withMentorshipListQuery,
} from "@/app/lib/mentorship/admin-list-filters";
import {
  fetchMentorshipAdminCall,
  fetchMentorshipApplicationDetail,
  fetchMentorshipApplicationReview,
} from "@/app/lib/mentorship/admin-queries";

// The name is the applicant's: it stays out of the tab title and history.
export const metadata: Metadata = { title: "Postulación de apadrinamiento" };

/**
 * One application: every answer, the age on the day it arrived, the
 * portfolio and other links, the versions accepted, and its review: the
 * status with who last changed it, and the internal notes. Global admins
 * only. The query string is the list's, so "back" returns to the
 * same search, filters and page.
 */
export default async function MentorshipApplicationAdminPage(props: {
  params: Promise<{ callId: string; applicationId: string }>;
  searchParams: Promise<RawSearchParams>;
}) {
  await requireMentorshipAdmin();

  const params = await props.params;
  const callId = parseMentorshipAdminId(params.callId);
  const applicationId = parseMentorshipAdminId(params.applicationId);
  if (callId === null || applicationId === null) notFound();

  const [call, application, review] = await Promise.all([
    fetchMentorshipAdminCall(callId),
    fetchMentorshipApplicationDetail(callId, applicationId),
    fetchMentorshipApplicationReview(callId, applicationId),
  ]);
  if (!call || !application || !review) notFound();

  const backHref = withMentorshipListQuery(
    mentorshipCallAdminPath(callId),
    mentorshipListQuery(parseMentorshipListFilters(await props.searchParams)),
  );

  return (
    <>
      <ScreenTitle title="Postulación" backHref={backHref} />
      <MentorshipApplicationDetail
        application={application}
        review={review}
        callTitle={call.title}
        backHref={backHref}
      />
    </>
  );
}
