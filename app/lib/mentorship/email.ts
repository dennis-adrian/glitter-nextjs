import "server-only";

import { render } from "react-email";

import MentorshipApplicationReceivedEmailTemplate from "@/app/emails/mentorship-application-received";
import MentorshipApplicationRepeatedEmailTemplate from "@/app/emails/mentorship-application-repeated";
import MentorshipResultNotSelectedEmailTemplate from "@/app/emails/mentorship-result-not-selected";
import MentorshipResultSelectedEmailTemplate from "@/app/emails/mentorship-result-selected";
import MentorshipResultWaitlistEmailTemplate from "@/app/emails/mentorship-result-waitlist";
import {
  MENTORSHIP_EMAIL,
  MENTORSHIP_MERCH_BUDGET_OPTIONS,
  MENTORSHIP_REFERRAL_OPTIONS,
  MENTORSHIP_WEEKLY_HOURS_OPTIONS,
  type MentorshipCall,
  mentorshipOptionLabel,
} from "@/app/lib/mentorship/definitions";
import {
  formatMentorshipDate,
  formatMentorshipIsoDate,
  mentorshipCallView,
  mentorshipToday,
} from "@/app/lib/mentorship/format";
import { MENTORSHIP_RESULT_SUBJECTS } from "@/app/lib/mentorship/result-email-content";
import type { MentorshipResultEmailKind } from "@/app/lib/mentorship/review";
import type { MentorshipApplicationValues } from "@/app/lib/mentorship/schema";
import { sendEmail } from "@/app/vendors/resend";
import { assertSent, sendFailureType } from "@/app/vendors/resend-result";

/** Replies reach the team's inbox, which these emails invite. */
const MENTORSHIP_FROM = `Productora Glitter <${MENTORSHIP_EMAIL}>`;

export const MENTORSHIP_RECEIVED_SUBJECT =
  "Recibimos tu postulación al Programa de Apadrinamiento";
export const MENTORSHIP_REPEATED_SUBJECT =
  "Ya teníamos tu postulación al Programa de Apadrinamiento";

/** "Camila Andrea Rojas" → "Camila". */
function firstNameOf(fullName: string) {
  return fullName.trim().split(/\s+/)[0] ?? fullName.trim();
}

