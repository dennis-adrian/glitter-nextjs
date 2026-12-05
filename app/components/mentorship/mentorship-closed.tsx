import Link from "next/link";

import MentorshipStateCard from "@/app/components/mentorship/mentorship-state-card";
import { buttonVariants } from "@/app/components/ui/button";
import {
  MENTORSHIP_BASES_PATH,
  MENTORSHIP_COPY,
  MENTORSHIP_PATH,
} from "@/app/lib/mentorship/definitions";

/** /apadrinamiento/postular after the closing date: no form. */
export default function MentorshipClosed({
  closesOn,
  resultsOn,
}: {
  /** "20 de diciembre". */
  closesOn: string;
  /** "8 de enero de 2027". */
  resultsOn: string;
}) {
  return (
    <MentorshipStateCard
      title={`La convocatoria cerró el ${closesOn}`}
      actions={
        <>
          <Link
            href={MENTORSHIP_PATH}
            className={buttonVariants({ variant: "cta", size: "lg" })}
          >
            {MENTORSHIP_COPY.backToProgram}
          </Link>
          <Link
            href={MENTORSHIP_BASES_PATH}
            className={buttonVariants({ variant: "outline", size: "lg" })}
          >
            {MENTORSHIP_COPY.readBases}
          </Link>
        </>
      }
    >
      <p>
        {MENTORSHIP_COPY.closedMessage} Si postulaste, el {resultsOn} te
        avisamos el resultado por correo.
      </p>
      <p>{MENTORSHIP_COPY.closedFollowUp}</p>
    </MentorshipStateCard>
  );
}
