import { DateTime } from "luxon";
import { z } from "zod";

import { STORE_TIMEZONE } from "@/app/lib/formatters";
import {
  MENTORSHIP_APPLICATION_STATUSES,
  MENTORSHIP_STATUS_LABELS,
  type MentorshipApplicationStatus,
} from "@/app/lib/mentorship/admin-definitions";
import { POSTGRES_INT_MAX } from "@/app/lib/mentorship/admin-list-filters";
import {
  formatMentorshipDate,
  formatMentorshipSeats,
  mentorshipToday,
} from "@/app/lib/mentorship/format";

/**
 * Phase 3 of the Programa de Apadrinamiento (docs/PRD-mentorship-program.md
 * §7): the rules of the review. What a status change needs before it is
 * saved, which result email each application is owed, and what a round's
 * setup form accepts. Pure and client-safe: the writes are in
 * admin-actions.ts, which decides nothing these functions do not.
 */

/* ------------------------------------------------------------------ */
/* Results                                                             */
/* ------------------------------------------------------------------ */

/** Mirrors the `mentorship_result_email_kind` enum, in the order shown. */
export const MENTORSHIP_RESULT_EMAIL_KINDS = [
  "accepted",
  "waitlist",
  "rejected",
] as const;
export type MentorshipResultEmailKind =
  (typeof MENTORSHIP_RESULT_EMAIL_KINDS)[number];

/** How the admin names each result email. */
export const MENTORSHIP_RESULT_EMAIL_LABELS: Record<
  MentorshipResultEmailKind,
  string
> = {
  accepted: "Quedaste en el programa",
  waitlist: "Lista de espera",
  rejected: "Esta vez no quedaste",
};

/**
 * The result email a status earns: one per decision. `pending` and
 * `shortlisted` are not decisions, so they earn none.
 */
export function resultEmailKindFor(
  status: MentorshipApplicationStatus,
): MentorshipResultEmailKind | null {
  return status === "accepted" || status === "waitlist" || status === "rejected"
    ? status
    : null;
}

/**
 * How long a send may stay claimed without being stamped as sent before a
 * retry may take it over: longer than any send lasts, so two admins sending
 * at once never both send, and short enough that a server that died mid-send
 * does not leave anyone without their result.
 */
export const MENTORSHIP_RESULT_CLAIM_STALE_MS = 10 * 60 * 1000;

/**
 * How long an unfinished send may be retried on its own. Resend remembers an
 * idempotency key for 24 hours: inside that, sending again under the same key
 * cannot deliver twice. Past it nobody can tell whether the first attempt
 * landed, so a person has to say (kept an hour short of Resend's limit).
 */
export const MENTORSHIP_RESULT_RETRY_WINDOW_MS = 23 * 60 * 60 * 1000;

/**
 * Whether an email first attempted then can no longer be sent again under
 * its idempotency key. The planner asks before a retry is claimed, and the
 * send asks again right before the handoff: a claim that waited on a lock
 * may have outlived the window in between.
 */
export function isMentorshipResultRetryExpired(
  firstAttemptAt: Date,
  now: Date = new Date(),
): boolean {
  return (
    now.getTime() - firstAttemptAt.getTime() >=
    MENTORSHIP_RESULT_RETRY_WINDOW_MS
  );
}

/**
 * Whether a claim that was never stamped as sent is still within the time a
 * send may take: its email may be leaving right now.
 */
export function isMentorshipResultClaimInFlight(
  claim: { claimedAt: Date; sentAt: Date | null },
  now: Date = new Date(),
): boolean {
  return (
    claim.sentAt === null &&
    now.getTime() - claim.claimedAt.getTime() < MENTORSHIP_RESULT_CLAIM_STALE_MS
  );
}

/** A row of `mentorship_result_emails`. */
export type MentorshipResultEmailRecord = {
  kind: MentorshipResultEmailKind;
  /** When the current attempt was claimed. */
  claimedAt: Date;
  /** When the first attempt was made; the current one's when left out. */
  firstAttemptAt?: Date;
  /** Null while the send is in flight. */
  sentAt: Date | null;
  /** What the email said of the round when it was first attempted. */
  places?: number | null;
  confirmBy?: string | null;
};

/** What the result emails say of the round. */
export type MentorshipResultEmailRound = {
  places: number;
  /** yyyy-MM-dd */
  confirmBy: string | null;
};

