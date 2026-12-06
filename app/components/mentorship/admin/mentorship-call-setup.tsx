import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";

import MentorshipCallForm from "@/app/components/mentorship/admin/mentorship-call-form";
import {
  formatMentorshipApplicationCount,
  MENTORSHIP_ADMIN_PATH,
  mentorshipCallAdminPath,
  type MentorshipAdminCall,
} from "@/app/lib/mentorship/admin-definitions";

const linkClass =
  "font-semibold text-primary underline-offset-2 hover:underline focus-visible:underline";

/**
 * /dashboard/apadrinamiento/nueva and …/[callId]/configurar, from plain
 * data: the heading and the round's form. `call` null creates a round.
 */
export default function MentorshipCallSetup({
  call,
  festivals,
}: {
  call: MentorshipAdminCall | null;
  festivals: { id: number; name: string }[];
}) {
  const applications = call?.statusTotals.all ?? 0;

  return (
    <div className="container flex min-w-0 max-w-4xl flex-col gap-4 p-3 pb-10 md:p-6">
      <Link
        href={call ? mentorshipCallAdminPath(call.id) : MENTORSHIP_ADMIN_PATH}
        data-installed-hidden=""
        className={`inline-flex min-h-11 items-center gap-1.5 self-start text-sm md:min-h-0 ${linkClass}`}
      >
        <ArrowLeftIcon aria-hidden="true" className="size-4 shrink-0" />
        <span className="min-w-0 break-words">
          {call ? "Postulaciones" : "Programa de Apadrinamiento"}
        </span>
      </Link>

      <div className="min-w-0">
        <h1
          className="text-2xl font-bold break-words md:text-3xl"
          data-installed-title=""
        >
          {call ? "Configurar convocatoria" : "Nueva convocatoria"}
        </h1>
        <p className="mt-1 break-words text-muted-foreground">
          {call
            ? `${call.title} · ${formatMentorshipApplicationCount(applications)}`
            : "La página pública, las bases y el formulario toman de acá las fechas y los cupos."}
        </p>
        {applications > 0 && (
          <p className="mt-2 break-words">
            Esta convocatoria ya tiene postulaciones. Cambiar las fechas no
            borra ninguna ni le avisa a nadie: antes de guardar te mostramos qué
            les dijimos a esas personas.
          </p>
        )}
      </div>

      <MentorshipCallForm call={call} festivals={festivals} />
    </div>
  );
}
