import Link from "next/link";

import { MentorshipCallStateBadge } from "@/app/components/mentorship/admin/mentorship-status-badge";
import { buttonVariants } from "@/app/components/ui/button";
import { Card } from "@/app/components/ui/card";
import {
  formatMentorshipApplicationCount,
  MENTORSHIP_NEW_CALL_ADMIN_PATH,
  mentorshipCallAdminPath,
  mentorshipCallSettingsAdminPath,
  type MentorshipAdminCall,
} from "@/app/lib/mentorship/admin-definitions";
import {
  formatMentorshipIsoDate,
  formatMentorshipRange,
  formatMentorshipSeats,
  mentorshipCallState,
} from "@/app/lib/mentorship/format";

/** "2 cupos · Postulaciones del 5 al 20 de diciembre de 2026". */
export function mentorshipCallSummary(
  call: Pick<
    MentorshipAdminCall,
    "places" | "applicationsOpenAt" | "applicationsCloseAt"
  >,
) {
  return `${formatMentorshipSeats(call.places)} · Postulaciones ${formatMentorshipRange(
    call.applicationsOpenAt,
    call.applicationsCloseAt,
  )}`;
}

function pendingLine(call: MentorshipAdminCall) {
  const { pending, shortlisted, accepted } = call.statusTotals;
  return [
    pending === 1 ? "1 pendiente" : `${pending} pendientes`,
    shortlisted === 1 ? "1 preseleccionada" : `${shortlisted} preseleccionadas`,
    `${accepted} de ${call.places} aceptadas`,
  ].join(" · ");
}

/**
 * /dashboard/apadrinamiento, from plain data: every round, newest first,
 * with how many applications it holds. A card per round at any width.
 */
export default function MentorshipCallsList({
  calls,
  now,
}: {
  calls: MentorshipAdminCall[];
  /** "Now", for whether each round is open; tests pin it. */
  now?: Date;
}) {
  return (
    <div className="container flex min-w-0 max-w-4xl flex-col gap-4 p-3 pb-10 md:p-6">
      <div className="flex min-w-0 flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1
            className="text-2xl font-bold md:text-3xl"
            data-installed-title=""
          >
            Programa de Apadrinamiento
          </h1>
          <p className="mt-1 break-words text-muted-foreground">
            Las convocatorias y las postulaciones que recibió cada una.
          </p>
        </div>
        <Link
          href={MENTORSHIP_NEW_CALL_ADMIN_PATH}
          className={buttonVariants({
            wrap: true,
            className: "min-h-11 max-md:w-full md:min-h-10",
          })}
        >
          Nueva convocatoria
        </Link>
      </div>

      {calls.length === 0 ? (
        <div className="rounded-lg border border-dashed p-6">
          <h2 className="font-semibold">Todavía no hay convocatorias</h2>
          <p className="mt-1 text-sm break-words text-muted-foreground">
            Creá la primera con «Nueva convocatoria». Después vas a ver acá sus
            postulaciones.
          </p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {calls.map((call) => {
            const headingId = `mentorship-call-${call.id}`;
            return (
              <li key={call.id} className="min-w-0">
                <Card
                  role="region"
                  aria-labelledby={headingId}
                  className="flex min-w-0 flex-col gap-3 p-4 md:p-5"
                >
                  <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                    <h2
                      id={headingId}
                      className="min-w-0 text-lg leading-7 font-semibold break-words"
                    >
                      {call.title}
                    </h2>
                    <MentorshipCallStateBadge
                      state={mentorshipCallState(call, now)}
                      className="shrink-0"
                    />
                  </div>
                  <div className="min-w-0 text-sm text-muted-foreground">
                    <p className="break-words">{mentorshipCallSummary(call)}</p>
                    <p className="break-words">
                      Resultados el {formatMentorshipIsoDate(call.resultsOn)}
                      {call.festivalName ? ` · ${call.festivalName}` : ""}
                    </p>
                  </div>
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold tabular-nums">
                        {formatMentorshipApplicationCount(
                          call.statusTotals.all,
                        )}
                      </p>
                      {call.statusTotals.all > 0 && (
                        <p className="text-sm break-words text-muted-foreground tabular-nums">
                          {pendingLine(call)}
                        </p>
                      )}
                    </div>
                    <div className="flex min-w-0 flex-wrap gap-2 max-md:w-full">
                      <Link
                        href={mentorshipCallSettingsAdminPath(call.id)}
                        aria-label={`Configurar ${call.title}`}
                        className={buttonVariants({
                          variant: "ghost",
                          wrap: true,
                          className:
                            "min-h-11 max-md:flex-1 max-md:basis-32 md:min-h-10",
                        })}
                      >
                        Configurar
                      </Link>
                      <Link
                        href={mentorshipCallAdminPath(call.id)}
                        aria-label={`Ver postulaciones de ${call.title}`}
                        className={buttonVariants({
                          variant: "outline",
                          wrap: true,
                          className:
                            "min-h-11 max-md:flex-1 max-md:basis-40 md:min-h-10",
                        })}
                      >
                        Ver postulaciones
                      </Link>
                    </div>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
