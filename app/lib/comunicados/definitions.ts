import { z } from "zod";

import { MAX_SERIAL_ID } from "@/app/lib/notifications/definitions";

/**
 * Limits, shapes and copy for comunicados (docs/IMPLEMENTATION-comunicados.md
 * A4, A9, B1, C6). Client-safe: the composer validates with the same schemas
 * the actions do.
 */

/** It is the email subject and the push title. */
export const COMUNICADO_TITLE_MAX = 80;
/** Plain text, about a screen of reading. */
export const COMUNICADO_TEXT_MAX = 5_000;
export const COMUNICADO_DOC_MAX_BYTES = 64 * 1024;
/** Blocks, children counted. */
export const COMUNICADO_MAX_BLOCKS = 200;
/** Lists nest this deep at most; a deeper level is lifted on save. */
export const ANNOUNCEMENT_MAX_DEPTH = 2;
/** Gmail clips a message at 102 KB. */
export const COMUNICADO_EMAIL_HTML_MAX_BYTES = 90 * 1024;
/** The inbox list clamps the body to two lines. */
export const COMUNICADO_EXCERPT_MAX = 280;
export const COMUNICADO_ACTION_LABEL_MAX = 30;
/** The push body and the email preheader: about two lock-screen lines. */
export const COMUNICADO_PREVIEW_TEXT_MAX = 120;
/** Festivals and saved lists together. */
export const COMUNICADO_MAX_SOURCES = 10;
export const COMUNICADO_MAX_PEOPLE = 100;
/** Eligible people, counted before a preview narrows them. */
export const COMUNICADO_MAX_RECIPIENTS = 3_000;
/**
 * A visitor comunicado's cap (§L): every festival's visitors and every guest
 * buyer is a larger audience than any participant list. Eligible addresses,
 * counted before a preview narrows them. About a fifth of the monthly Resend
 * allowance, which every Glitter email shares.
 */
export const COMUNICADO_VISITOR_MAX_RECIPIENTS = 10_000;
/** At or above this many, and always when essential, the count is typed. */
export const COMUNICADO_TYPE_TO_CONFIRM_RECIPIENTS = 300;
export const COMUNICADO_ESSENTIAL_REASON_MIN = 10;
export const COMUNICADO_ESSENTIAL_REASON_MAX = 300;
/** A finished festival can still get an essential email this long after. */
export const ESSENTIAL_FESTIVAL_GRACE_DAYS = 7;

/** Test sends: this many per admin per window. */
export const COMUNICADO_TEST_SEND_LIMIT = 5;
export const COMUNICADO_TEST_SEND_WINDOW_MS = 10 * 60_000;

/** How long the composer waits after the last keystroke before saving. */
export const COMUNICADO_AUTOSAVE_DEBOUNCE_MS = 1_500;

/** Drafts are saved half-written, so their fields are only bounded. */
const DRAFT_TITLE_MAX = 300;
const DRAFT_ACTION_LABEL_MAX = 120;
const DRAFT_ACTION_PATH_MAX = 2_000;
const DRAFT_PREVIEW_TEXT_MAX = 300;

/**
 * Who a comunicado is for (§L): participants with an account (inbox, email,
 * push) or visitors and guest buyers without one (email only, Novedades).
 */
export const COMUNICADO_AUDIENCE_KINDS = ["users", "visitors"] as const;
export type ComunicadoAudienceKind = (typeof COMUNICADO_AUDIENCE_KINDS)[number];

/** The one source of a visitor comunicado, as the composer and report name it. */
export const COMUNICADO_CONTACTS_SOURCE_LABEL =
  "Visitantes y compradores de merch";

/**
 * Which visitors a visitor comunicado reaches (§L8): every visitor and guest
 * buyer, or only who checked in at one festival.
 */
export const COMUNICADO_VISITOR_SCOPES = ["all", "festival_checkin"] as const;
export type ComunicadoVisitorScopeKind =
  (typeof COMUNICADO_VISITOR_SCOPES)[number];

/**
 * The scope the one resolver takes. There is no default: a caller either has
 * a whole scope or does not count or send.
 */