/**
 * Whether an email first attempted with these words would say something
 * else today. The selected email states the deadline; the other two, the
 * places. A stored row that kept no words (one written before they were
 * kept) cannot be shown to say the same, so it counts as saying something
 * else; only a record built without the fields at all is left uncompared.
 */
function saysSomethingElse(
  record: MentorshipResultEmailRecord,
  round: MentorshipResultEmailRound,
) {
  if (record.kind === "accepted") {
    return (
      record.confirmBy !== undefined && record.confirmBy !== round.confirmBy
    );
  }
  return record.places !== undefined && record.places !== round.places;
}

/** Whether a day (yyyy-MM-dd) is behind today, on La Paz's calendar. */
function isPastDay(day: string, now: Date) {
  return day < mentorshipToday(now);
}

/**
 * What "Enviar resultados" does with one application:
 * - `send`: it is owed the email of its status. `after` is the earlier
 *   result it was already sent, when it has one (waiting list, then a place).
 * - `sent`: the last result it was sent is the email of its status.
 * - `sending`: an email is being sent to it right now, by another request.
 * - `unresolved`: a send was started and never confirmed, and it can no
 *   longer be retried safely. Never emailed until an admin says whether that
 *   email went out.
 * - `undecided`: still pending or shortlisted. Never emailed.
 * - `changed`: the last result it was sent is not the one of its status
 *   (also when an older email was). Never emailed by the bulk send: only a
 *   person can word that message.
 */
export type MentorshipResultEmailPlan =
  | {
      group: "send";
      kind: MentorshipResultEmailKind;
      after: MentorshipResultEmailKind | null;
    }
  | { group: "sent"; kind: MentorshipResultEmailKind; sentAt: Date }
  | { group: "sending"; kind: MentorshipResultEmailKind }
  | {
      group: "unresolved";
      kind: MentorshipResultEmailKind;
      /** Identifies the attempt the admin is asked about. */
      claimedAt: Date;
      /** The deadline that attempt stated, for the selected email. */
      confirmBy: string | null;
    }
  | { group: "undecided" }
  | { group: "changed"; told: MentorshipResultEmailKind; toldAt: Date };

/**
 * The one follow-up the bulk send makes on its own: someone on the waiting
 * list who is then given a place gets the "selected" email, as the waiting
 * list email promised. Every other change after a result went out is left to
 * a person.
 */
function isFollowUp(
  told: MentorshipResultEmailKind,
  owed: MentorshipResultEmailKind,
) {
  return told === "waitlist" && owed === "accepted";
}

export function planMentorshipResultEmail(
  status: MentorshipApplicationStatus,
  records: readonly MentorshipResultEmailRecord[],
  now: Date = new Date(),
  /** The round as it stands; left out, no attempt is compared against it. */
  round?: MentorshipResultEmailRound,
): MentorshipResultEmailPlan {
  const owed = resultEmailKindFor(status);
  const sent = records
    .filter(
      (record): record is MentorshipResultEmailRecord & { sentAt: Date } =>
        record.sentAt !== null,
    )
    .sort((a, b) => b.sentAt.getTime() - a.sentAt.getTime());
  const latest = sent[0];

  // Sends that were started and not confirmed come first: while one is in
  // flight nothing else may leave, whatever the status has become since.
  const claims = records.filter((record) => record.sentAt === null);
  const inFlight = claims.find((record) =>
    isMentorshipResultClaimInFlight(record, now),
  );
  if (inFlight) return { group: "sending", kind: inFlight.kind };
  // One that outlived its request may have landed. It is retried only as the
  // same email, saying the same, and only while Resend still remembers its
  // key: that runs from the FIRST attempt, however many retries followed.
  const unconfirmed = claims.find(
    (record) =>
      record.kind !== owed ||
      isMentorshipResultRetryExpired(
        record.firstAttemptAt ?? record.claimedAt,
        now,
      ) ||
      (round !== undefined && saysSomethingElse(record, round)) ||
      // A selected email whose deadline is gone is never sent again: it
      // could only be settled by hand.
      (record.kind === "accepted" &&
        Boolean(round?.confirmBy) &&
        isPastDay(round!.confirmBy!, now)),
  );
  if (unconfirmed) {
    return {
      group: "unresolved",
      kind: unconfirmed.kind,
      claimedAt: unconfirmed.claimedAt,
      confirmBy:
        unconfirmed.kind === "accepted"
          ? (unconfirmed.confirmBy ?? null)
          : null,
    };
  }

  if (owed === null) {
    return latest
      ? { group: "changed", told: latest.kind, toldAt: latest.sentAt }
      : { group: "undecided" };
  }

  // The last result the person was sent is where they think they stand: an
  // older email of this status, followed by another one, does not tell them
  // they are back. It still keeps this one from being sent a second time.
  if (latest?.kind === owed) {
    return { group: "sent", kind: owed, sentAt: latest.sentAt };
  }
  if (latest && sent.some((record) => record.kind === owed)) {
    return { group: "changed", told: latest.kind, toldAt: latest.sentAt };
  }

  const other = sent.find((record) => !isFollowUp(record.kind, owed));
  if (other) {
    return { group: "changed", told: other.kind, toldAt: other.sentAt };
  }

  return { group: "send", kind: owed, after: latest?.kind ?? null };
}

