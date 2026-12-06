import type { Metadata } from "next";
import { notFound } from "next/navigation";

import MentorshipCallSetup from "@/app/components/mentorship/admin/mentorship-call-setup";
import { ScreenTitle } from "@/app/components/navbar/screen-bar";
import { requireMentorshipAdmin } from "@/app/lib/mentorship/admin-access";
import { mentorshipCallAdminPath } from "@/app/lib/mentorship/admin-definitions";
import { parseMentorshipAdminId } from "@/app/lib/mentorship/admin-list-filters";
import {
  fetchMentorshipAdminCall,
  fetchMentorshipFestivalOptions,
} from "@/app/lib/mentorship/admin-queries";

export const metadata: Metadata = { title: "Configurar convocatoria" };

/**
 * A round's setup: title, places, dates, results day, the deadline to
 * confirm and the target festival. Global admins only.
 */
export default async function MentorshipCallSettingsPage(props: {
  params: Promise<{ callId: string }>;
}) {
  await requireMentorshipAdmin();

  const callId = parseMentorshipAdminId((await props.params).callId);
  if (callId === null) notFound();

  const [call, festivals] = await Promise.all([
    fetchMentorshipAdminCall(callId),
    fetchMentorshipFestivalOptions(),
  ]);
  if (!call) notFound();

  return (
    <>
      <ScreenTitle
        title="Configurar convocatoria"
        backHref={mentorshipCallAdminPath(callId)}
      />
      <MentorshipCallSetup call={call} festivals={festivals} />
    </>
  );
}