export type ComunicadoVisitorScope =
  | { kind: "all" }
  | {
      kind: "festival_checkin";
      festivalId: number;
      /** Also reaches whoever left "Quiero recibir novedades" unticked. */
      survey: boolean;
    };

export const VISITOR_SCOPE_MESSAGES = {
  missingFestival:
    "Elegí el festival de quienes hicieron check-in antes de enviarlo.",
  unknownFestival: "El festival elegido ya no existe. Elegí otro.",
  unreadable:
    "No pudimos leer a qué visitantes va. Elegí los destinatarios de nuevo.",
} as const;

export type ParsedVisitorScope =
  | { ok: true; scope: ComunicadoVisitorScope }
  | { ok: false; message: string };

/**
 * The stored or submitted fields as a scope, or why they are not one. A
 * missing, incomplete or unknown filter is refused: it never reads as "all".
 */
export function parseVisitorScope(fields: {
  visitorScope?: unknown;
  visitorFestivalId?: unknown;
  visitorSurvey?: unknown;
}): ParsedVisitorScope {
  const unreadable = {
    ok: false as const,
    message: VISITOR_SCOPE_MESSAGES.unreadable,
  };
  const { visitorScope, visitorFestivalId, visitorSurvey } = fields;
  if (typeof visitorSurvey !== "boolean") return unreadable;
  // Left out is not the same as "no festival": only an explicit null is.
  if (visitorFestivalId === undefined) return unreadable;
  if (visitorScope === "all") {
    // A festival or a survey mark left on "all" is a filter someone meant.
    if (visitorFestivalId != null || visitorSurvey) return unreadable;
    return { ok: true, scope: { kind: "all" } };
  }
  if (visitorScope !== "festival_checkin") return unreadable;
  if (visitorFestivalId == null) {
    return { ok: false, message: VISITOR_SCOPE_MESSAGES.missingFestival };
  }
  if (
    typeof visitorFestivalId !== "number" ||
    !Number.isInteger(visitorFestivalId) ||
    visitorFestivalId <= 0 ||
    // Past a serial's range Postgres would fail the cast, not find nothing.
    visitorFestivalId > MAX_SERIAL_ID
  ) {
    return unreadable;
  }
  return {
    ok: true,
    scope: {
      kind: "festival_checkin",
      festivalId: visitorFestivalId,
      survey: visitorSurvey,
    },
  };
}

/** The audience's name in the composer, the confirm dialog and the report. */
export function visitorScopeLabel(
  scope: ComunicadoVisitorScopeKind,
  festivalName: string | null,
) {
  if (scope === "all") return COMUNICADO_CONTACTS_SOURCE_LABEL;
  return festivalName
    ? `Quienes hicieron check-in en ${festivalName}`
    : "Quienes hicieron check-in en un festival";
}

