import {
  MENTORSHIP_PRIVACY_NOTICE_VERSION,
  MENTORSHIP_TERMS_VERSION,
} from "@/app/lib/mentorship/content";
import {
  MENTORSHIP_COMMITMENT_NAMES,
  MENTORSHIP_MERCH_BUDGET_VALUES,
  MENTORSHIP_MAX_SOCIAL_LINKS,
  MENTORSHIP_REFERRAL_VALUES,
  MENTORSHIP_SOCIAL_PLATFORM_VALUES,
  MENTORSHIP_STEPS,
  MENTORSHIP_WEEKLY_HOURS_VALUES,
  type MentorshipCommitmentName,
  type MentorshipSocialRow,
} from "@/app/lib/mentorship/definitions";
import { MENTORSHIP_DEPARTMENT_VALUES } from "@/app/lib/mentorship/schema";

/**
 * The unsent application, kept in the tab's sessionStorage so a refresh or an
 * in-app browser reload (Instagram, WhatsApp) does not wipe three steps of
 * answers. It never leaves the browser, is cleared on success, and dies with
 * the tab. Every read is defensive: storage can throw (private mode, blocked
 * site data) or hold something an older version of the form wrote.
 */

const DRAFT_VERSION = 2;

/**
 * The texts a draft's acceptances were given for. A draft restored after
 * either changed keeps its answers and loses that acceptance, so nobody is
 * recorded as accepting a version they were not shown.
 */
const CURRENT_NOTICES = {
  termsVersion: MENTORSHIP_TERMS_VERSION,
  privacyNoticeVersion: MENTORSHIP_PRIVACY_NOTICE_VERSION,
};
type DraftNotices = typeof CURRENT_NOTICES;

type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** The form's raw values, as the steps hold them. */
export type MentorshipDraftValues = {
  fullName: string;
  artistName: string;
  email: string;
  phone: string;
  birthdate: string;
  department: string;
  city: string;
  portfolioUrl: string;
  socialLinks: MentorshipSocialRow[];
  artDescription: string;
  productIdeas: string;
  motivation: string;
  salesExperience: string;
  weeklyHours: string;
  merchBudget: string;
  referralSource: string;
} & Record<MentorshipCommitmentName, boolean>;

export type MentorshipDraft = {
  /** Zero-based index into MENTORSHIP_STEPS. */
  step: number;
  values: Partial<MentorshipDraftValues>;
};

export function mentorshipDraftKey(callId: number) {
  return `glitter:mentorship-draft:${callId}`;
}

const TEXT_FIELDS = [
  "fullName",
  "artistName",
  "email",
  "phone",
  "birthdate",
  "city",
  "portfolioUrl",
  "artDescription",
  "productIdeas",
  "motivation",
  "salesExperience",
] as const;

const CHOICE_FIELDS = {
  department: MENTORSHIP_DEPARTMENT_VALUES,
  weeklyHours: MENTORSHIP_WEEKLY_HOURS_VALUES,
  merchBudget: MENTORSHIP_MERCH_BUDGET_VALUES,
  referralSource: MENTORSHIP_REFERRAL_VALUES,
} as const;

/**
 * Keeps only what the current form can show: known fields of the right type
 * and options that are still offered. The honeypot is never kept.
 */
function sanitize(raw: unknown): Partial<MentorshipDraftValues> {
  if (typeof raw !== "object" || raw === null) return {};
  const source = raw as Record<string, unknown>;
  const values: Partial<MentorshipDraftValues> = {};

  for (const field of TEXT_FIELDS) {
    const value = source[field];
    if (typeof value === "string" && value.length <= 2000) {
      values[field] = value;
    }
  }
  // Rows of networks the form still offers. A draft from when this was one
  // line of text has none to keep.
  if (Array.isArray(source.socialLinks)) {
    values.socialLinks = source.socialLinks
      .filter(
        (row): row is MentorshipSocialRow =>
          typeof row === "object" &&
          row !== null &&
          typeof row.profile === "string" &&
          row.profile.length <= 1000 &&
          (MENTORSHIP_SOCIAL_PLATFORM_VALUES as readonly unknown[]).includes(
            row.platform,
          ),
      )
      .slice(0, MENTORSHIP_MAX_SOCIAL_LINKS)
      .map(({ platform, profile }) => ({ platform, profile }));
  }
  for (const field of MENTORSHIP_COMMITMENT_NAMES) {
    if (typeof source[field] === "boolean") values[field] = source[field];
  }
  for (const [field, offered] of Object.entries(CHOICE_FIELDS)) {
    const value = source[field];
    if (
      typeof value === "string" &&
      (offered as readonly string[]).includes(value)
    ) {
      values[field as keyof typeof CHOICE_FIELDS] = value;
    }
  }

  return values;
}

export function readMentorshipDraft(
  storage: DraftStorage | null | undefined,
  callId: number,
  notices: DraftNotices = CURRENT_NOTICES,
): MentorshipDraft | null {
  try {
    const stored = storage?.getItem(mentorshipDraftKey(callId));
    if (!stored) return null;
    const parsed = JSON.parse(stored) as {
      version?: unknown;
      step?: unknown;
      values?: unknown;
      termsVersion?: unknown;
      privacyNoticeVersion?: unknown;
    };
    if (parsed.version !== DRAFT_VERSION) return null;
    const step =
      typeof parsed.step === "number" && Number.isInteger(parsed.step)
        ? Math.min(Math.max(parsed.step, 0), MENTORSHIP_STEPS.length - 1)
        : 0;
    const values = sanitize(parsed.values);
    if (parsed.termsVersion !== notices.termsVersion) {
      delete values.termsAccepted;
    }
    if (parsed.privacyNoticeVersion !== notices.privacyNoticeVersion) {
      delete values.dataConsent;
    }
    return { step, values };
  } catch {
    return null;
  }
}

export function writeMentorshipDraft(
  storage: DraftStorage | null | undefined,
  callId: number,
  draft: { step: number; values: Record<string, unknown> },
  notices: DraftNotices = CURRENT_NOTICES,
): boolean {
  if (!storage) return false;
  try {
    // Destructured out so the honeypot never reaches storage.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { website, ...values } = draft.values;
    storage.setItem(
      mentorshipDraftKey(callId),
      JSON.stringify({
        version: DRAFT_VERSION,
        step: draft.step,
        ...notices,
        values,
      }),
    );
    return true;
  } catch {
    // Full or blocked storage: the form still works, it just won't survive a
    // reload. The caller learns of it, to keep the answers some other way.
    return false;
  }
}

export function clearMentorshipDraft(
  storage: DraftStorage | null | undefined,
  callId: number,
): void {
  try {
    storage?.removeItem(mentorshipDraftKey(callId));
  } catch {
    // Nothing to clean up if storage is unavailable.
  }
}

export { browserSessionStorage } from "@/app/lib/volunteers/draft";