/* ------------------------------------------------------------------ */
/* Status changes                                                      */
/* ------------------------------------------------------------------ */

/** The buttons of "Revisión", named as what each one does. */
export const MENTORSHIP_STATUS_ACTION_LABELS: Record<
  MentorshipApplicationStatus,
  string
> = {
  pending: "Volver a pendiente",
  shortlisted: "Preseleccionar",
  accepted: "Aceptar",
  waitlist: "Pasar a lista de espera",
  rejected: "No aceptar",
};

export const MENTORSHIP_REVIEW_COPY = {
  sameStatus: "La postulación ya está en ese estado.",
  staleStatus:
    "Otra persona cambió el estado de esta postulación. Actualizá la página para ver cómo quedó.",
  noEmailOnChange:
    "Cambiar el estado no envía ningún correo. Los resultados se envían aparte, desde «Correos de resultado».",
  noteRequired: "Escribí la nota.",
  noteTooLong: "La nota es demasiado larga.",
  noteSaved: "Nota guardada.",
  callNotFound: "No encontramos esa convocatoria. Actualizá la página.",
  genericError: "No pudimos guardar el cambio. Volvé a intentar.",
  confirmByMissing:
    "Falta la fecha límite para confirmar. El correo a las personas seleccionadas la menciona: definila en la configuración de la convocatoria.",
  confirmByPast:
    "La fecha límite para confirmar ya pasó. El correo a las personas seleccionadas la menciona: actualizala en la configuración de la convocatoria.",
  callChanged:
    "La convocatoria cambió después de que abriste esta página, y los correos ya no dicen lo mismo que revisaste. Actualizá la página y revisalos de nuevo.",
  sendInterrupted:
    "El envío se interrumpió. Actualizá la página para ver qué salió antes de volver a enviar.",
  confirmChange: "Confirmá el cambio para guardarlo.",
  statusWhileSending:
    "A esta persona se le está enviando un correo de resultado en este momento. Esperá unos minutos y actualizá la página antes de cambiar su estado.",
  setupWhileSending:
    "Se están enviando correos de resultado de esta convocatoria en este momento, con los cupos y la fecha límite actuales. Esperá unos minutos antes de cambiarlos.",
} as const;

/**
 * Whether what the admin accepted is what there is to accept now. No
 * warnings need no confirmation; any warnings need exactly those confirmed.
 */
export function warningsConfirmed(
  warnings: readonly string[],
  confirmed: readonly string[] | null | undefined,
): boolean {
  if (warnings.length === 0) return true;
  if (!confirmed || confirmed.length !== warnings.length) return false;
  return warnings.every((warning) => confirmed.includes(warning));
}

export type MentorshipStatusChangeDecision =
  | { outcome: "apply" }
  | { outcome: "refuse"; message: string }
  /** Saved only once the admin has read these and said yes. */
  | { outcome: "confirm"; warnings: string[] };

/** "1 postulación aceptada", "3 postulaciones aceptadas". */
function acceptedCount(count: number) {
  return count === 1
    ? "1 postulación aceptada"
    : `${count} postulaciones aceptadas`;
}

/**
 * Whether a status change is saved. Every status may follow every other:
 * reviewers go back and forth many times before the results go out. What
 * stops for a confirmation:
 * - accepting more applications than the round has places, and
 * - moving an application that was already sent its result, since nothing
 *   tells the person about the change.
 *
 * Refused outright while a result email is leaving for this person: the
 * send already claimed it for the status it read, and would deliver it
 * after the change was saved.
 *
 * `acceptedOthers` counts the round's accepted applications without this
 * one; `told` are the result emails this one was sent, and `unconfirmed`
 * those whose send was started and never confirmed.
 */