/** "Para: …" of a visitor comunicado, on the list and its scheduled page. */
export function visitorAudienceLabel(visitor: {
  scope: ComunicadoVisitorScopeKind;
  festivalName: string | null;
  survey: boolean;
}) {
  return [
    visitorScopeLabel(visitor.scope, visitor.festivalName),
    "solo correo",
    visitor.scope === "festival_checkin" && visitor.survey ? "encuesta" : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * Why an address in a visitor comunicado's audience does not get it, as
 * stored in `notification_campaign_contacts.skipped_reason`.
 */
export const COMUNICADO_CONTACT_SKIP_REASONS = {
  invalid: "Dirección no válida",
  noConsent: "No aceptó recibir novedades",
  suppressed: "Correo bloqueado por rebote o spam",
  unsubscribed: "Se dio de baja de las novedades",
  staging: "Entorno de prueba: no se envía a visitantes",
} as const;

/** How a contact entered a visitor comunicado, in the report's Origen column. */
export const COMUNICADO_CONTACT_SOURCE_LABELS = {
  visitor: "Visitante",
  guest_buyer: "Compra de merch",
  staging_admin: "Admin de prueba",
} as const;
export type ComunicadoContactSource =
  keyof typeof COMUNICADO_CONTACT_SOURCE_LABELS;

export const COMUNICADO_STATUSES = ["draft", "scheduled", "sent"] as const;
export type ComunicadoStatus = (typeof COMUNICADO_STATUSES)[number];

export const COMUNICADO_MISSED_REASONS = [
  "late",
  "too_large",
  "empty",
  "invalid",
  "sender_not_admin",
] as const;
export type ComunicadoMissedReason = (typeof COMUNICADO_MISSED_REASONS)[number];

/**
 * A button's path: inside Glitter, never "//host" or "/\host", and no
 * whitespace or control character, since a browser strips tabs and newlines
 * while parsing and "/\t/evil.example" would leave the site. The same rule as
 * the CHECK `comunicados_action_path_safe`.
 */
export const COMUNICADO_ACTION_PATH_PATTERN =
  /^\/(?![/\\])[^\s\x00-\x1f\x7f]*$/;

export function isSafeComunicadoActionPath(path: string) {
  return COMUNICADO_ACTION_PATH_PATTERN.test(path);
}

/** Why a typed button path is refused, or null when it is fine. */
export function comunicadoActionPathProblem(path: string): string | null {
  if (/\s/.test(path)) return "La dirección no puede tener espacios.";
  if (!isSafeComunicadoActionPath(path)) {
    return "Pegá un enlace de Glitter que empiece con /, por ejemplo /my_participations.";
  }
  return null;
}

const serialId = z.number().int().positive().max(MAX_SERIAL_ID);

function uniqueIds(max: number, tooMany: string) {
  return z
    .array(serialId)
    .max(max, tooMany)
    .default([])
    .transform((ids) => [...new Set(ids)]);
}

/**
 * Who a draft is for (B1): "Confirmados · <festival>" lists, saved lists and
 * people picked by name. Stored as is; resolved when it is used.
 */
export const ComunicadoAudienceSchema = z
  .object({
    festivals: uniqueIds(
      COMUNICADO_MAX_SOURCES,
      `Elegí hasta ${COMUNICADO_MAX_SOURCES} listas.`,
    ),
    lists: uniqueIds(
      COMUNICADO_MAX_SOURCES,
      `Elegí hasta ${COMUNICADO_MAX_SOURCES} listas.`,
    ),
    people: uniqueIds(
      COMUNICADO_MAX_PEOPLE,
      `Elegí hasta ${COMUNICADO_MAX_PEOPLE} personas por nombre.`,
    ),
  })
  .strict()
  .refine(
    (audience) =>
      audience.festivals.length + audience.lists.length <=
      COMUNICADO_MAX_SOURCES,
    `Elegí hasta ${COMUNICADO_MAX_SOURCES} listas entre festivales y guardadas.`,
  );
export type ComunicadoAudience = z.output<typeof ComunicadoAudienceSchema>;

export const EMPTY_COMUNICADO_AUDIENCE: ComunicadoAudience = {
  festivals: [],
  lists: [],
  people: [],
};

export function isEmptyComunicadoAudience(audience: ComunicadoAudience) {
  return (
    audience.festivals.length +
      audience.lists.length +
      audience.people.length ===
    0
  );
}

/** A stored audience, or null when it no longer parses. */
export function parseStoredComunicadoAudience(
  stored: unknown,
): ComunicadoAudience | null {
  const parsed = ComunicadoAudienceSchema.safeParse(stored);
  return parsed.success ? parsed.data : null;
}

/**
 * What an autosave writes: the working copy, half-written allowed. The
 * content itself (`doc`) is checked by `normalizeAnnouncementDoc` on the
 * server, never here.
 */
export const ComunicadoDraftSchema = z.object({
  comunicadoId: serialId,
  /** The version the composer last saw; a newer one refuses the save. */
  expectedVersion: z.number().int().min(1),
  /**
   * New for each save and the same on its retries, so retrying a save that
   * committed but whose answer was lost reads as saved, not as stale.
   */
  saveKey: z.uuid(),
  title: z.string().max(DRAFT_TITLE_MAX),
  /**
   * Left out when it is far over `COMUNICADO_DOC_MAX_BYTES`, so the request
   * stays small: the stored text stays and the other fields still save.
   */
  doc: z.array(z.unknown()).optional(),
  actionLabel: z.string().max(DRAFT_ACTION_LABEL_MAX).nullable(),
  actionPath: z.string().max(DRAFT_ACTION_PATH_MAX).nullable(),
  /** Left out by an older tab, which keeps the stored one. */
  previewText: z.string().max(DRAFT_PREVIEW_TEXT_MAX).nullable().optional(),
  sendEmail: z.boolean(),
  sendPush: z.boolean(),
  /**
   * Participants or visitors (§L). Left out by an older tab, which means
   * participants.
   */
  audienceKind: z.enum(COMUNICADO_AUDIENCE_KINDS).default("users"),
  audience: ComunicadoAudienceSchema,
  essential: z.boolean(),
  essentialReason: z.string().max(COMUNICADO_ESSENTIAL_REASON_MAX).nullable(),
  /**
   * Which visitors (§L8): all three or none. Left out by an older tab, which
   * keeps the stored ones; it never means "all".
   */
  visitorScope: z.enum(COMUNICADO_VISITOR_SCOPES).optional(),
  /** Null while the festival is not picked yet. */
  visitorFestivalId: serialId.nullable().optional(),
  visitorSurvey: z.boolean().optional(),
});

/**
 * Whether a draft request names which visitors in full or not at all (§L8).
 * A request with only some of the three fields is refused, not completed.
 */
export function draftVisitorScopeComplete(draft: {
  visitorScope?: unknown;
  visitorFestivalId?: unknown;
  visitorSurvey?: unknown;
}) {
  const given = [
    draft.visitorScope,
    draft.visitorFestivalId,
    draft.visitorSurvey,
  ].filter((value) => value !== undefined).length;
  return given === 0 || given === 3;
}
export type ComunicadoDraftInput = z.input<typeof ComunicadoDraftSchema>;

/** The title as it must be to send: trimmed, 1–80, one line. */
export const ComunicadoTitleSchema = z
  .string()
  .trim()
  .min(1, "Escribí un título.")
  .max(
    COMUNICADO_TITLE_MAX,
    `El título puede tener hasta ${COMUNICADO_TITLE_MAX} caracteres.`,
  )
  .refine((title) => !/[\r\n]/.test(title), "El título va en una sola línea.");

/** The optional button, as it must be to send: both fields or neither. */
export const ComunicadoActionSchema = z
  .object({
    actionLabel: z.string().trim().nullable(),
    actionPath: z.string().trim().nullable(),
  })
  .transform(({ actionLabel, actionPath }) => ({
    actionLabel: actionLabel || null,
    actionPath: actionPath || null,
  }))
  .superRefine(({ actionLabel, actionPath }, ctx) => {
    if ((actionLabel === null) !== (actionPath === null)) {
      ctx.addIssue({
        code: "custom",
        message: actionLabel
          ? "Falta la página de Glitter del botón."
          : "Falta el texto del botón.",
      });
      return;
    }
    if (actionLabel && actionLabel.length > COMUNICADO_ACTION_LABEL_MAX) {
      ctx.addIssue({
        code: "custom",
        message: `El texto del botón puede tener hasta ${COMUNICADO_ACTION_LABEL_MAX} caracteres.`,
      });
    }
    const problem = actionPath ? comunicadoActionPathProblem(actionPath) : null;
    if (problem) ctx.addIssue({ code: "custom", message: problem });
  });

/** The optional preview line, as it must be to send: empty means none. */
export const ComunicadoPreviewTextSchema = z
  .string()
  .trim()
  .nullish()
  .transform((text) => text || null)
  .refine(
    (text) => text === null || text.length <= COMUNICADO_PREVIEW_TEXT_MAX,
    `El resumen puede tener hasta ${COMUNICADO_PREVIEW_TEXT_MAX} caracteres.`,
  )
  .refine(
    (text) => text === null || !/[\r\n]/.test(text),
    "El resumen va en una sola línea.",
  );

export const COMUNICADO_STATUS_LABELS = {
  draft: "Borrador",
  scheduled: "Programado",
  sent: "Enviado",
} as const satisfies Record<ComunicadoStatus, string>;

export const COMUNICADO_UNTITLED = "Sin título";

/** "d•••@gmail.com": the test-send toast names the inbox without spelling it out. */
export function maskEmail(email: string) {
  const [local, domain] = email.split("@");
  if (!local || !domain) return email;
  return `${local[0]}•••@${domain}`;
}

/** People per fan-out chunk: one transaction writes their inbox rows (D2). */
export const FANOUT_CHUNK = 250;
/**
 * A recipient fails for good after this many chunk failures (gifts'
 * MAX_RECIPIENT_ATTEMPTS).
 */
export const FANOUT_MAX_ATTEMPTS = 3;
/** One run of the work (D9), each under `maxDuration: 100` (vercel.json). */
export const COMUNICADOS_CRON_DEADLINE_MS = 75_000;
export const SEND_AFTER_DEADLINE_MS = 85_000;
export const PROCESS_BUTTON_DEADLINE_MS = 80_000;
/** The bulk push step's share of a run (D9 step 3). */
export const COMUNICADO_PUSH_STEP_MAX_MS = 20_000;
/** Lane-wide fan-out takes this many campaigns a run, oldest first (D9). */
export const COMUNICADO_LANE_FANOUT_LIMIT = 5;
/** Processing campaigns the lane's completion sweep checks a run (D2). */
export const COMUNICADO_COMPLETION_SWEEP_LIMIT = 20;
/** "Procesar envíos pendientes": once per 30 s across every admin (A9, D9). */
export const COMUNICADOS_PROCESS_RATE_LIMIT = {
  key: "comunicados-process",
  limit: 1,
  windowMs: 30_000,
} as const;
export const COMUNICADO_RETRACT_REASON_MAX = 300;

const summaryCount = z.number().int().min(0);
/**
 * `comunicados.audience_summary`, frozen at send (A4, B7, B8). `env` is the
 * VERCEL_ENV that wrote it: lane-wide drains take only their own (D9).
 */
export const ComunicadoAudienceSummarySchema = z.object({
  v: z.literal(1),
  /** Absent on summaries written before visitor comunicados existed. */
  audienceKind: z.enum(COMUNICADO_AUDIENCE_KINDS).default("users"),
  env: z.enum(["development", "preview", "production"]),
  narrowed: z.boolean(),
  sources: z.array(
    z.object({
      kind: z.enum(["festival", "list", "people", "contacts"]),
      id: z.number().int().nullable(),
      label: z.string(),
      matched: summaryCount,
      eligible: summaryCount,
    }),
  ),
  matched: summaryCount,
  /** "Pueden recibirlo hoy" at send, before narrowing. */
  eligible: summaryCount,
  /** Recipient rows written `pending`. */
  willReceive: summaryCount,
  stagingAdmins: summaryCount,
  pickedByName: summaryCount,
  /**
   * Skipped at the snapshot, by B5 label, most first (the staging label
   * included).
   */
  skipped: z.array(z.object({ reason: z.string(), count: summaryCount })),
  channels: z.object({ email: z.boolean(), push: z.boolean() }),
  /** Among willReceive, by B7; zeros when email was not ticked. */
  email: z.object({
    sendTo: summaryCount,
    unsubscribedAnnouncements: summaryCount,
    unsubscribedAll: summaryCount,
    suppressed: summaryCount,
    invalid: summaryCount,
  }),
  essentialFestival: z
    .object({ id: z.number().int(), name: z.string() })
    .nullable(),
  /** A visitor comunicado's addresses by how they entered; else null. */
  contacts: z
    .object({ visitors: summaryCount, guestBuyers: summaryCount })
    .nullable()
    .default(null),
  /**
   * Which visitors (§L8), with the festival's name as it was at send.
   * Absent on summaries written before the filter existed: every contact.
   */
  visitorScope: z.enum(COMUNICADO_VISITOR_SCOPES).default("all"),
  visitorFestival: z
    .object({ id: z.number().int(), name: z.string() })
    .nullable()
    .default(null),
  visitorSurvey: z.boolean().default(false),
  /** Top level, as runbook query I4 #6 reads them. */
  essentialOverride: summaryCount,
  essentialNotOverridden: summaryCount,
  /**
   * Every "Enviar a más personas" since, added up (G10): the fields above
   * stay the original send's, and these are the rows each resend wrote.
   * Absent until the first one.
   */
  resends: z
    .object({
      count: summaryCount,
      willReceive: summaryCount,
      pickedByName: summaryCount,
      essentialOverride: summaryCount,
      essentialNotOverridden: summaryCount,
    })
    .optional(),
});
export type ComunicadoAudienceSummary = z.output<
  typeof ComunicadoAudienceSummarySchema
>;

export function parseComunicadoAudienceSummary(
  value: unknown,
): ComunicadoAudienceSummary | null {
  const parsed = ComunicadoAudienceSummarySchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** "Programar": at least this far ahead (E5). */
export const COMUNICADO_SCHEDULE_MIN_LEAD_MS = 5 * 60_000;
/** "Programar": at most this many days ahead (E5). */
export const COMUNICADO_SCHEDULE_MAX_AHEAD_DAYS = 60;
/** A release later than this does not send: back to draft (E4, K5). */
export const COMUNICADO_SCHEDULE_LATE_LIMIT_MS = 60 * 60_000;
/** Still scheduled this long past its time: "Debería haber salido…" (E6). */
export const COMUNICADO_SCHEDULE_OVERDUE_BANNER_MS = 3 * 60_000;
/** Due schedules one lane run releases at most (E2). */
export const COMUNICADO_RELEASES_PER_TICK = 3;
/** "Reintentar fallidos": once per 5 minutes per comunicado (A9, G6). */
export const COMUNICADO_RETRY_LIMIT = 1;
export const COMUNICADO_RETRY_WINDOW_MS = 5 * 60_000;
export function comunicadoRetryRateLimit(comunicadoId: number) {
  return {
    key: `comunicado-retry:${comunicadoId}`,
    limit: COMUNICADO_RETRY_LIMIT,
    windowMs: COMUNICADO_RETRY_WINDOW_MS,
  };
}
/** An edit's note, for the team only (A5, F1); the CHECK holds the same. */
export const COMUNICADO_EDIT_NOTE_MAX = 300;
/** Images (C4, PR 8). */
export const COMUNICADO_MAX_IMAGES = 6;
export const COMUNICADO_IMAGE_TYPES = ["image/jpeg", "image/png"] as const;
export type ComunicadoImageType = (typeof COMUNICADO_IMAGE_TYPES)[number];
export const COMUNICADO_IMAGE_MAX_BYTES = 4 * 1024 * 1024;
export const COMUNICADO_IMAGE_HELP =
  "JPG o PNG, hasta 4 MB. Se ve mejor a 1200 px de ancho.";
export const COMUNICADO_FOREIGN_IMAGE_MESSAGE =
  "Esta imagen no está subida a Glitter: subila de nuevo.";

/** "Enviar a más personas" (G10): people picked by name, at most, per resend. */
export const COMUNICADO_RESEND_MAX_PEOPLE = COMUNICADO_MAX_PEOPLE;

/**
 * `comunicado_resends.summary`: who one resend reached when it was
 * confirmed. `eligible` is counted before a preview narrows, as the send's.
 */
export const ComunicadoResendSummarySchema = z.object({
  v: z.literal(1),
  env: z.enum(["development", "preview", "production"]),
  narrowed: z.boolean(),
  /** New to the original audience who can receive it, before narrowing. */
  newcomers: summaryCount,
  /** Picked by name who can receive it. */
  pickedByName: summaryCount,
  eligible: summaryCount,
  /** Recipient rows written `pending`. */
  willReceive: summaryCount,
  stagingAdmins: summaryCount,
  /** List members a preview wrote skipped. */
  stagingSkipped: summaryCount,
  channels: z.object({ email: z.boolean(), push: z.boolean() }),
  email: z.object({
    sendTo: summaryCount,
    unsubscribedAnnouncements: summaryCount,
    unsubscribedAll: summaryCount,
    suppressed: summaryCount,
    invalid: summaryCount,
  }),
  essentialOverride: summaryCount,
  essentialNotOverridden: summaryCount,
});
export type ComunicadoResendSummary = z.output<
  typeof ComunicadoResendSummarySchema
>;

export function parseComunicadoResendSummary(
  value: unknown,
): ComunicadoResendSummary | null {
  const parsed = ComunicadoResendSummarySchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
