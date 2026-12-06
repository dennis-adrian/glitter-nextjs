import { ArrowLeftIcon, ExternalLinkIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import BrandIcon from "@/app/components/brand-icon";
import MentorshipNotesCard from "@/app/components/mentorship/admin/mentorship-notes-card";
import MentorshipReviewCard from "@/app/components/mentorship/admin/mentorship-review-card";
import MentorshipStatusBadge from "@/app/components/mentorship/admin/mentorship-status-badge";
import { buttonVariants } from "@/app/components/ui/button";
import { SectionCard } from "@/app/components/volunteers/admin/tasks/application-sections";
import {
  ageAtApplication,
  formatMentorshipBirthdate,
  formatMentorshipDateTime,
  MENTORSHIP_ADMIN_COPY,
  MENTORSHIP_MERCH_BUDGET_ADMIN_LABELS,
  MENTORSHIP_REFERRAL_ADMIN_LABELS,
  MENTORSHIP_WEEKLY_HOURS_ADMIN_LABELS,
  mentorshipLinkText,
  type MentorshipApplicationDetail as Application,
} from "@/app/lib/mentorship/admin-definitions";
import {
  MENTORSHIP_PRIVACY_NOTICE_VERSION,
  MENTORSHIP_TERMS_VERSION,
} from "@/app/lib/mentorship/content";
import {
  MENTORSHIP_BASES_PATH,
  MENTORSHIP_COMMITMENTS,
} from "@/app/lib/mentorship/definitions";
import type { MentorshipApplicationReview } from "@/app/lib/mentorship/review";
import { isMentorshipLink } from "@/app/lib/mentorship/schema";
import { whatsappHref } from "@/app/lib/volunteers/admin-definitions";
import { formatYears } from "@/app/lib/volunteers/format";

const linkClass =
  "font-semibold text-primary underline-offset-2 hover:underline focus-visible:underline";

/** A stored link, opening in a new tab; as plain text when it is not one. */
function ExternalLink({ url, label }: { url: string; label?: string }) {
  const text = label ?? mentorshipLinkText(url);
  if (!isMentorshipLink(url)) {
    return <span className="wrap-anywhere">{url}</span>;
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex min-h-11 max-w-full items-center gap-1.5 md:min-h-0 ${linkClass}`}
    >
      <span className="min-w-0 wrap-anywhere">{text}</span>
      <ExternalLinkIcon aria-hidden="true" className="size-4 shrink-0" />
      <span className="sr-only">(se abre en una pestaña nueva)</span>
    </a>
  );
}

/** "Celular", "Correo"… as a grid of label and value. */
function Fields({ rows }: { rows: [label: string, value: ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(13.75rem,100%),1fr))] gap-x-6 gap-y-2.5">
      {rows.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="font-semibold break-words wrap-anywhere">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A long answer under its question, line breaks kept. */
function Answer({
  question,
  children,
}: {
  question: string;
  children: string | null;
}) {
  return (
    <div className="min-w-0">
      <h3 className="text-muted-foreground">{question}</h3>
      {children ? (
        <p className="text-base leading-6 break-words whitespace-pre-line wrap-anywhere">
          {children}
        </p>
      ) : (
        <p className="text-muted-foreground italic">
          {MENTORSHIP_ADMIN_COPY.salesExperienceEmpty}
        </p>
      )}
    </div>
  );
}

/** "2026-12-v1", saying so when it is no longer the one in force. */
function Version({ accepted, current }: { accepted: string; current: string }) {
  return (
    <>
      <span className="tabular-nums">{accepted}</span>
      {accepted !== current && (
        <span className="font-normal text-muted-foreground">
          {" "}
          (la vigente es {current})
        </span>
      )}
    </>
  );
}

/**
 * /dashboard/apadrinamiento/[callId]/[applicationId], from plain data: every
 * answer the application stores, the age on the day it arrived, the links
 * and what was accepted, under the review: its status with the buttons that
 * change it, and the team's internal notes.
 */
export default function MentorshipApplicationDetail({
  application,
  review,
  callTitle,
  backHref,
}: {
  application: Application;
  review: MentorshipApplicationReview;
  callTitle: string;
  /** The list this application was opened from, filters included. */
  backHref: string;
}) {
  const age = ageAtApplication(application.birthdate, application.createdAt);
  const whatsapp = whatsappHref(application.phone);
  const hasSales = Boolean(application.salesExperience?.trim());
  const tile =
    "min-w-0 flex-1 basis-36 rounded-md border bg-card px-3 py-2 break-words";

  return (
    <div className="container flex min-w-0 max-w-4xl flex-col gap-4 p-3 pb-10 md:p-6">
      <Link
        href={backHref}
        data-installed-hidden=""
        className={`inline-flex min-h-11 items-center gap-1.5 self-start text-sm md:min-h-0 ${linkClass}`}
      >
        <ArrowLeftIcon aria-hidden="true" className="size-4 shrink-0" />
        <span className="min-w-0 break-words">Postulaciones</span>
      </Link>

      <div className="min-w-0">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          <h1
            className="min-w-0 text-2xl font-bold wrap-anywhere md:text-3xl"
            data-installed-title=""
          >
            {application.fullName}
          </h1>
          <MentorshipStatusBadge status={application.status} />
        </div>
        {application.artistName && (
          <p className="mt-1 text-base wrap-anywhere">
            Firma como{" "}
            <strong className="font-semibold">{application.artistName}</strong>
          </p>
        )}
        <p className="mt-1 break-words text-muted-foreground">
          {callTitle} · Recibida el{" "}
          {formatMentorshipDateTime(application.createdAt)}
        </p>
      </div>

      <dl className="flex flex-wrap gap-2">
        <div className={tile}>
          <dt className="text-muted-foreground">Edad al postular</dt>
          <dd className="text-base leading-6 font-semibold tabular-nums">
            {age === null ? "—" : formatYears(age)}
          </dd>
        </div>
        <div className={tile}>
          <dt className="text-muted-foreground">
            {MENTORSHIP_ADMIN_COPY.weeklyHoursLabel}
          </dt>
          <dd className="text-base leading-6 font-semibold tabular-nums">
            {MENTORSHIP_WEEKLY_HOURS_ADMIN_LABELS[application.weeklyHours]}
          </dd>
        </div>
        <div className={tile}>
          <dt className="text-muted-foreground">
            {MENTORSHIP_ADMIN_COPY.merchBudgetLabel}
          </dt>
          <dd className="text-base leading-6 font-semibold">
            {MENTORSHIP_MERCH_BUDGET_ADMIN_LABELS[application.merchBudget]}
          </dd>
        </div>
        <div className={tile}>
          <dt className="text-muted-foreground">
            {MENTORSHIP_ADMIN_COPY.salesExperienceLabel}
          </dt>
          <dd className="text-base leading-6 font-semibold">
            {hasSales
              ? MENTORSHIP_ADMIN_COPY.salesExperienceYes
              : MENTORSHIP_ADMIN_COPY.salesExperienceEmpty}
          </dd>
        </div>
      </dl>

      <MentorshipReviewCard
        callId={application.callId}
        applicationId={application.id}
        status={application.status}
        reviewedAt={application.reviewedAt}
        reviewerName={review.reviewerName}
        resultEmails={review.resultEmails}
      />
      <MentorshipNotesCard
        callId={application.callId}
        applicationId={application.id}
        notes={review.notes}
      />

      <SectionCard id="mentorship-portfolio" title="Portafolio y redes">
        {isMentorshipLink(application.portfolioUrl) && (
          <a
            href={application.portfolioUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonVariants({
              wrap: true,
              className: "min-h-11 gap-2 self-start max-md:w-full md:min-h-10",
            })}
          >
            {MENTORSHIP_ADMIN_COPY.openPortfolio}
            <ExternalLinkIcon aria-hidden="true" className="size-4 shrink-0" />
            <span className="sr-only">(se abre en una pestaña nueva)</span>
          </a>
        )}
        <p className="wrap-anywhere text-muted-foreground">
          {application.portfolioUrl}
        </p>
        <div className="min-w-0">
          <h3 className="text-muted-foreground">
            {MENTORSHIP_ADMIN_COPY.socialLinksLabel}
          </h3>
          {application.socialLinks.length === 0 ? (
            <p>{MENTORSHIP_ADMIN_COPY.noSocialLinks}</p>
          ) : (
            <ul className="flex flex-col md:gap-1">
              {application.socialLinks.map((link) => (
                <li key={link} className="min-w-0">
                  <ExternalLink url={link} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </SectionCard>

      <SectionCard id="mentorship-work" title="Su trabajo">
        <Answer question={MENTORSHIP_ADMIN_COPY.artDescriptionLabel}>
          {application.artDescription}
        </Answer>
        <Answer question={MENTORSHIP_ADMIN_COPY.productIdeasLabel}>
          {application.productIdeas}
        </Answer>
        <Answer question={MENTORSHIP_ADMIN_COPY.salesExperienceLabel}>
          {hasSales ? application.salesExperience : null}
        </Answer>
      </SectionCard>

      <SectionCard id="mentorship-motivation" title="Motivación">
        <Answer question={MENTORSHIP_ADMIN_COPY.motivationLabel}>
          {application.motivation}
        </Answer>
      </SectionCard>

      <SectionCard id="mentorship-contact" title="Datos de contacto">
        <Fields
          rows={[
            [
              "Celular (WhatsApp)",
              whatsapp ? (
                <a
                  href={whatsapp}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Escribir por WhatsApp a ${application.fullName}`}
                  className={`inline-flex min-h-11 items-center gap-1.5 md:min-h-0 ${linkClass}`}
                >
                  <BrandIcon brand="whatsapp" />
                  <span className="tabular-nums">{application.phone}</span>
                </a>
              ) : (
                application.phone
              ),
            ],
            [
              "Correo",
              <a
                key="email"
                href={`mailto:${application.email}`}
                className={`inline-flex min-h-11 items-center md:min-h-0 ${linkClass}`}
              >
                <span className="min-w-0 wrap-anywhere">
                  {application.email}
                </span>
              </a>,
            ],
            [
              "Fecha de nacimiento",
              <span key="birthdate" className="tabular-nums">
                {formatMentorshipBirthdate(application.birthdate)}
              </span>,
            ],
            ["Departamento", application.department],
            ["Ciudad", application.city],
            [
              "Cómo se enteró",
              MENTORSHIP_REFERRAL_ADMIN_LABELS[application.referralSource] ??
                application.referralSource,
            ],
          ]}
        />
      </SectionCard>

      <SectionCard id="mentorship-consent" title="Compromisos y consentimiento">
        <p className="break-words">
          Marcó las {MENTORSHIP_COMMITMENTS.length} declaraciones del formulario
          el{" "}
          <strong className="font-semibold">
            {formatMentorshipDateTime(application.consentedAt)}
          </strong>
          . Sin todas marcadas, el formulario no se puede enviar.
        </p>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-muted-foreground">
          {MENTORSHIP_COMMITMENTS.map((commitment) => (
            <li key={commitment.name} className="break-words">
              {commitment.label}
            </li>
          ))}
        </ul>
        <Fields
          rows={[
            [
              "Versión de las bases que aceptó",
              <Version
                key="terms"
                accepted={application.termsVersion}
                current={MENTORSHIP_TERMS_VERSION}
              />,
            ],
            [
              "Versión del aviso de privacidad",
              <Version
                key="privacy"
                accepted={application.privacyNoticeVersion}
                current={MENTORSHIP_PRIVACY_NOTICE_VERSION}
              />,
            ],
          ]}
        />
        <Link
          href={MENTORSHIP_BASES_PATH}
          className={`inline-flex min-h-11 items-center self-start md:min-h-0 ${linkClass}`}
        >
          Ver las bases vigentes
        </Link>
      </SectionCard>
    </div>
  );
}
