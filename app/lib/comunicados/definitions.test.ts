import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  ComunicadoDraftSchema,
  COMUNICADOS_CRON_DEADLINE_MS,
  type ComunicadoAudienceSummary,
  draftVisitorScopeComplete,
  PROCESS_BUTTON_DEADLINE_MS,
  parseComunicadoAudienceSummary,
  parseVisitorScope,
  SEND_AFTER_DEADLINE_MS,
  VISITOR_SCOPE_MESSAGES,
  visitorAudienceLabel,
} from "@/app/lib/comunicados/definitions";

/** As the send freezes it for a festival list plus a person, in production. */
const SUMMARY: ComunicadoAudienceSummary = {
  v: 1,
  audienceKind: "users",
  contacts: null,
  env: "production",
  narrowed: false,
  sources: [
    {
      kind: "festival",
      id: 12,
      label: "Confirmados · Glitter Primavera",
      matched: 140,
      eligible: 131,
    },
    { kind: "people", id: null, label: "1 persona", matched: 1, eligible: 1 },
  ],
  matched: 141,
  eligible: 132,
  willReceive: 132,
  stagingAdmins: 0,
  pickedByName: 1,
  skipped: [
    { reason: "Perfil no verificado", count: 6 },
    { reason: "Cuenta suspendida", count: 3 },
  ],
  channels: { email: true, push: false },
  email: {
    sendTo: 120,
    unsubscribedAnnouncements: 7,
    unsubscribedAll: 3,
    suppressed: 1,
    invalid: 1,
  },
  essentialFestival: { id: 12, name: "Glitter Primavera" },
  essentialOverride: 7,
  essentialNotOverridden: 4,
  visitorScope: "all",
  visitorFestival: null,
  visitorSurvey: false,
};

describe("parseComunicadoAudienceSummary", () => {
  it("reads back a summary as the send stores it", () => {
    // jsonb hands it back as plain JSON.
    const stored: unknown = JSON.parse(JSON.stringify(SUMMARY));
    expect(parseComunicadoAudienceSummary(stored)).toEqual(SUMMARY);
  });

  it("reads one written before visitor comunicados as a participant one", () => {
    const older: Record<string, unknown> = { ...SUMMARY };
    delete older.audienceKind;
    delete older.contacts;
    expect(parseComunicadoAudienceSummary(older)).toEqual(SUMMARY);
  });

  it("reads one written before the check-in filter as every visitor (§L8)", () => {
    const older: Record<string, unknown> = {
      ...SUMMARY,
      audienceKind: "visitors",
    };
    delete older.visitorScope;
    delete older.visitorFestival;
    delete older.visitorSurvey;
    expect(parseComunicadoAudienceSummary(older)).toMatchObject({
      visitorScope: "all",
      visitorFestival: null,
      visitorSurvey: false,
    });
  });

  it("reads back a survey to who checked in at a festival", () => {
    const survey = {
      ...SUMMARY,
      audienceKind: "visitors",
      contacts: { visitors: 310, guestBuyers: 0 },
      visitorScope: "festival_checkin",
      visitorFestival: { id: 491, name: "Glitter ¡Calurosa Navidad!" },
      visitorSurvey: true,
    };
    expect(parseComunicadoAudienceSummary(survey)).toEqual(survey);
  });

  it("reads back a visitor comunicado's summary", () => {
    const visitors = {
      ...SUMMARY,
      audienceKind: "visitors",
      contacts: { visitors: 900, guestBuyers: 40 },
      sources: [
        {
          kind: "contacts",
          id: null,
          label: "Visitantes y compradores de merch",
          matched: 940,
          eligible: 910,
        },
      ],
    };
    expect(parseComunicadoAudienceSummary(visitors)).toEqual(visitors);
  });

  it("reads one from a test environment without an essential festival", () => {
    const narrowed = {
      ...SUMMARY,
      env: "preview",
      narrowed: true,
      stagingAdmins: 4,
      essentialFestival: null,
    };
    expect(parseComunicadoAudienceSummary(narrowed)).toEqual(narrowed);
  });

  it.each([
    ["nothing", null],
    ["a draft's empty object", {}],
    ["no environment", { ...SUMMARY, env: undefined }],
    ["an environment Vercel does not have", { ...SUMMARY, env: "staging" }],
    ["another version", { ...SUMMARY, v: 2 }],
    ["a negative count", { ...SUMMARY, eligible: -1 }],
    ["a fractional count", { ...SUMMARY, willReceive: 1.5 }],
    ["a count as text", { ...SUMMARY, matched: "141" }],
    ["no email split", { ...SUMMARY, email: undefined }],
    [
      "a source of an unknown kind",
      { ...SUMMARY, sources: [{ ...SUMMARY.sources[0], kind: "segment" }] },
    ],
    [
      "a skip without its count",
      { ...SUMMARY, skipped: [{ reason: "Cuenta suspendida" }] },
    ],
  ])("is null for %s", (_label, value) => {
    expect(parseComunicadoAudienceSummary(value)).toBeNull();
  });
});