export function decideMentorshipStatusChange(input: {
  from: MentorshipApplicationStatus;
  to: MentorshipApplicationStatus;
  /** The status the admin's screen showed when they pressed the button. */
  expectedFrom: MentorshipApplicationStatus;
  acceptedOthers: number;
  places: number;
  told: readonly MentorshipResultEmailKind[];
  /**
   * The result email sent last, which is where the person thinks they
   * stand. Left out, it is the last of `told`.
   */
  latestTold?: MentorshipResultEmailKind | null;
  unconfirmed?: readonly MentorshipResultEmailKind[];
  /** Whether a result email is being sent to this person right now. */
  sending?: boolean;
  /**
   * The warnings the admin read and accepted, exactly; null on a first
   * attempt. Accepting one set does not accept another: if they changed in
   * between, the new ones are shown.
   */
  confirmedWarnings: readonly string[] | null;
}): MentorshipStatusChangeDecision {
  if (input.from !== input.expectedFrom) {
    return { outcome: "refuse", message: MENTORSHIP_REVIEW_COPY.staleStatus };
  }
  if (input.from === input.to) {
    return { outcome: "refuse", message: MENTORSHIP_REVIEW_COPY.sameStatus };
  }
  if (input.sending) {
    return {
      outcome: "refuse",
      message: MENTORSHIP_REVIEW_COPY.statusWhileSending,
    };
  }

  const warnings: string[] = [];

  if (input.to === "accepted" && input.acceptedOthers >= input.places) {
    warnings.push(
      `La convocatoria tiene ${formatMentorshipSeats(input.places)} y ya hay ${acceptedCount(input.acceptedOthers)}. Con esta serían ${input.acceptedOthers + 1}.`,
    );
  }

  const owed = resultEmailKindFor(input.to);
  const quoted = (kinds: readonly MentorshipResultEmailKind[]) =>
    kinds
      .map((kind) => `«${MENTORSHIP_RESULT_EMAIL_LABELS[kind]}»`)
      .join(" y ");
  const unconfirmed = input.unconfirmed ?? [];
  const toldOther = input.told.filter((kind) => kind !== owed);
  // When the last email they got is the one of the status it moves to, the
  // person knows where they stand: nothing is promised and nothing is
  // missing. An older one does not count: selected off the waiting list and
  // moved back to it, the last thing they read offered them a place.
  const latestTold =
    input.latestTold === undefined
      ? (input.told.at(-1) ?? null)
      : input.latestTold;
  const alreadyTold = owed !== null && latestTold === owed;
  if (toldOther.length > 0 && !alreadyTold) {
    // The follow-up is promised only when nothing stands in its way.
    const followsUp =
      owed !== null &&
      unconfirmed.length === 0 &&
      toldOther.every((kind) => isFollowUp(kind, owed));
    warnings.push(
      followsUp
        ? `Esta persona ya recibió el correo ${quoted(toldOther)}. El cambio no le avisa nada: el correo «${MENTORSHIP_RESULT_EMAIL_LABELS[owed]}» sale cuando lo envíes desde «Correos de resultado», y para enviarlo la convocatoria necesita una fecha límite para confirmar que no haya pasado.`
        : `Esta persona ya recibió el correo ${quoted(toldOther)}. El cambio a «${MENTORSHIP_STATUS_LABELS[input.to]}» no le avisa nada y no se le envía otro correo de resultado: si corresponde, escribile vos.`,
    );
  }
  // A send nobody confirmed is not a sent email, and it is said as such.
  if (unconfirmed.length > 0) {
    warnings.push(
      `El envío del correo ${quoted(unconfirmed)} a esta persona quedó sin confirmar: puede haberle llegado. Hasta que se resuelva en «Correos de resultado», no se le envía ningún otro.`,
    );
  }

  if (!warningsConfirmed(warnings, input.confirmedWarnings)) {
    return { outcome: "confirm", warnings };
  }
  return { outcome: "apply" };
}

/* ------------------------------------------------------------------ */
/* Action inputs                                                       */
/* ------------------------------------------------------------------ */

const id = z.coerce.number().int().positive().max(POSTGRES_INT_MAX);
const status = z.enum(MENTORSHIP_APPLICATION_STATUSES, {
  error: "Elegí un estado.",
});

const confirmedWarnings = z
  .array(z.string().max(1000))
  .max(20)
  .nullish()
  .transform((value) => value ?? null);

