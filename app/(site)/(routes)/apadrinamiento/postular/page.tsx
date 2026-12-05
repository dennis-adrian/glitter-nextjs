import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import MentorshipApplicationWizard from "@/app/components/mentorship/mentorship-application-wizard";
import MentorshipClosed from "@/app/components/mentorship/mentorship-closed";
import MentorshipFormShell from "@/app/components/mentorship/mentorship-form-shell";
import { requireFeatureEnabled } from "@/app/lib/feature_flags/helpers";
import { mentorshipBasesSummary } from "@/app/lib/mentorship/content";
import {
  MENTORSHIP_APPLY_PATH,
  MENTORSHIP_PATH,
} from "@/app/lib/mentorship/definitions";
import { mentorshipCallView } from "@/app/lib/mentorship/format";
import { fetchCurrentMentorshipCall } from "@/app/lib/mentorship/queries";

export const metadata: Metadata = {
  title: "Postulá al Programa de Apadrinamiento",
  description:
    "Postulá al Programa de Apadrinamiento Glitter en 3 pasos: sobre vos, tu trabajo y compromisos.",
  alternates: { canonical: MENTORSHIP_APPLY_PATH },
  robots: { index: false },
};

/**
 * The application form, on its own page with no site navigation
 * (`data-bare-page`). After the closing date it says so instead of showing
 * the form; before the opening date there is nothing to fill in yet, so it
 * sends people back to /apadrinamiento, whose button says when it opens.
 */
export default async function MentorshipApplyPage() {
  await connection();
  await requireFeatureEnabled("mentorship_program");

  // One clock for picking the round and for saying whether it is open.
  const now = new Date();
  const call = await fetchCurrentMentorshipCall(now);
  if (!call) notFound();
  const view = mentorshipCallView(call, now);
  if (view.state === "upcoming") redirect(MENTORSHIP_PATH);

  return (
    <div data-bare-page="">
      {view.state === "closed" ? (
        <MentorshipFormShell>
          <MentorshipClosed
            closesOn={view.closesOn}
            resultsOn={view.resultsOn}
          />
        </MentorshipFormShell>
      ) : (
        // The form brings its own frame: its header follows the step.
        <MentorshipApplicationWizard
          callId={call.id}
          applicationsOpenAt={call.applicationsOpenAt}
          applicationsCloseAt={call.applicationsCloseAt}
          closesOn={view.closesOnLong}
          resultsOn={view.resultsOn}
          summary={mentorshipBasesSummary(view)}
        />
      )}
    </div>
  );
}
