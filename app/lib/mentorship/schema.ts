import { DateTime } from "luxon";
import { z } from "zod";

import {
  MENTORSHIP_ART_DESCRIPTION_MAX_LENGTH,
  MENTORSHIP_COPY,
  MENTORSHIP_MAX_SOCIAL_LINKS,
  MENTORSHIP_MERCH_BUDGET_VALUES,
  MENTORSHIP_MIN_AGE,
  MENTORSHIP_MOTIVATION_MAX_LENGTH,
  MENTORSHIP_PRODUCT_IDEAS_MAX_LENGTH,
  MENTORSHIP_REFERRAL_VALUES,
  MENTORSHIP_SOCIAL_PLATFORM_VALUES,
  MENTORSHIP_SOCIAL_PLATFORMS,
  type MentorshipSocialRow,
  MENTORSHIP_SALES_EXPERIENCE_MAX_LENGTH,
  MENTORSHIP_URL_MAX_LENGTH,
  MENTORSHIP_WEEKLY_HOURS_VALUES,
} from "@/app/lib/mentorship/definitions";
import { mentorshipCallState } from "@/app/lib/mentorship/format";
import { isPhoneValid } from "@/app/lib/phone-validator";
import { stateOptions } from "@/app/lib/utils";
import { isHttpUrl, isOldEnoughOn } from "@/app/lib/volunteers/schema";

/**
 * The one schema the form (client) and the server action both validate with.
 * Client-safe and pure: the round's dates and the clock come in through
 * `MentorshipSchemaContext`.
 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export const MENTORSHIP_DEPARTMENT_VALUES = stateOptions.map(
  (option) => option.value,
) as [string, ...string[]];

export type MentorshipSchemaContext = {
  /** Today on La Paz's calendar (yyyy-MM-dd): the day the age is counted on. */
  today: string;
  applicationsOpenAt: Date;
  applicationsCloseAt: Date;
  /** Defaults to the moment the schema validates. */
  now?: () => Date;
};

/** Whether someone born on `birthdate` is 18 or older on `today`. */
export function isMentorshipAgeEligible(
  birthdate: string,
  today: string,
): boolean {
  return isOldEnoughOn(birthdate, today, MENTORSHIP_MIN_AGE);
}

/**
 * "instagram.com/cami" → "https://instagram.com/cami". People paste links
 * without the scheme; a handle ("@cami") still fails `isMentorshipLink`.
 */
export function normalizeMentorshipUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return trimmed;
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

/**
 * Whether a normalized link is one a reviewer can open. A handle is not:
 * "@cami.dibuja" would otherwise pass as the address of a site, since
 * `https://@cami.dibuja` parses with "cami.dibuja" as its host.
 */
export function isMentorshipLink(link: string): boolean {
  if (/^(https?:\/\/)?@/i.test(link) || !isHttpUrl(link)) return false;
  // "mailto:a@b.com" and "user:pass@site.com" gain a scheme and then parse
  // as a site reached with credentials. Neither is a link to someone's work.
  const url = new URL(link);
  return url.username === "" && url.password === "";
}

/**
 * Letters, digits, dots, underscores and hyphens, as the profile form, with
 * a letter or a digit among them: ".." alone is the way up to the network's
 * front page, not anyone's profile.
 */
const SOCIAL_USERNAME = /^(?=.*[a-zA-Z0-9])[a-zA-Z0-9_.-]{2,100}$/;

/**
 * The link to a profile, from one row of "Otras redes": the network and
 * either a username ("@cami", "cami") or a full link to the profile.
 *
 * A username becomes the network's own address for it. A link is kept as
 * pasted (Facebook profiles have several shapes), provided it is a link to
 * that network and to something in it, not to its front page. Null when the
 * row gives neither.
 */