export const mentorshipStatusInputSchema = z.object({
  callId: id,
  applicationId: id,
  status,
  /** The status the screen showed: a stale screen never overwrites a change. */
  expectedStatus: status,
  /**
   * The warnings a first attempt returned, sent back once the admin accepted
   * them. The change is saved only if they are still the ones that apply.
   */
  confirmedWarnings: confirmedWarnings,
});
export type MentorshipStatusInput = z.input<typeof mentorshipStatusInputSchema>;

export const MENTORSHIP_NOTE_MAX_LENGTH = 2000;

export const mentorshipNoteInputSchema = z.object({
  callId: id,
  applicationId: id,
  body: z
    .string()
    .trim()
    .min(1, MENTORSHIP_REVIEW_COPY.noteRequired)
    .max(MENTORSHIP_NOTE_MAX_LENGTH, MENTORSHIP_REVIEW_COPY.noteTooLong),
});
export type MentorshipNoteInput = z.input<typeof mentorshipNoteInputSchema>;

/** How many result emails one request sends; the screen sends in turns. */
export const MENTORSHIP_RESULT_SEND_BATCH = 10;

export const mentorshipResultSendInputSchema = z.object({
  callId: id,
  /**
   * Exactly who the admin reviewed, each with the email they saw next to the
   * name. Anyone whose state changed since is skipped, not re-decided.
   */
  recipients: z
    .array(
      z.object({
        applicationId: id,
        kind: z.enum(MENTORSHIP_RESULT_EMAIL_KINDS),
      }),
    )
    .min(1, "No hay correos para enviar.")
    .max(MENTORSHIP_RESULT_SEND_BATCH),
  /**
   * What the emails' text depends on, as the admin's page showed it, and the
   * results day the page judged "too early" by. If the round was edited
   * since, nothing is sent until they review it again.
   */
  reviewed: z.object({
    places: z.number().int().positive(),
    confirmBy: z.string().nullable(),
    resultsOn: z.string(),
  }),
});

/** The round as the admin's page showed it when they pressed "Enviar". */
export type MentorshipResultSendReviewed = MentorshipResultEmailRound & {
  /** yyyy-MM-dd */
  resultsOn: string;
};

/** Whether the deadline to confirm is behind today, on La Paz's calendar. */
export function isMentorshipConfirmByPast(
  confirmBy: string,
  now: Date = new Date(),
): boolean {
  return isPastDay(confirmBy, now);
}
export type MentorshipResultSendInput = z.input<
  typeof mentorshipResultSendInputSchema
>;

/* ------------------------------------------------------------------ */
/* Round setup                                                         */
/* ------------------------------------------------------------------ */

export const MENTORSHIP_CALL_TITLE_MAX_LENGTH = 120;
export const MENTORSHIP_CALL_MAX_PLACES = 100;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const isIsoDate = (value: string) =>
  ISO_DATE.test(value) && DateTime.fromISO(value).isValid;

const day = (message: string) =>
  z.string({ error: message }).trim().refine(isIsoDate, { error: message });

/**
 * A round as the setup form sends it. Dates are La Paz calendar days: the
 * round opens with the first instant of `opensOn` and closes with the last
 * one of `closesOn`, as the first round was stored.
 */
export const mentorshipCallInputSchema = z
  .object({
    /** Absent to create a round. */
    callId: id.optional(),
    title: z
      .string()
      .trim()
      .min(1, "Escribí el título de la convocatoria.")
      .max(MENTORSHIP_CALL_TITLE_MAX_LENGTH, "El título es demasiado largo."),
    places: z.coerce
      .number({ error: "Indicá cuántos cupos tiene." })
      .int("Indicá un número entero.")
      .min(1, "Tiene que haber al menos 1 cupo.")
      .max(MENTORSHIP_CALL_MAX_PLACES, "Son demasiados cupos."),
    opensOn: day("Indicá el día en que abren las postulaciones."),
    closesOn: day("Indicá el último día para postular."),
    resultsOn: day("Indicá el día en que se avisan los resultados."),
    /** Empty until the team decides it. */
    confirmBy: z
      .string()
      .trim()
      .refine((value) => value === "" || isIsoDate(value), {
        error: "La fecha no es válida.",
      })
      .transform((value) => (value ? value : null)),
    /** Empty while the festival does not exist yet. */
    targetFestivalId: z
      .union([z.literal(""), z.null(), id])
      .transform((value) => (value === "" ? null : value)),
    /**
     * The warnings a first attempt returned, sent back once the admin accepted
     * them. The change is saved only if they are still the ones that apply.
     */
    confirmedWarnings: confirmedWarnings,
  })
  .superRefine((values, issues) => {
    if (values.closesOn < values.opensOn) {
      issues.addIssue({
        code: "custom",
        path: ["closesOn"],
        message: "El cierre no puede ser anterior a la apertura.",
      });
    }
    if (values.resultsOn <= values.closesOn) {
      issues.addIssue({
        code: "custom",
        path: ["resultsOn"],
        message: "Los resultados se avisan después del cierre.",
      });
    }
    if (values.confirmBy && values.confirmBy < values.resultsOn) {
      issues.addIssue({
        code: "custom",
        path: ["confirmBy"],
        message:
          "La fecha límite para confirmar no puede ser anterior a los resultados.",
      });
    }
  });
