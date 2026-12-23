import type { ComunicadoAudiencePreview } from "@/app/lib/comunicados/audience";
import type {
  ComunicadoAudienceKind,
  ComunicadoVisitorScopeKind,
} from "@/app/lib/comunicados/definitions";

/**
 * What the send, the retraction and the work driver hand to the admin pages
 * (docs/IMPLEMENTATION-comunicados.md D1, F3, G5, G7). Client-safe: types and
 * constant arrays only.
 */

export type VercelEnvironment = "development" | "preview" | "production";

export const SEND_REFUSAL_CODES = [
  "NOT_FOUND",
  "STALE",
  "INVALID_CONTENT",
  "INVALID_AUDIENCE",
  "ESSENTIAL_NOT_ALLOWED",
  "BASE_URL",
  "AUDIENCE_TOO_LARGE",
  "NO_ELIGIBLE_RECIPIENTS",
  "AUDIENCE_CHANGED",
  "SENDER_NOT_ADMIN",
  "LATE",
] as const;
export type SendRefusalCode = (typeof SEND_REFUSAL_CODES)[number];

export type ComunicadoSendConfirmation = {
  comunicadoId: number;
  /** The stored version these numbers are for: the send's expectedVersion. */
  version: number;
  /** A visitor comunicado is email only (§L). */
  audienceKind: ComunicadoAudienceKind;
  /**
   * Which visitors a visitor comunicado reaches (§L8), as stored, for the
   * dialog to name; null for participants.
   */
  visitor: {
    scope: ComunicadoVisitorScopeKind;
    festivalName: string | null;
    survey: boolean;
  } | null;
  title: string;
  sendEmail: boolean;
  sendPush: boolean;
  essential: boolean;
  essentialReason: string | null;
  essentialFestivalName: string | null;
  preview: ComunicadoAudiencePreview;
  /**
   * People picked by name who receive it here, for G5's test-environment
   * callout; at most 10 names.
   */
  pickedReceiving: { count: number; names: string[] };
  /** eligible >= COMUNICADO_TYPE_TO_CONFIRM_RECIPIENTS, or essential. */
  typedRequired: boolean;
  env: VercelEnvironment;
  notificationsLaunched: boolean;
  /** The message the send would refuse with right now, or null. */
  problem: string | null;
};
export type LoadSendConfirmationResult =
  | { success: true; confirmation: ComunicadoSendConfirmation }
  | { success: false; message: string };
export type SendComunicadoNowInput = {
  comunicadoId: number;
  expectedVersion: number;
  typedCount: number | null;
};
export type SendComunicadoNowResult =
  | { success: true; alreadySent: boolean; message: string }
  | {
      success: false;
      code: SendRefusalCode | "INVALID" | "FORBIDDEN" | "FAILED";
      message: string;
    };

export type ComunicadoRetractCounts = {
  /** Recipients notified or still pending: whose inbox it leaves. */
  people: number;
  /** Email pending or processing, without maybe_sent_at. */
  queuedEmails: number;
  /** maybe_sent_at set and not sent. */
  maybeSentEmails: number;
  sentEmails: number;
};
export type RetractComunicadoInput = { comunicadoId: number; reason: string };
export type ComunicadoActionResult = { success: boolean; message: string };

export type ScheduleRefusalCode =
  | SendRefusalCode
  | "DEVELOPMENT"
  | "INVALID_DATE"
  | "NOT_SCHEDULED";
export type ScheduleFailureCode =
  | ScheduleRefusalCode
  | "INVALID"
  | "FORBIDDEN"
  | "FAILED";
export type ScheduleComunicadoInput = {
  comunicadoId: number;
  expectedVersion: number;
  /** ISO instant, `Date#toISOString()`. */
  scheduledAt: string;
  typedCount: number | null;
};
export type RescheduleComunicadoInput = {
  comunicadoId: number;
  expectedVersion: number;
  scheduledAt: string;
};
export type CancelComunicadoScheduleInput = { comunicadoId: number };
export type ScheduleActionResult =
  | { success: true; message: string }
  | { success: false; code: ScheduleFailureCode; message: string };