export function mentorshipSocialUrl(row: MentorshipSocialRow): string | null {
  const platform = MENTORSHIP_SOCIAL_PLATFORMS.find(
    (candidate) => candidate.value === row.platform,
  );
  const profile = row.profile.trim();
  if (!platform || !profile) return null;

  if (/^https?:\/\//i.test(profile) || profile.includes("/")) {
    const link = normalizeMentorshipUrl(profile);
    if (link.length > MENTORSHIP_URL_MAX_LENGTH || !isMentorshipLink(link)) {
      return null;
    }
    const url = new URL(link);
    const host = url.hostname.toLowerCase();
    const ofPlatform = platform.hosts.some(
      (known) => host === known || host.endsWith(`.${known}`),
    );
    const namesSomething = url.pathname.replace(/\/+/g, "") !== "";
    return ofPlatform && namesSomething ? link : null;
  }

  const username = profile.replace(/^@+/, "");
  return SOCIAL_USERNAME.test(username)
    ? `${platform.profileUrl}${username}`
    : null;
}

/**
 * The length of an answer as the database counts it (`char_length`): in
 * code points, so an emoji is one character and not the two UTF-16 units
 * `String.length` reports. The form's counters use it too.
 */
export function mentorshipTextLength(value: string): number {
  return Array.from(value).length;
}

const withinLength = (max: number) => (value: string) =>
  mentorshipTextLength(value) <= max;

/** Postgres `text` cannot hold a NUL, so the insert would fail on one. */
const withoutNul = (value: string) => !value.includes("\u0000");

const requiredText = (message: string, max = 200) =>
  z
    .string({ error: message })
    .trim()
    .min(1, message)
    .refine(withoutNul, { error: MENTORSHIP_COPY.textInvalid })
    .refine(withinLength(max), { error: MENTORSHIP_COPY.tooLong });

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .refine(withoutNul, { error: MENTORSHIP_COPY.textInvalid })
    .refine(withinLength(max), { error: MENTORSHIP_COPY.tooLong })
    .optional()
    .transform((value) => (value ? value : null));

/** `true` only; the form starts every box at `false`. */
const commitment = () =>
  z
    .boolean({ error: MENTORSHIP_COPY.commitmentRequired })
    .refine((value) => value === true, {
      error: MENTORSHIP_COPY.commitmentRequired,
    });

/** The form's field groups: one per step. */
export const MENTORSHIP_FORM_SECTIONS = [
  "aboutYou",
  "work",
  "commitments",
] as const;
export type MentorshipFormSection = (typeof MENTORSHIP_FORM_SECTIONS)[number];

/**
 * Each section's fields. The full schema is the sections joined, plus the
 * age and the round's dates: the first step leaves the age out on purpose,
 * because someone under 18 gets a screen of their own instead of a field
 * error (`isMentorshipAgeEligible`).
 */