export type MentorshipCallInput = z.input<typeof mentorshipCallInputSchema>;
export type MentorshipCallValues = z.output<typeof mentorshipCallInputSchema>;

/** The first instant of a La Paz day: when a round opens. */
export function mentorshipOpeningInstant(isoDate: string): Date {
  return DateTime.fromISO(isoDate, { zone: STORE_TIMEZONE })
    .startOf("day")
    .toJSDate();
}

/** The last millisecond of a La Paz day: when a round closes. */
export function mentorshipClosingInstant(isoDate: string): Date {
  return DateTime.fromISO(isoDate, { zone: STORE_TIMEZONE })
    .endOf("day")
    .toJSDate();
}

/** The La Paz day an instant falls on, as yyyy-MM-dd: the form's value. */
export function mentorshipLaPazDay(date: Date): string {
  return DateTime.fromJSDate(date, { zone: STORE_TIMEZONE }).toISODate()!;
}

/**
 * The instants a saved form stands for. A date left as it was keeps the
 * instant the round already had, so saving a new title never moves an
 * opening or a close that was not stored on a day's edge.
 */
export function mentorshipCallInstants(
  values: Pick<MentorshipCallValues, "opensOn" | "closesOn">,
  current?: { applicationsOpenAt: Date; applicationsCloseAt: Date } | null,
) {
  return {
    applicationsOpenAt:
      current &&
      mentorshipLaPazDay(current.applicationsOpenAt) === values.opensOn
        ? current.applicationsOpenAt
        : mentorshipOpeningInstant(values.opensOn),
    applicationsCloseAt:
      current &&
      mentorshipLaPazDay(current.applicationsCloseAt) === values.closesOn
        ? current.applicationsCloseAt
        : mentorshipClosingInstant(values.closesOn),
  };
}

/** A round as stored, for comparing an edit against it. */
export type MentorshipCallSnapshot = {
  places: number;
  applicationsOpenAt: Date;
  applicationsCloseAt: Date;
  /** yyyy-MM-dd */
  resultsOn: string;
  /** yyyy-MM-dd; null while the round has none. */
  confirmBy: string | null;
};

/** "1 postulación", "12 postulaciones". */
function applicationCount(count: number) {
  return count === 1 ? "1 postulación" : `${count} postulaciones`;
}

/**
 * What an edit does to a round people already applied to, for the admin to
 * read before it is saved. Nothing here refuses the edit: a deadline can be
 * extended and a place added. Applications are never deleted or changed by
 * it, and nobody is emailed about it, which is what each line says.
 */
