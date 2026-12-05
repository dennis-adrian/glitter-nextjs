"use client";

import Link from "next/link";
import { useWatch } from "react-hook-form";

import {
  CommitmentField,
  PhoneField,
  SelectField,
  SocialLinksField,
  TextAreaField,
  TextField,
  TryLink,
} from "@/app/components/mentorship/mentorship-form-fields";
import {
  MENTORSHIP_ART_DESCRIPTION_MAX_LENGTH,
  MENTORSHIP_BASES_FROM_FORM_PATH,
  MENTORSHIP_COMMITMENTS,
  MENTORSHIP_COPY,
  MENTORSHIP_MERCH_BUDGET_OPTIONS,
  MENTORSHIP_MOTIVATION_MAX_LENGTH,
  MENTORSHIP_PRODUCT_IDEAS_MAX_LENGTH,
  MENTORSHIP_REFERRAL_OPTIONS,
  MENTORSHIP_WEEKLY_HOURS_OPTIONS,
} from "@/app/lib/mentorship/definitions";
import type { MentorshipDraftValues } from "@/app/lib/mentorship/draft";
import {
  isMentorshipLink,
  normalizeMentorshipUrl,
} from "@/app/lib/mentorship/schema";
import { stateOptions } from "@/app/lib/utils";

/**
 * The fields of each step of /apadrinamiento/postular. They read and write
 * the one form the wizard owns (useFormContext), so going back loses nothing.
 */

export type MentorshipFormValues = MentorshipDraftValues & { website: string };

const cardClassName = "rounded-[20px] border border-brand-border bg-brand-card";

export function AboutYouStep({ today }: { today: string }) {
  return (
    <div
      className={`${cardClassName} grid grid-cols-[repeat(auto-fit,minmax(min(240px,100%),1fr))] items-start gap-x-5 gap-y-[18px] p-5 sm:p-7`}
    >
      <TextField
        name="fullName"
        label={MENTORSHIP_COPY.fullNameLabel}
        autoComplete="name"
        required
      />
      <TextField
        name="artistName"
        label={MENTORSHIP_COPY.artistNameLabel}
        hint={MENTORSHIP_COPY.artistNameHint}
        autoComplete="off"
      />
      <TextField
        name="email"
        label={MENTORSHIP_COPY.emailLabel}
        hint={MENTORSHIP_COPY.emailHint}
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        placeholder={MENTORSHIP_COPY.emailPlaceholder}
        required
      />
      <PhoneField name="phone" label={MENTORSHIP_COPY.phoneLabel} required />
      <TextField
        name="birthdate"
        label={MENTORSHIP_COPY.birthdateLabel}
        hint={MENTORSHIP_COPY.birthdateHint}
        type="date"
        autoComplete="bday"
        min="1900-01-01"
        max={today}
        required
      />
      <SelectField
        name="department"
        label={MENTORSHIP_COPY.departmentLabel}
        placeholder={MENTORSHIP_COPY.departmentPlaceholder}
        options={stateOptions}
        required
      />
      <TextField
        name="city"
        label={MENTORSHIP_COPY.cityLabel}
        autoComplete="address-level2"
        required
      />
    </div>
  );
}

/** The portfolio as typed, to open before sending: it has to be public. */
function PortfolioLink() {
  const portfolio = useWatch({ name: "portfolioUrl" });
  const link = normalizeMentorshipUrl(String(portfolio ?? ""));
  if (!link || !isMentorshipLink(link)) return null;
  return (
    <div className="-mt-3 min-w-0">
      <TryLink href={link} label={MENTORSHIP_COPY.openLink} />
    </div>
  );
}

export function WorkStep() {
  return (
    <div className={`${cardClassName} flex flex-col gap-[18px] p-5`}>
      <TextField
        name="portfolioUrl"
        label={MENTORSHIP_COPY.portfolioLabel}
        hint={MENTORSHIP_COPY.portfolioHint}
        placeholder={MENTORSHIP_COPY.portfolioPlaceholder}
        // Not type="url": people paste "instagram.com/…" without the scheme,
        // which the schema completes.
        inputMode="url"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        required
      />
      <PortfolioLink />
      <SocialLinksField name="socialLinks" />
      <TextAreaField
        name="artDescription"
        label={MENTORSHIP_COPY.artDescriptionLabel}
        placeholder={MENTORSHIP_COPY.artDescriptionPlaceholder}
        maxLength={MENTORSHIP_ART_DESCRIPTION_MAX_LENGTH}
        counter
        required
      />
      <TextAreaField
        name="productIdeas"
        label={MENTORSHIP_COPY.productIdeasLabel}
        placeholder={MENTORSHIP_COPY.productIdeasPlaceholder}
        maxLength={MENTORSHIP_PRODUCT_IDEAS_MAX_LENGTH}
        rows={3}
        required
      />
      <TextAreaField
        name="motivation"
        label={MENTORSHIP_COPY.motivationLabel}
        placeholder={MENTORSHIP_COPY.motivationPlaceholder}
        maxLength={MENTORSHIP_MOTIVATION_MAX_LENGTH}
        counter
        required
      />
      <TextField
        name="salesExperience"
        label={MENTORSHIP_COPY.salesExperienceLabel}
        placeholder={MENTORSHIP_COPY.salesExperiencePlaceholder}
      />
      <SelectField
        name="weeklyHours"
        label={MENTORSHIP_COPY.weeklyHoursLabel}
        placeholder={MENTORSHIP_COPY.selectPlaceholder}
        options={MENTORSHIP_WEEKLY_HOURS_OPTIONS}
        required
      />
      <SelectField
        name="merchBudget"
        label={MENTORSHIP_COPY.merchBudgetLabel}
        placeholder={MENTORSHIP_COPY.selectPlaceholder}
        options={MENTORSHIP_MERCH_BUDGET_OPTIONS}
        required
      />
      <SelectField
        name="referralSource"
        label={MENTORSHIP_COPY.referralSourceLabel}
        placeholder={MENTORSHIP_COPY.selectPlaceholder}
        options={MENTORSHIP_REFERRAL_OPTIONS}
        required
      />
    </div>
  );
}

const BASES_LINK_TEXT = "bases de la convocatoria";

export function CommitmentsStep() {
  return (
    <div className={`${cardClassName} flex flex-col px-5 py-1`}>
      {MENTORSHIP_COMMITMENTS.map((commitment, index) => {
        const [before, after] =
          commitment.name === "termsAccepted"
            ? commitment.label.split(BASES_LINK_TEXT)
            : [commitment.label, undefined];
        return (
          <CommitmentField
            key={commitment.name}
            name={commitment.name}
            last={index === MENTORSHIP_COMMITMENTS.length - 1}
          >
            {before}
            {after !== undefined ? (
              <>
                {/* The same tab: the answers are saved on the device, and
                    the bases lead back to this step. */}
                <Link
                  href={MENTORSHIP_BASES_FROM_FORM_PATH}
                  className="font-semibold text-primary underline"
                >
                  {BASES_LINK_TEXT}
                </Link>
                {after}
              </>
            ) : null}
          </CommitmentField>
        );
      })}
    </div>
  );
}
