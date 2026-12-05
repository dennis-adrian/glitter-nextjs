import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import MentorshipLanding from "@/app/components/mentorship/mentorship-landing";
import MentorshipProgramBar from "@/app/components/mentorship/mentorship-program-bar";
import { requireFeatureEnabled } from "@/app/lib/feature_flags/helpers";
import { MENTORSHIP_PROGRAM_NAME } from "@/app/lib/mentorship/content";
import { MENTORSHIP_PATH } from "@/app/lib/mentorship/definitions";
import { mentorshipCallView } from "@/app/lib/mentorship/format";
import { fetchCurrentMentorshipCall } from "@/app/lib/mentorship/queries";

const DESCRIPTION =
  "Para ilustradores/as que nunca feriaron: tutorías para llegar de cero a tu primera feria y un espacio de cortesía en un festival Glitter.";

export const metadata: Metadata = {
  title: MENTORSHIP_PROGRAM_NAME,
  description: DESCRIPTION,
  alternates: { canonical: MENTORSHIP_PATH },
  openGraph: {
    title: MENTORSHIP_PROGRAM_NAME,
    description: DESCRIPTION,
    url: MENTORSHIP_PATH,
    type: "website",
    locale: "es_BO",
  },
  twitter: {
    card: "summary_large_image",
    title: MENTORSHIP_PROGRAM_NAME,
    description: DESCRIPTION,
  },
};

/**
 * The public call of the Programa de Apadrinamiento. The form lives on
 * /apadrinamiento/postular; this page explains the program and links there
 * while the round is open.
 */
export default async function MentorshipPage() {
  // Per request: the buttons change at the round's opening and closing
  // instants, and the feature flag is evaluated for the viewer.
  await connection();
  await requireFeatureEnabled("mentorship_program");

  // One clock for picking the round and for saying whether it is open.
  const now = new Date();
  const call = await fetchCurrentMentorshipCall(now);
  // No round has ever been created: there is nothing to announce.
  if (!call) notFound();
  const view = mentorshipCallView(call, now);

  return (
    <>
      <MentorshipProgramBar view={view} page="landing" />
      <MentorshipLanding view={view} />
    </>
  );
}
