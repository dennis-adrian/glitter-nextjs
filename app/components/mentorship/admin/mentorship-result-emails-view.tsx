import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import MentorshipResultEmailResolve from "@/app/components/mentorship/admin/mentorship-result-email-resolve";
import MentorshipResultEmailsSend from "@/app/components/mentorship/admin/mentorship-result-emails-send";
import MentorshipStatusBadge from "@/app/components/mentorship/admin/mentorship-status-badge";
import { SectionCard } from "@/app/components/volunteers/admin/tasks/application-sections";
import {
  formatMentorshipDateTime,
  mentorshipApplicationAdminPath,
  mentorshipCallAdminPath,
  mentorshipCallSettingsAdminPath,
  type MentorshipAdminCall,
} from "@/app/lib/mentorship/admin-definitions";
import type { MentorshipResultEmailPreview } from "@/app/lib/mentorship/email";
import {
  formatMentorshipIsoDate,
  formatMentorshipSeats,
  mentorshipToday,
} from "@/app/lib/mentorship/format";
import {
  formatMentorshipEmailCount,
  isMentorshipConfirmByPast,
  MENTORSHIP_RESULT_EMAIL_KINDS,
  MENTORSHIP_RESULT_EMAIL_LABELS,
  MENTORSHIP_REVIEW_COPY,
  type MentorshipResultEmailKind,
  type MentorshipResultEmailRow,
} from "@/app/lib/mentorship/review";

const linkClass =
  "font-semibold text-primary underline-offset-2 hover:underline focus-visible:underline";

type RowOf<Group extends MentorshipResultEmailRow["plan"]["group"]> =
  MentorshipResultEmailRow & {
    plan: Extract<MentorshipResultEmailRow["plan"], { group: Group }>;
  };

function rowsOf<Group extends MentorshipResultEmailRow["plan"]["group"]>(
  rows: MentorshipResultEmailRow[],
  group: Group,
): RowOf<Group>[] {
  return rows.filter((row): row is RowOf<Group> => row.plan.group === group);
}

/** "1 persona", "12 personas". */
function people(count: number) {
  return count === 1 ? "1 persona" : `${count} personas`;
}

/** A name leading to the application, its address under it, and a note. */
function Person({
  callId,
  row,
  children,
}: {
  callId: number;
  row: MentorshipResultEmailRow;
  children?: ReactNode;
}) {
  return (
    <li className="flex min-w-0 flex-col border-t py-2 first:border-t-0 first:pt-0 last:pb-0">
      <Link
        href={mentorshipApplicationAdminPath(callId, row.applicationId)}
        className={`inline-flex min-h-11 items-center self-start md:min-h-0 ${linkClass}`}
      >
        <span className="min-w-0 break-words wrap-anywhere">
          {row.fullName}
        </span>
      </Link>
      <span className="text-sm wrap-anywhere text-muted-foreground">
        {row.email}
      </span>
      {children && (
        <div className="mt-1 text-sm break-words text-muted-foreground">
          {children}
        </div>
      )}
    </li>
  );
}

function Notice({
  tone,
  children,
}: {
  tone: "amber" | "red";
  children: ReactNode;
}) {
  return (
    <p
      className={
        tone === "red"
          ? "rounded-md border border-red-300 bg-red-50 px-3 py-2 break-words text-red-900 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200"
          : "rounded-md border border-amber-300 bg-amber-50 px-3 py-2 break-words text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
      }
    >
      {children}
    </p>
  );
}

/**
 * /dashboard/apadrinamiento/[callId]/resultados, from plain data: who gets
 * which result email, the one button that sends them, who gets none and
 * why, and what already went out. Nothing is sent by opening this page or
 * by changing a status: only by the button, after its confirmation.
 */