export function mentorshipCallEditWarnings(input: {
  current: MentorshipCallSnapshot;
  next: MentorshipCallSnapshot;
  /** Applications the round holds. */
  applications: number;
  /** Of those, how many arrived outside the new dates. */
  outsideNewDates: number;
  accepted: number;
  /** Result emails already sent for this round. */
  resultEmailsSent: number;
  /** Of those, the "selected" ones, which state the deadline to confirm. */
  selectedEmailsSent: number;
  /** Sends that were started and not confirmed: they may have arrived. */
  resultEmailsUnconfirmed?: number;
  selectedEmailsUnconfirmed?: number;
  /**
   * The deadline each selected email that was sent stated; null for one
   * that kept none. Left out, the round's current deadline stands in.
   */
  selectedEmailDeadlines?: readonly (string | null)[];
  /** The same, for the selected sends that were never confirmed. */
  selectedUnconfirmedEmailDeadlines?: readonly (string | null)[];
  now?: Date;
}): string[] {
  const { current, next } = input;
  const now = input.now ?? new Date();
  const warnings: string[] = [];
  const closeChanged =
    current.applicationsCloseAt.getTime() !==
    next.applicationsCloseAt.getTime();
  const openChanged =
    current.applicationsOpenAt.getTime() !== next.applicationsOpenAt.getTime();

  // Reopened: it had closed, and today falls inside the new dates.
  if (
    closeChanged &&
    current.applicationsCloseAt.getTime() < now.getTime() &&
    next.applicationsOpenAt.getTime() <= now.getTime() &&
    next.applicationsCloseAt.getTime() >= now.getTime()
  ) {
    warnings.push(
      `La convocatoria ya había cerrado. Con este cambio vuelve a recibir postulaciones hasta el ${formatMentorshipDate(next.applicationsCloseAt)}.`,
    );
  }

  // What a receipt said is whatever the round said when that person
  // applied, which an earlier edit may have changed since: no date and no
  // number is quoted as "what they were told".
  if (input.applications > 0) {
    const receipts = `Ya hay ${applicationCount(input.applications)}. El correo de confirmación de cada persona dice`;
    if (closeChanged) {
      warnings.push(
        `${receipts} la fecha de cierre que tenía la convocatoria cuando postuló. Nadie recibe un aviso del cambio.`,
      );
    }
    if (current.resultsOn !== next.resultsOn) {
      warnings.push(
        `${receipts} la fecha de resultados que tenía la convocatoria cuando postuló. Nadie recibe un aviso del cambio.`,
      );
    }
    // Only an edit of the dates leaves anything outside them.
    if (input.outsideNewDates > 0 && (openChanged || closeChanged)) {
      warnings.push(
        `${applicationCount(input.outsideNewDates)} ya ${input.outsideNewDates === 1 ? "recibida queda" : "recibidas quedan"} fuera de las nuevas fechas. Se ${input.outsideNewDates === 1 ? "conserva y se puede" : "conservan y se pueden"} revisar igual.`,
      );
    }
  }

  if (next.places < current.places && input.accepted > next.places) {
    warnings.push(
      `Hay ${acceptedCount(input.accepted)} y la convocatoria quedaría con ${formatMentorshipSeats(next.places)}.`,
    );
  }

  const selectedSent = input.selectedEmailsSent;
  const selectedUnconfirmed = input.selectedEmailsUnconfirmed ?? 0;
  // The waiting-list and not-selected emails state the places; the selected
  // one states the deadline instead.
  const placesSent = input.resultEmailsSent - selectedSent;
  const placesUnconfirmed =
    (input.resultEmailsUnconfirmed ?? 0) - selectedUnconfirmed;
  if (current.places !== next.places) {
    if (placesSent > 0) {
      warnings.push(
        "Ya salieron correos de resultado, y dicen los cupos que la convocatoria tenía cuando se enviaron. Nadie recibe un aviso del cambio.",
      );
    } else if (placesUnconfirmed > 0) {
      warnings.push(
        "Hay correos de resultado que pueden haber salido, con los cupos que la convocatoria tenía entonces. Nadie recibe un aviso del cambio.",
      );
    }
  }

  // Against the deadlines the emails stated, not the last one saved: one
  // cleared and set again still differs from what a person was told, and one
  // put back to what they were told does not.
  // Sent and unconfirmed are compared apart, so the line names the send
  // whose deadline really differs.
  const differing = (
    stated: readonly (string | null)[] | undefined,
    total: number,
  ) =>
    stated
      ? stated.filter(
          (deadline) => deadline === null || deadline !== next.confirmBy,
        ).length
      : total;
  if (current.confirmBy !== next.confirmBy) {
    const sentDiffering = differing(input.selectedEmailDeadlines, selectedSent);
    if (selectedSent > 0 && sentDiffering > 0) {
      warnings.push(
        `Ya salió el correo a ${sentDiffering === 1 ? "1 persona seleccionada" : `${sentDiffering} personas seleccionadas`}, con la fecha límite para confirmar que tenía la convocatoria cuando se envió. Nadie recibe un aviso del cambio.`,
      );
    } else if (
      selectedUnconfirmed > 0 &&
      differing(input.selectedUnconfirmedEmailDeadlines, selectedUnconfirmed) >
        0
    ) {
      warnings.push(
        "El correo a una persona seleccionada puede haber salido, con la fecha límite para confirmar que tenía la convocatoria entonces. Nadie recibe un aviso del cambio.",
      );
    }
  }

  return warnings;
}

