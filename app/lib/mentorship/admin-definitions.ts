import { DateTime } from "luxon";

import { STORE_TIMEZONE } from "@/app/lib/formatters";
import type {
  MentorshipMerchBudget,
  MentorshipReferralSource,
  MentorshipWeeklyHours,
} from "@/app/lib/mentorship/definitions";

/**
 * The admin of the Programa de Apadrinamiento (/dashboard/apadrinamiento):
 * shared types, labels and paths. The rules of the review (status changes,
 * result emails, the round's setup) are in review.ts. Client-safe: no
 * database, no server-only imports.
 */

export const MENTORSHIP_ADMIN_PATH = "/dashboard/apadrinamiento";
export const mentorshipCallAdminPath = (callId: number) =>
  `${MENTORSHIP_ADMIN_PATH}/${callId}`;
export const mentorshipApplicationAdminPath = (
  callId: number,
  applicationId: number,
) => `${mentorshipCallAdminPath(callId)}/${applicationId}`;

export const MENTORSHIP_NEW_CALL_ADMIN_PATH = `${MENTORSHIP_ADMIN_PATH}/nueva`;
export const mentorshipCallSettingsAdminPath = (callId: number) =>
  `${mentorshipCallAdminPath(callId)}/configurar`;
export const mentorshipCallResultsAdminPath = (callId: number) =>
  `${mentorshipCallAdminPath(callId)}/resultados`;

/** Mirrors the `mentorship_application_status` enum, in the order shown. */
export const MENTORSHIP_APPLICATION_STATUSES = [
  "pending",
  "shortlisted",
  "accepted",
  "waitlist",
  "rejected",
] as const;
export type MentorshipApplicationStatus =
  (typeof MENTORSHIP_APPLICATION_STATUSES)[number];

/** "Postulación" is feminine: "Pendiente", "Preseleccionada"… */
export const MENTORSHIP_STATUS_LABELS: Record<
  MentorshipApplicationStatus,
  string
> = {
  pending: "Pendiente",
  shortlisted: "Preseleccionada",
  accepted: "Aceptada",
  waitlist: "Lista de espera",
  rejected: "No aceptada",
};

/** The list's status chips, in their order. */
export const MENTORSHIP_STATUS_FILTERS = [
  "all",
  ...MENTORSHIP_APPLICATION_STATUSES,
] as const;
export type MentorshipStatusFilter = (typeof MENTORSHIP_STATUS_FILTERS)[number];

export const MENTORSHIP_STATUS_FILTER_LABELS: Record<
  MentorshipStatusFilter,
  string
> = {
  all: "Todas",
  pending: "Pendientes",
  shortlisted: "Preseleccionadas",
  accepted: "Aceptadas",
  waitlist: "Lista de espera",
  rejected: "No aceptadas",
};

/** How the admin reads "¿Cómo te enteraste?" (third person). */
export const MENTORSHIP_REFERRAL_ADMIN_LABELS: Record<
  MentorshipReferralSource,
  string
> = {
  instagram: "Instagram de Glitter",
  tiktok: "TikTok",
  facebook: "Facebook",
  friend: "Recomendación de un/a amigo/a",
  illustrator: "Recomendación de otro/a ilustrador/a",
  festival: "Fue a un festival Glitter",
  other: "Otro",
};

/** How the admin reads "¿Contás con un monto…?" (third person). */
export const MENTORSHIP_MERCH_BUDGET_ADMIN_LABELS: Record<
  MentorshipMerchBudget,
  string
> = {
  yes: "Sí",
  not_yet: "Todavía no",
  unknown_cost: "No sabe cuánto cuesta",
};

/** "De 4 a 6 h": the form's option with its unit, for the list and tiles. */
export const MENTORSHIP_WEEKLY_HOURS_ADMIN_LABELS: Record<
  MentorshipWeeklyHours,
  string
> = {
  lt_2: "Menos de 2 h",
  "2_4": "De 2 a 4 h",
  "4_6": "De 4 a 6 h",
  gt_6: "Más de 6 h",
};

/** The form's questions as the admin reads them (third person). */
export const MENTORSHIP_ADMIN_COPY = {
  weeklyHoursLabel: "Horas por semana",
  merchBudgetLabel: "Monto para su primer merch",
  salesExperienceLabel: "¿Ya vendió su trabajo?",
  salesExperienceEmpty: "No respondió",
  salesExperienceYes: "Sí, lo contó",
  artDescriptionLabel: "Qué dibuja",
  productIdeasLabel: "Qué le gustaría vender",
  motivationLabel: "Por qué quiere participar",
  portfolioLabel: "Portafolio",
  openPortfolio: "Abrir portafolio",
  socialLinksLabel: "Otras redes",
  noSocialLinks: "No dejó otras redes.",
  notFound: "No encontramos esa postulación.",
  unauthorized: "No tenés permiso para ver las postulaciones.",
} as const;