export type ComunicadoRetryCounts = {
  /** Latest email failed and maybe_sent_at null: what a retry re-sends. */
  emails: number;
  /** Recipients failed at fan-out: put back to pending. */
  people: number;
  /** Latest email failed with maybe_sent_at set: never retried (V7). */
  maybeSentEmails: number;
};
export type DuplicateComunicadoResult =
  | { success: true; comunicadoId: number }
  | { success: false; message: string };

export type EditComunicadoInput = {
  comunicadoId: number;
  expectedRevision: number;
  title: string;
  doc: unknown[];
  actionLabel: string | null;
  actionPath: string | null;
  previewText: string | null;
  editNote: string | null;
};
export type EditRefusalCode =
  | "NOT_FOUND"
  | "NOT_SENT"
  | "RETRACTED"
  | "STALE"
  | "NOTE_REQUIRED"
  | "NO_CHANGES"
  | "INVALID_CONTENT"
  | "LOCKED"
  | "BUSY";
export type EditComunicadoResult =
  | { success: true; revision: number; message: string }
  | {
      success: false;
      code: EditRefusalCode | "INVALID" | "FORBIDDEN" | "FAILED";
      message: string;
    };

export type ComunicadoRevisionView = {
  revision: number;
  title: string;
  html: string;
  actionLabel: string | null;
  actionPath: string | null;
  previewText: string | null;
  editNote: string | null;
  /** ISO. */
  createdAt: string;
  createdByName: string | null;
};
export type LoadComunicadoRevisionResult =
  | { success: true; revision: ComunicadoRevisionView }
  | { success: false; message: string };

export const RESEND_REFUSAL_CODES = [
  "NOT_FOUND",
  "NOT_SENT",
  "RETRACTED",
  "OTHER_ENV",
  "VISITORS",
  "EMPTY",
  "ESSENTIAL_PEOPLE",
  "INVALID_AUDIENCE",
  "BASE_URL",
  "NOBODY",
  "AUDIENCE_TOO_LARGE",
  "AUDIENCE_CHANGED",
  "ESSENTIAL_CHANGED",
  "LOCKED",
] as const;
export type ResendRefusalCode = (typeof RESEND_REFUSAL_CODES)[number];

/** "Enviar a más personas" (G10): what the dialog asks the server to count. */
export type ResendComunicadoRequestInput = {
  comunicadoId: number;
  includeAudience: boolean;
  people: number[];
  sendEmail: boolean;
  sendPush: boolean;
};

/** The dialog's numbers, fresh from the server. */
export type ComunicadoResendPreview =
  | {
      ok: true;
      /** The original send's channels, the dialog's starting point. */
      original: { sendEmail: boolean; sendPush: boolean };
      originalEssential: boolean;
      currentRevision: number;
      /** New to the original audience since the send who can receive it. */
      newcomers: number;
      /** Picked by name now who can receive it. */
      pickedByName: number;
      /** Both, counted once, before a preview narrows: the typed count. */
      eligible: number;
      /** Who it is written for, after narrowing. */
      willReceive: number;
      /** New people who cannot receive it, by B5 label: they get no row. */
      notReceiving: { reason: string; count: number }[];
      narrowed: boolean;
      stagingAdmins: number;
      email: ComunicadoAudiencePreview["email"];
      pushDevices: number;
      pushSubscriptions: number;
      /** Goes out essential: the Anuncios opt-out is lifted, as at the send. */
      essential: boolean;
      /** The comunicado is essential but this resend goes out normal. */
      essentialLapsed: boolean;
      typedRequired: boolean;
      env: VercelEnvironment;
      /** The refusal the resend would answer now, or null. */
      problem: string | null;
    }
  | {
      ok: false;
      original: { sendEmail: boolean; sendPush: boolean };
      originalEssential: boolean;
      code: ResendRefusalCode;
      problem: string;
    };
export type LoadResendPreviewResult =
  | { success: true; preview: ComunicadoResendPreview }
  | { success: false; message: string };

export type ResendComunicadoInput = ResendComunicadoRequestInput & {
  /** Minted when the dialog opened. */
  requestKey: string;
  /** Whether the dialog said it goes out essential. */
  expectEssential: boolean;
  typedCount: number | null;
};
export type ResendComunicadoActionResult =
  | { success: true; message: string }
  | {
      success: false;
      code: ResendRefusalCode | "INVALID" | "FORBIDDEN" | "FAILED";
      message: string;
    };