/* ------------------------------------------------------------------ */
/* What the screens read and the actions answer                        */
/* ------------------------------------------------------------------ */

/** An internal note, as the application's page lists it. */
export type MentorshipNote = {
  id: number;
  body: string;
  /** Null for a note whose author was deleted. */
  authorName: string | null;
  createdAt: Date;
};

/** A result email that went out, as the application's page lists it. */
export type MentorshipSentResultEmail = {
  kind: MentorshipResultEmailKind;
  sentAt: Date;
  /** Null when the admin who sent it was deleted. */
  sentByName: string | null;
};

/** What "Revisión" and "Notas internas" show besides the application. */
export type MentorshipApplicationReview = {
  /** Who last changed the status; null while nobody has, or once deleted. */
  reviewerName: string | null;
  notes: MentorshipNote[];
  resultEmails: MentorshipSentResultEmail[];
};

/** One application on "Correos de resultado". */
export type MentorshipResultEmailRow = {
  applicationId: number;
  fullName: string;
  email: string;
  status: MentorshipApplicationStatus;
  plan: MentorshipResultEmailPlan;
  /** Every result email it was sent, whatever its status is now. */
  sent: MentorshipSentResultEmail[];
};

/** What the actions answer. */
export type MentorshipAdminResult =
  | { success: true; message: string; callId?: number }
  | {
      success: false;
      message: string;
      /** Present when the same request, confirmed, would be saved. */
      warnings?: string[];
    };

/** What became of one recipient of a send. */
export type MentorshipResultSendOutcome = {
  applicationId: number;
  /**
   * `skipped`: the application no longer is as the admin reviewed it, or
   * already has this email. Nothing was sent.
   * `failed`: Resend refused it; nothing went out, and it can be sent again.
   * `unconfirmed`: nobody knows whether it went out (a timeout).
   */
  outcome: "sent" | "skipped" | "failed" | "unconfirmed";
};

export type MentorshipResultSendResult =
  | { success: true; outcomes: MentorshipResultSendOutcome[] }
  | {
      success: false;
      message: string;
      /**
       * Present when the request stopped half-way: what became of the
       * recipients it got to. The others were not attempted.
       */
      outcomes?: MentorshipResultSendOutcome[];
    };

export const mentorshipResultResolveInputSchema = z.object({
  callId: id,
  applicationId: id,
  kind: z.enum(MENTORSHIP_RESULT_EMAIL_KINDS),
  /**
   * The attempt the admin was asked about, as the page showed it. An answer
   * about an older attempt settles nothing about a newer one.
   */
  claimedAt: z.iso.datetime(),
  /** What the admin found out: whether that email reached the person. */
  delivered: z.boolean(),
});
export type MentorshipResultResolveInput = z.input<
  typeof mentorshipResultResolveInputSchema
>;

/** How many result emails a send sent, could not send, and left alone. */
export type MentorshipSendTally = {
  sent: number;
  failed: number;
  skipped: number;
  unconfirmed: number;
};

/** "1 correo", "12 correos". */
export function formatMentorshipEmailCount(count: number) {
  return count === 1 ? "1 correo" : `${count} correos`;
}

/** What a finished send says, in one line. */
export function mentorshipSendSummary(tally: MentorshipSendTally): string {
  const parts = [
    tally.sent === 1
      ? "Se envió 1 correo"
      : `Se enviaron ${tally.sent} correos`,
  ];
  if (tally.failed > 0) {
    parts.push(
      tally.failed === 1
        ? "1 no salió: volvé a enviar para reintentarlo"
        : `${tally.failed} no salieron: volvé a enviar para reintentarlos`,
    );
  }
  if (tally.unconfirmed > 0) {
    parts.push(
      tally.unconfirmed === 1
        ? "1 quedó sin confirmar: no sabemos si salió. Actualizá la página en unos minutos para ver cómo quedó"
        : `${tally.unconfirmed} quedaron sin confirmar: no sabemos si salieron. Actualizá la página en unos minutos para ver cómo quedaron`,
    );
  }
  if (tally.skipped > 0) {
    parts.push(
      tally.skipped === 1
        ? "1 se salteó: ya no le correspondía ese correo"
        : `${tally.skipped} se saltearon: ya no les correspondía ese correo`,
    );
  }
  return `${parts.join(". ")}.`;
}