export type MentorshipStatusTotals = Record<
  MentorshipApplicationStatus,
  number
> & { all: number };

/** A round with how many applications it holds, per status. */
export type MentorshipAdminCall = {
  id: number;
  title: string;
  places: number;
  applicationsOpenAt: Date;
  applicationsCloseAt: Date;
  /** yyyy-MM-dd, on La Paz's calendar. */
  resultsOn: string;
  /** The last day to confirm a place (yyyy-MM-dd); null until it is set. */
  confirmBy: string | null;
  targetFestivalId: number | null;
  /** The target festival's name; null until the round has one. */
  festivalName: string | null;
  /** With no filter: the stat tiles. */
  statusTotals: MentorshipStatusTotals;
};

/** One row of a round's list. No phone here: that is on the detail only. */
export type MentorshipApplicationListItem = {
  id: number;
  fullName: string;
  artistName: string | null;
  email: string;
  /** yyyy-MM-dd */
  birthdate: string;
  department: string;
  city: string;
  portfolioUrl: string;
  weeklyHours: MentorshipWeeklyHours;
  merchBudget: MentorshipMerchBudget;
  /** Whether they answered "¿Ya vendiste tu trabajo de alguna forma?". */
  hasSalesExperience: boolean;
  status: MentorshipApplicationStatus;
  createdAt: Date;
};

export type MentorshipApplicationsPage = {
  items: MentorshipApplicationListItem[];
  /** Every application matching the search, the filters and the status. */
  total: number;
  /** Per status, ignoring the status filter but applying the others. */
  counts: MentorshipStatusTotals;
};

/** Everything an application stores. */
export type MentorshipApplicationDetail = {
  id: number;
  callId: number;
  fullName: string;
  artistName: string | null;
  email: string;
  phone: string;
  /** yyyy-MM-dd */
  birthdate: string;
  department: string;
  city: string;
  portfolioUrl: string;
  socialLinks: string[];
  artDescription: string;
  productIdeas: string;
  motivation: string;
  salesExperience: string | null;
  weeklyHours: MentorshipWeeklyHours;
  merchBudget: MentorshipMerchBudget;
  referralSource: MentorshipReferralSource;
  termsVersion: string;
  privacyNoticeVersion: string;
  consentedAt: Date;
  status: MentorshipApplicationStatus;
  /** Who last changed the status; null while nobody has. */
  reviewedByUserId: number | null;
  reviewedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

/**
 * Whole years on the day the application arrived (La Paz), which is what the
 * program's age rule looks at: someone who was 18 then stays eligible. Null
 * for a birth date that cannot be read.
 */
export function ageAtApplication(
  birthdate: string,
  appliedAt: Date,
): number | null {
  const born = DateTime.fromISO(birthdate, { zone: STORE_TIMEZONE });
  const applied = DateTime.fromJSDate(appliedAt, {
    zone: STORE_TIMEZONE,
  }).startOf("day");
  const years = Math.floor(applied.diff(born, "years").years);
  return Number.isFinite(years) && years >= 0 ? years : null;
}

const laPaz = (date: Date) =>
  DateTime.fromJSDate(date, { zone: STORE_TIMEZONE }).setLocale("es");

/** "5 dic 2026", for the list. */
export function formatMentorshipShortDate(date: Date): string {
  const day = laPaz(date);
  return `${day.toFormat("d")} ${day.toFormat("LLL").replace(".", "")} ${day.toFormat("yyyy")}`;
}

/** "5 de diciembre de 2026, 14:32", for the detail. */
export function formatMentorshipDateTime(date: Date): string {
  return laPaz(date).toFormat("d 'de' LLLL 'de' yyyy, HH:mm");
}

/** A stored birth date (yyyy-MM-dd) as "14/03/2003". */
export function formatMentorshipBirthdate(birthdate: string): string {
  const date = DateTime.fromISO(birthdate, { zone: "utc" });
  return date.isValid ? date.toFormat("dd/MM/yyyy") : birthdate;
}

/** "1 postulación", "12 postulaciones". */
export function formatMentorshipApplicationCount(count: number): string {
  return count === 1 ? "1 postulación" : `${count} postulaciones`;
}

/** "instagram.com/camidibuja" from "https://www.instagram.com/camidibuja/". */
export function mentorshipLinkText(value: string): string {
  return value
    .replace(/^https?:\/\//i, "")
    .replace(/^www\./i, "")
    .replace(/\/$/, "");
}
