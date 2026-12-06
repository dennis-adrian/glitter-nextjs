import type { Metadata } from "next";
import { notFound } from "next/navigation";

import MentorshipResultEmailsView from "@/app/components/mentorship/admin/mentorship-result-emails-view";
import { ScreenTitle } from "@/app/components/navbar/screen-bar";
import { requireMentorshipAdmin } from "@/app/lib/mentorship/admin-access";
import { mentorshipCallAdminPath } from "@/app/lib/mentorship/admin-definitions";
import { parseMentorshipAdminId } from "@/app/lib/mentorship/admin-list-filters";
import {
  fetchMentorshipAdminCall,
  fetchMentorshipResultEmailRows,
} from "@/app/lib/mentorship/admin-queries";
import { previewMentorshipResultEmail } from "@/app/lib/mentorship/email";
import { MENTORSHIP_RESULT_EMAIL_KINDS } from "@/app/lib/mentorship/review";

export const metadata: Metadata = { title: "Correos de resultado" };

/**
 * Where a round's results are sent from: who gets which email, the button
 * that sends them, who gets none and why, and what already went out.
 * Opening the page sends nothing. Global admins only.
 */
export default async function MentorshipResultEmailsPage(props: {
  params: Promise<{ callId: string }>;
}) {
  await requireMentorshipAdmin();

  const callId = parseMentorshipAdminId((await props.params).callId);
  if (callId === null) notFound();

  const [call, rows] = await Promise.all([
    fetchMentorshipAdminCall(callId),
    fetchMentorshipResultEmailRows(callId),
  ]);
  if (!call) notFound();

  const [accepted, waitlist, rejected] = await Promise.all(
    MENTORSHIP_RESULT_EMAIL_KINDS.map((kind) =>
      previewMentorshipResultEmail({
        kind,
        places: call.places,
        confirmBy: call.confirmBy,
      }),
    ),
  );

  return (
    <>
      <ScreenTitle
        title="Correos de resultado"
        backHref={mentorshipCallAdminPath(callId)}
      />
      <MentorshipResultEmailsView
        call={call}
        rows={rows}
        previews={{
          accepted: accepted ?? null,
          waitlist: waitlist ?? null,
          rejected: rejected ?? null,
        }}
      />
    </>
  );
}
