import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import MentorshipBases from "@/app/components/mentorship/mentorship-bases";
import MentorshipProgramBar from "@/app/components/mentorship/mentorship-program-bar";
import { requireFeatureEnabled } from "@/app/lib/feature_flags/helpers";
import { MENTORSHIP_BASES_PATH } from "@/app/lib/mentorship/definitions";
import { mentorshipCallView } from "@/app/lib/mentorship/format";
import { fetchCurrentMentorshipCall } from "@/app/lib/mentorship/queries";

export const metadata: Metadata = {
  title: "Bases del Programa de Apadrinamiento",
  description:
    "Las bases de la convocatoria del Programa de Apadrinamiento Glitter: quién puede postular, qué incluye, tus compromisos y cómo se elige.",
  alternates: { canonical: MENTORSHIP_BASES_PATH },
};

/** The full rules of the call, with the downloadable copy. */
export default async function MentorshipBasesPage() {
  await connection();
  await requireFeatureEnabled("mentorship_program");

  const call = await fetchCurrentMentorshipCall();
  if (!call) notFound();
  const view = mentorshipCallView(call);

  return (
    <>
      <MentorshipProgramBar view={view} page="bases" />
      <MentorshipBases view={view} />
    </>
  );
}