/** "https://instagram.com/cami" → "instagram.com/cami". */
function withoutScheme(url: string) {
  return url.replace(/^https?:\/\//i, "");
}

/**
 * The copy of the answers, in the form's order. Optional answers left empty
 * are left out.
 */
export function mentorshipAnswerRows(
  values: MentorshipApplicationValues,
): { label: string; value: string }[] {
  const rows: { label: string; value: string | null }[] = [
    { label: "Nombre completo", value: values.fullName },
    { label: "Nombre artístico", value: values.artistName },
    { label: "Celular", value: values.phone },
    {
      label: "Fecha de nacimiento",
      value: formatMentorshipIsoDate(values.birthdate),
    },
    {
      label: "Departamento y ciudad",
      value: `${values.department}, ${values.city}`,
    },
    { label: "Portafolio", value: withoutScheme(values.portfolioUrl) },
    {
      label: "Otras redes",
      value: values.socialLinks.map(withoutScheme).join(", ") || null,
    },
    { label: "Qué dibujás", value: values.artDescription },
    { label: "Qué te gustaría vender", value: values.productIdeas },
    { label: "Por qué querés participar", value: values.motivation },
    { label: "Ya vendiste tu trabajo", value: values.salesExperience },
    {
      label: "Horas por semana",
      value: mentorshipOptionLabel(
        MENTORSHIP_WEEKLY_HOURS_OPTIONS,
        values.weeklyHours,
      ),
    },
    {
      label: "Monto para tu primer merch",
      value: mentorshipOptionLabel(
        MENTORSHIP_MERCH_BUDGET_OPTIONS,
        values.merchBudget,
      ),
    },
    {
      label: "Cómo te enteraste",
      value: mentorshipOptionLabel(
        MENTORSHIP_REFERRAL_OPTIONS,
        values.referralSource,
      ),
    },
  ];
  return rows.filter((row): row is { label: string; value: string } =>
    Boolean(row.value),
  );
}

/**
 * The receipt for a new application: when the round closes, when the result
 * arrives, and a copy of the answers. Called once, for a newly stored
 * application only. A failure is logged without the address and never
 * surfaces to the applicant, whose application is already saved.
 */
export async function sendMentorshipApplicationReceivedEmail(input: {
  applicationId: number;
  call: MentorshipCall;
  values: MentorshipApplicationValues;
  termsVersion: string;
}) {
  const view = mentorshipCallView(input.call);
  try {
    const result = await sendEmail(
      {
        from: MENTORSHIP_FROM,
        to: [input.values.email],
        subject: MENTORSHIP_RECEIVED_SUBJECT,
        react: MentorshipApplicationReceivedEmailTemplate({
          firstName: firstNameOf(input.values.fullName),
          closesOn: view.closesOnLong,
          resultsOn: view.resultsOn,
          answers: mentorshipAnswerRows(input.values),
          termsVersion: input.termsVersion,
        }) as React.ReactElement,
      },
      {
        idempotencyKey: `mentorship-application-received:${input.applicationId}`,
      },
    );
    assertSent(result);
  } catch (error) {
    console.error("Mentorship application email failed", {
      applicationId: input.applicationId,
      errorType: sendFailureType(error),
    });
  }
}

/**
 * Sent to an address that applies again in the same round: the first
 * application is the one that counts, and a reply corrects it. Greets the
 * name of that first application, never the one just typed.
 *
 * The idempotency key holds the day, so an address gets this at most once a
 * day however many times the form is sent with it.
 */
export async function sendMentorshipApplicationRepeatedEmail(input: {
  applicationId: number;
  email: string;
  fullName: string;
  appliedAt: Date;
  call: MentorshipCall;
  now?: Date;
}) {
  const view = mentorshipCallView(input.call, input.now);
  try {
    const result = await sendEmail(
      {
        from: MENTORSHIP_FROM,
        to: [input.email],
        subject: MENTORSHIP_REPEATED_SUBJECT,
        react: MentorshipApplicationRepeatedEmailTemplate({
          firstName: firstNameOf(input.fullName),
          appliedOn: formatMentorshipDate(input.appliedAt),
          closesOn: view.closesOnLong,
        }) as React.ReactElement,
      },
      {
        idempotencyKey: `mentorship-application-repeated:${input.applicationId}:${mentorshipToday(input.now)}`,
      },
    );
    assertSent(result);
  } catch (error) {
    console.error("Mentorship repeated-application email failed", {
      applicationId: input.applicationId,
      errorType: sendFailureType(error),
    });
  }
}

/** Thrown before anything is sent: the round cannot word this email yet. */
export class MentorshipResultEmailNotReadyError extends Error {
  constructor() {
    super("The round has no confirmation deadline");
    this.name = "MentorshipResultEmailNotReadyError";
  }
}

/**
 * The result email of a kind, as a React element. The "selected" one states
 * the round's deadline to confirm, so it cannot be built without it.
 */
function mentorshipResultEmailElement(input: {
  kind: MentorshipResultEmailKind;
  firstName: string;
  places: number;
  confirmBy: string | null;
}): React.ReactElement {
  if (input.kind === "accepted") {
    if (!input.confirmBy) throw new MentorshipResultEmailNotReadyError();
    return MentorshipResultSelectedEmailTemplate({
      firstName: input.firstName,
      confirmBy: formatMentorshipIsoDate(input.confirmBy),
    }) as React.ReactElement;
  }
  if (input.kind === "waitlist") {
    return MentorshipResultWaitlistEmailTemplate({
      firstName: input.firstName,
      places: input.places,
    }) as React.ReactElement;
  }
  return MentorshipResultNotSelectedEmailTemplate({
    firstName: input.firstName,
    places: input.places,
  }) as React.ReactElement;
}

/** What the admin reads before sending: the subject and the email's text. */
export type MentorshipResultEmailPreview = { subject: string; text: string };

/**
 * A result email as the round would send it today, in plain text, greeting
 * "[Nombre]". Null for the "selected" email while the round has no deadline
 * to confirm. Sends nothing.
 */
export async function previewMentorshipResultEmail(input: {
  kind: MentorshipResultEmailKind;
  places: number;
  confirmBy: string | null;
}): Promise<MentorshipResultEmailPreview | null> {
  if (input.kind === "accepted" && !input.confirmBy) return null;
  const text = await render(
    mentorshipResultEmailElement({ ...input, firstName: "[Nombre]" }),
    { plainText: true },
  );
  return { subject: MENTORSHIP_RESULT_SUBJECTS[input.kind], text: text.trim() };
}

/**
 * One result email: selected, waiting list or not selected. Unlike the two
 * receipts above, a failure THROWS: the caller records what went out, and
 * may only record what Resend accepted.
 *
 * The idempotency key is the application, the kind and the moment this
 * email was first attempted. A retry of an unfinished send carries the same
 * moment, so inside Resend's 24 hours it can never deliver twice. A send
 * that starts over (the earlier one was refused, or an admin said it never
 * arrived) carries a new one: under the old key Resend would answer with the
 * earlier request instead of sending.
 */
export async function sendMentorshipResultEmail(input: {
  applicationId: number;
  kind: MentorshipResultEmailKind;
  fullName: string;
  email: string;
  /** How many places the round had. */
  places: number;
  /** yyyy-MM-dd; required for the "selected" email, which states it. */
  confirmBy: string | null;
  /** When this email was first attempted: the same across its retries. */
  firstAttemptAt: Date;
}) {
  const result = await sendEmail(
    {
      from: MENTORSHIP_FROM,
      to: [input.email],
      subject: MENTORSHIP_RESULT_SUBJECTS[input.kind],
      // The selected email asks for a reply: it goes to the team's inbox
      // whatever a mail client makes of the sender.
      replyTo: MENTORSHIP_EMAIL,
      react: mentorshipResultEmailElement({
        kind: input.kind,
        firstName: firstNameOf(input.fullName),
        places: input.places,
        confirmBy: input.confirmBy,
      }),
    },
    {
      idempotencyKey: `mentorship-result:${input.applicationId}:${input.kind}:${input.firstAttemptAt.getTime()}`,
    },
  );
  assertSent(result);
}