function sectionShapes(ctx: MentorshipSchemaContext) {
  return {
    aboutYou: {
      fullName: requiredText(MENTORSHIP_COPY.fullNameRequired).pipe(
        z.string().min(3, MENTORSHIP_COPY.fullNameRequired),
      ),
      artistName: optionalText(120),
      email: z
        .string({ error: MENTORSHIP_COPY.emailInvalid })
        .trim()
        .toLowerCase()
        .max(254, MENTORSHIP_COPY.tooLong)
        .pipe(z.email({ error: MENTORSHIP_COPY.emailInvalid })),
      phone: z
        .string({ error: MENTORSHIP_COPY.phoneInvalid })
        .trim()
        .refine((value) => isPhoneValid(value), {
          error: MENTORSHIP_COPY.phoneInvalid,
        }),
      birthdate: z
        .string({ error: MENTORSHIP_COPY.birthdateRequired })
        .trim()
        .regex(ISO_DATE, MENTORSHIP_COPY.birthdateRequired)
        .refine((value) => DateTime.fromISO(value).isValid, {
          error: MENTORSHIP_COPY.birthdateInvalid,
        })
        .refine((value) => value >= "1900-01-01" && value <= ctx.today, {
          error: MENTORSHIP_COPY.birthdateInvalid,
        }),
      department: z.enum(MENTORSHIP_DEPARTMENT_VALUES, {
        error: MENTORSHIP_COPY.departmentRequired,
      }),
      city: requiredText(MENTORSHIP_COPY.cityRequired, 120),
    },
    work: {
      portfolioUrl: z
        .string({ error: MENTORSHIP_COPY.portfolioRequired })
        .trim()
        .min(1, MENTORSHIP_COPY.portfolioRequired)
        .transform(normalizeMentorshipUrl)
        .pipe(
          z
            .string()
            .max(MENTORSHIP_URL_MAX_LENGTH, MENTORSHIP_COPY.tooLong)
            .refine(isMentorshipLink, { error: MENTORSHIP_COPY.linkInvalid }),
        ),
      /**
       * One row per network: the network and a username or a link. Stored
       * as the list of links to those profiles. A row left empty is no
       * answer, not an error; a bad one reports on its own field.
       */
      socialLinks: z
        .array(
          z
            .object({
              platform: z.enum(MENTORSHIP_SOCIAL_PLATFORM_VALUES, {
                error: MENTORSHIP_COPY.optionRequired,
              }),
              profile: z.string().max(1000, MENTORSHIP_COPY.tooLong),
            })
            .superRefine((row, issues) => {
              if (row.profile.trim() && !mentorshipSocialUrl(row)) {
                issues.addIssue({
                  code: "custom",
                  path: ["profile"],
                  message: MENTORSHIP_COPY.socialProfileInvalid,
                });
              }
            }),
        )
        .max(MENTORSHIP_MAX_SOCIAL_LINKS, MENTORSHIP_COPY.tooManyLinks)
        .optional()
        .transform((rows) => [
          ...new Set(
            (rows ?? [])
              .map(mentorshipSocialUrl)
              .filter((link): link is string => link !== null),
          ),
        ]),
      artDescription: requiredText(
        MENTORSHIP_COPY.answerRequired,
        MENTORSHIP_ART_DESCRIPTION_MAX_LENGTH,
      ),
      productIdeas: requiredText(
        MENTORSHIP_COPY.answerRequired,
        MENTORSHIP_PRODUCT_IDEAS_MAX_LENGTH,
      ),
      motivation: requiredText(
        MENTORSHIP_COPY.answerRequired,
        MENTORSHIP_MOTIVATION_MAX_LENGTH,
      ),
      salesExperience: optionalText(MENTORSHIP_SALES_EXPERIENCE_MAX_LENGTH),
      weeklyHours: z.enum(MENTORSHIP_WEEKLY_HOURS_VALUES, {
        error: MENTORSHIP_COPY.optionRequired,
      }),
      merchBudget: z.enum(MENTORSHIP_MERCH_BUDGET_VALUES, {
        error: MENTORSHIP_COPY.optionRequired,
      }),
      referralSource: z.enum(MENTORSHIP_REFERRAL_VALUES, {
        error: MENTORSHIP_COPY.optionRequired,
      }),
    },
    commitments: {
      neverExhibited: commitment(),
      travelCommitment: commitment(),
      authorshipDeclaration: commitment(),
      sessionsCommitment: commitment(),
      imageConsent: commitment(),
      dataConsent: commitment(),
      termsAccepted: commitment(),
      /** Honeypot: people never see it, so it stays empty. */
      website: z.string().max(500).optional().default(""),
    },
  } as const;
}

/** One section on its own, for validating a single step. */
export function buildMentorshipSectionSchema<S extends MentorshipFormSection>(
  ctx: MentorshipSchemaContext,
  section: S,
) {
  return z.object(sectionShapes(ctx)[section]);
}

export function buildMentorshipApplicationSchema(ctx: MentorshipSchemaContext) {
  const sections = sectionShapes(ctx);
  const now = ctx.now ?? (() => new Date());

  return z
    .object({
      ...sections.aboutYou,
      ...sections.work,
      ...sections.commitments,
    })
    .superRefine((values, issues) => {
      if (!isMentorshipAgeEligible(values.birthdate, ctx.today)) {
        issues.addIssue({
          code: "custom",
          path: ["birthdate"],
          message: MENTORSHIP_COPY.underageTitle,
        });
      }
      if (mentorshipCallState(ctx, now()) !== "open") {
        issues.addIssue({
          code: "custom",
          path: ["root"],
          message: MENTORSHIP_COPY.notOpen,
        });
      }
    });
}

export type MentorshipApplicationSchema = ReturnType<
  typeof buildMentorshipApplicationSchema
>;
export type MentorshipApplicationInput = z.input<MentorshipApplicationSchema>;
export type MentorshipApplicationValues = z.output<MentorshipApplicationSchema>;