describe("work deadlines", () => {
  it("each fits under the functions' maxDuration in vercel.json", () => {
    const vercel = JSON.parse(
      readFileSync(join(process.cwd(), "vercel.json"), "utf8"),
    ) as { functions: Record<string, { maxDuration: number }> };
    const capMs = vercel.functions["app/**/*"]!.maxDuration * 1_000;

    for (const deadline of [
      COMUNICADOS_CRON_DEADLINE_MS,
      SEND_AFTER_DEADLINE_MS,
      PROCESS_BUTTON_DEADLINE_MS,
    ]) {
      expect(deadline).toBeLessThan(capMs);
    }
  });
});

describe("parseVisitorScope (§L8)", () => {
  const unreadable = {
    ok: false,
    message: VISITOR_SCOPE_MESSAGES.unreadable,
  };

  it("reads every visitor, and a check-in with its festival", () => {
    expect(
      parseVisitorScope({
        visitorScope: "all",
        visitorFestivalId: null,
        visitorSurvey: false,
      }),
    ).toEqual({ ok: true, scope: { kind: "all" } });
    expect(
      parseVisitorScope({
        visitorScope: "festival_checkin",
        visitorFestivalId: 491,
        visitorSurvey: true,
      }),
    ).toEqual({
      ok: true,
      scope: { kind: "festival_checkin", festivalId: 491, survey: true },
    });
  });

  it("asks for the festival of a check-in that has none", () => {
    expect(
      parseVisitorScope({
        visitorScope: "festival_checkin",
        visitorFestivalId: null,
        visitorSurvey: false,
      }),
    ).toEqual({ ok: false, message: VISITOR_SCOPE_MESSAGES.missingFestival });
  });

  it.each([
    ["nothing at all", {}],
    ["no scope", { visitorFestivalId: 491, visitorSurvey: false }],
    ["no survey answer", { visitorScope: "all", visitorFestivalId: null }],
    [
      "no festival field on every visitor",
      { visitorScope: "all", visitorSurvey: false },
    ],
    [
      "no festival field on a check-in",
      { visitorScope: "festival_checkin", visitorSurvey: false },
    ],
    [
      "a scope nobody offers",
      { visitorScope: "todos", visitorFestivalId: null, visitorSurvey: false },
    ],
    [
      "a festival left on every visitor",
      { visitorScope: "all", visitorFestivalId: 491, visitorSurvey: false },
    ],
    [
      "a survey mark left on every visitor",
      { visitorScope: "all", visitorFestivalId: null, visitorSurvey: true },
    ],
    [
      "a festival id that is not a whole positive number",
      {
        visitorScope: "festival_checkin",
        visitorFestivalId: 4.5,
        visitorSurvey: false,
      },
    ],
    [
      "a festival id past a serial's range",
      {
        visitorScope: "festival_checkin",
        visitorFestivalId: 2_147_483_648,
        visitorSurvey: false,
      },
    ],
    [
      "a festival id as text",
      {
        visitorScope: "festival_checkin",
        visitorFestivalId: "491",
        visitorSurvey: false,
      },
    ],
  ])("refuses %s, never reading it as everyone", (_label, fields) => {
    expect(parseVisitorScope(fields)).toEqual(unreadable);
  });

  it("takes the largest serial id, and the draft schema bounds it the same", () => {
    expect(
      parseVisitorScope({
        visitorScope: "festival_checkin",
        visitorFestivalId: 2_147_483_647,
        visitorSurvey: false,
      }),
    ).toMatchObject({ ok: true });
    const field = ComunicadoDraftSchema.shape.visitorFestivalId;
    expect(field.safeParse(2_147_483_647).success).toBe(true);
    expect(field.safeParse(2_147_483_648).success).toBe(false);
    expect(field.safeParse(null).success).toBe(true);
    expect(field.safeParse(undefined).success).toBe(true);
  });

  it("takes a draft request with all three fields or none", () => {
    expect(draftVisitorScopeComplete({})).toBe(true);
    expect(
      draftVisitorScopeComplete({
        visitorScope: "festival_checkin",
        visitorFestivalId: null,
        visitorSurvey: false,
      }),
    ).toBe(true);
    expect(draftVisitorScopeComplete({ visitorScope: "all" })).toBe(false);
    expect(
      draftVisitorScopeComplete({ visitorFestivalId: 1, visitorSurvey: true }),
    ).toBe(false);
  });

  it("names the audience for the list and the scheduled page", () => {
    expect(
      visitorAudienceLabel({ scope: "all", festivalName: null, survey: false }),
    ).toBe("Visitantes y compradores de merch · solo correo");
    expect(
      visitorAudienceLabel({
        scope: "festival_checkin",
        festivalName: "Glitter ¡Calurosa Navidad!",
        survey: true,
      }),
    ).toBe(
      "Quienes hicieron check-in en Glitter ¡Calurosa Navidad! · solo correo · encuesta",
    );
    expect(
      visitorAudienceLabel({
        scope: "festival_checkin",
        festivalName: null,
        survey: false,
      }),
    ).toBe("Quienes hicieron check-in en un festival · solo correo");
  });
});