export default function MentorshipResultEmailsView({
  call,
  rows,
  previews,
  now,
}: {
  call: MentorshipAdminCall;
  rows: MentorshipResultEmailRow[];
  /** Each email's subject and text, as the round would send it today. */
  previews: Record<
    MentorshipResultEmailKind,
    MentorshipResultEmailPreview | null
  >;
  /** "Now", for whether the results day has come; tests pin it. */
  now?: Date;
}) {
  const toSend = rowsOf(rows, "send");
  const sending = rowsOf(rows, "sending");
  const unresolved = rowsOf(rows, "unresolved");
  const undecided = rowsOf(rows, "undecided");
  const changed = rowsOf(rows, "changed");
  // Every email that went out, newest first: also those of people whose
  // status moved on afterwards.
  const sent = rows
    .flatMap((row) => row.sent.map((email) => ({ row, email })))
    .sort((a, b) => b.email.sentAt.getTime() - a.email.sentAt.getTime());

  const byKind = MENTORSHIP_RESULT_EMAIL_KINDS.map((kind) => ({
    kind,
    rows: toSend.filter((row) => row.plan.kind === kind),
  })).filter((group) => group.rows.length > 0);

  const accepted = rows.filter((row) => row.status === "accepted").length;
  const isBeforeResults = mentorshipToday(now) < call.resultsOn;
  // The selected email states the deadline: it needs one, and one not past.
  const sendsSelected = toSend.some((row) => row.plan.kind === "accepted");
  const confirmByProblem = !sendsSelected
    ? null
    : !call.confirmBy
      ? MENTORSHIP_REVIEW_COPY.confirmByMissing
      : isMentorshipConfirmByPast(call.confirmBy, now)
        ? MENTORSHIP_REVIEW_COPY.confirmByPast
        : null;

  const warnings: string[] = [];
  if (isBeforeResults) {
    warnings.push(
      `La fecha de resultados de esta convocatoria es el ${formatMentorshipIsoDate(call.resultsOn)}, y todavía no llegó.`,
    );
  }
  if (undecided.length > 0) {
    warnings.push(
      `${people(undecided.length)} ${undecided.length === 1 ? "sigue" : "siguen"} sin decisión (pendiente o preseleccionada) y no ${undecided.length === 1 ? "recibe" : "reciben"} ningún correo ahora.`,
    );
  }
  if (accepted > call.places) {
    warnings.push(
      `Hay ${accepted} postulaciones aceptadas y la convocatoria tiene ${formatMentorshipSeats(call.places)}.`,
    );
  }

  const summary = `${formatMentorshipEmailCount(toSend.length)}: ${byKind
    .map(
      (group) =>
        `${group.rows.length} «${MENTORSHIP_RESULT_EMAIL_LABELS[group.kind]}»`,
    )
    .join(", ")}.`;

  return (
    <div className="container flex min-w-0 max-w-4xl flex-col gap-4 p-3 pb-10 md:p-6">
      <Link
        href={mentorshipCallAdminPath(call.id)}
        data-installed-hidden=""
        className={`inline-flex min-h-11 items-center gap-1.5 self-start text-sm md:min-h-0 ${linkClass}`}
      >
        <ArrowLeftIcon aria-hidden="true" className="size-4 shrink-0" />
        <span className="min-w-0 break-words">Postulaciones</span>
      </Link>

      <div className="min-w-0">
        <h1
          className="text-2xl font-bold break-words md:text-3xl"
          data-installed-title=""
        >
          Correos de resultado
        </h1>
        <p className="mt-1 break-words text-muted-foreground">
          {call.title} · Resultados el {formatMentorshipIsoDate(call.resultsOn)}
        </p>
        <p className="mt-2 break-words">
          Cambiar el estado de una postulación no le avisa nada a nadie. Los
          resultados salen solo desde acá, cuando toques el botón, y cada
          persona recibe cada correo una sola vez.
        </p>
      </div>

      {warnings.map((warning) => (
        <Notice key={warning} tone="amber">
          {warning}
        </Notice>
      ))}
      {confirmByProblem && (
        <Notice tone="red">
          {confirmByProblem}{" "}
          <Link
            href={mentorshipCallSettingsAdminPath(call.id)}
            className="font-semibold underline underline-offset-2"
          >
            Configurar la convocatoria
          </Link>
        </Notice>
      )}

      <SectionCard
        id="mentorship-results-send"
        title={`Para enviar (${toSend.length})`}
      >
        {toSend.length === 0 ? (
          <p className="break-words text-muted-foreground">
            No hay correos para enviar. Aparecen acá cuando una postulación
            queda aceptada, en lista de espera o no aceptada.
          </p>
        ) : (
          <>
            {byKind.map((group) => {
              const preview = previews[group.kind];
              const headingId = `mentorship-results-${group.kind}`;
              return (
                <section
                  key={group.kind}
                  aria-labelledby={headingId}
                  className="min-w-0 rounded-md border p-3"
                >
                  <h3 id={headingId} className="font-semibold break-words">
                    «{MENTORSHIP_RESULT_EMAIL_LABELS[group.kind]}» ·{" "}
                    {people(group.rows.length)}
                  </h3>
                  {preview && (
                    <details className="mt-1 min-w-0">
                      <summary
                        className={`inline-flex min-h-11 cursor-pointer items-center md:min-h-0 ${linkClass}`}
                      >
                        Ver el correo
                      </summary>
                      <div className="mt-2 rounded-md bg-muted p-3 text-sm">
                        <p className="font-semibold break-words">
                          Asunto: {preview.subject}
                        </p>
                        <p className="mt-2 break-words whitespace-pre-line">
                          {preview.text}
                        </p>
                      </div>
                    </details>
                  )}
                  <ul className="mt-2 flex flex-col">
                    {group.rows.map((row) => (
                      <Person
                        key={row.applicationId}
                        callId={call.id}
                        row={row}
                      >
                        {row.plan.after
                          ? `Antes recibió «${MENTORSHIP_RESULT_EMAIL_LABELS[row.plan.after]}».`
                          : null}
                      </Person>
                    ))}
                  </ul>
                </section>
              );
            })}
            <MentorshipResultEmailsSend
              callId={call.id}
              recipients={toSend.map((row) => ({
                applicationId: row.applicationId,
                kind: row.plan.kind,
              }))}
              reviewed={{
                places: call.places,
                confirmBy: call.confirmBy,
                resultsOn: call.resultsOn,
              }}
              summary={summary}
              warnings={warnings}
              blockedReason={
                confirmByProblem
                  ? "Revisá la fecha límite para confirmar: no se puede enviar todavía."
                  : null
              }
            />
          </>
        )}
      </SectionCard>

      {sending.length > 0 && (
        <SectionCard
          id="mentorship-results-sending"
          title={`Enviándose ahora (${sending.length})`}
        >
          <p className="break-words text-muted-foreground">
            Hay un envío en curso, o uno que se cortó hace instantes. Actualizá
            la página en unos minutos: si no llegó a salir, vuelve a aparecer en
            «Para enviar».
          </p>
          <ul className="flex flex-col">
            {sending.map((row) => (
              <Person key={row.applicationId} callId={call.id} row={row}>
                «{MENTORSHIP_RESULT_EMAIL_LABELS[row.plan.kind]}»
              </Person>
            ))}
          </ul>
        </SectionCard>
      )}

      {unresolved.length > 0 && (
        <SectionCard
          id="mentorship-results-unresolved"
          title={`Sin confirmar (${unresolved.length})`}
        >
          <p className="break-words text-muted-foreground">
            Empezamos a enviarles un correo y no supimos si salió. Ya no se
            puede reintentar sin riesgo de que lo reciban dos veces, o de que
            diga otra cosa que el primero: fijate en Resend o preguntale a la
            persona, y marcá qué pasó. Hasta entonces no reciben ningún otro
            correo.
          </p>
          <ul className="flex flex-col">
            {unresolved.map((row) => (
              <Person key={row.applicationId} callId={call.id} row={row}>
                «{MENTORSHIP_RESULT_EMAIL_LABELS[row.plan.kind]}» · último
                intento: {formatMentorshipDateTime(row.plan.claimedAt)}
                {row.plan.confirmBy
                  ? ` · decía que se podía confirmar hasta el ${formatMentorshipIsoDate(row.plan.confirmBy)}`
                  : ""}
                <MentorshipResultEmailResolve
                  callId={call.id}
                  applicationId={row.applicationId}
                  kind={row.plan.kind}
                  claimedAt={row.plan.claimedAt}
                />
              </Person>
            ))}
          </ul>
        </SectionCard>
      )}

      {undecided.length > 0 && (
        <SectionCard
          id="mentorship-results-undecided"
          title={`Sin decisión (${undecided.length})`}
        >
          <p className="break-words text-muted-foreground">
            No reciben ningún correo hasta que su postulación quede aceptada, en
            lista de espera o no aceptada.
          </p>
          <ul className="flex flex-col">
            {undecided.map((row) => (
              <Person key={row.applicationId} callId={call.id} row={row}>
                <MentorshipStatusBadge status={row.status} />
              </Person>
            ))}
          </ul>
        </SectionCard>
      )}

      {changed.length > 0 && (
        <SectionCard
          id="mentorship-results-changed"
          title={`Cambiaron después de su resultado (${changed.length})`}
        >
          <p className="break-words text-muted-foreground">
            Ya recibieron un resultado y después cambió su estado. No se les
            envía otro correo desde acá: si corresponde, escribiles
            directamente.
          </p>
          <ul className="flex flex-col">
            {changed.map((row) => (
              <Person key={row.applicationId} callId={call.id} row={row}>
                Recibió «{MENTORSHIP_RESULT_EMAIL_LABELS[row.plan.told]}» el{" "}
                {formatMentorshipDateTime(row.plan.toldAt)}. Ahora está en:{" "}
                <MentorshipStatusBadge status={row.status} />
              </Person>
            ))}
          </ul>
        </SectionCard>
      )}

      <SectionCard
        id="mentorship-results-sent"
        title={`Enviados (${sent.length})`}
      >
        {sent.length === 0 ? (
          <p className="break-words text-muted-foreground">
            Todavía no se envió ningún correo de resultado.
          </p>
        ) : (
          <ul className="flex flex-col">
            {sent.map(({ row, email }) => (
              <Person
                key={`${row.applicationId}-${email.kind}`}
                callId={call.id}
                row={row}
              >
                «{MENTORSHIP_RESULT_EMAIL_LABELS[email.kind]}» ·{" "}
                {formatMentorshipDateTime(email.sentAt)}
                {email.sentByName ? ` · lo envió ${email.sentByName}` : ""}
              </Person>
            ))}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}
