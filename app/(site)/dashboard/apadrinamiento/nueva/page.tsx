import type { Metadata } from "next";

import MentorshipCallSetup from "@/app/components/mentorship/admin/mentorship-call-setup";
import { ScreenTitle } from "@/app/components/navbar/screen-bar";
import { requireMentorshipAdmin } from "@/app/lib/mentorship/admin-access";
import { MENTORSHIP_ADMIN_PATH } from "@/app/lib/mentorship/admin-definitions";
import { fetchMentorshipFestivalOptions } from "@/app/lib/mentorship/admin-queries";

export const metadata: Metadata = { title: "Nueva convocatoria" };

/**
 * Creates a round of the Programa de Apadrinamiento: what the one-off
 * scripts/create-mentorship-call.ts did for the first one. Global admins
 * only.
 */
export default async function NewMentorshipCallPage() {
  await requireMentorshipAdmin();
  const festivals = await fetchMentorshipFestivalOptions();

  return (
    <>
      <ScreenTitle
        title="Nueva convocatoria"
        backHref={MENTORSHIP_ADMIN_PATH}
      />
      <MentorshipCallSetup call={null} festivals={festivals} />
    </>
  );
}
