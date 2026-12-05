// @vitest-environment node

import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { renderToStaticMarkup } from "react-dom/server";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  MENTORSHIP_PRIVACY_NOTICE_VERSION,
  MENTORSHIP_TERMS_VERSION,
} from "@/app/lib/mentorship/content";
import { MENTORSHIP_COPY } from "@/app/lib/mentorship/definitions";
import * as schema from "@/db/schema";
import { mentorshipApplications, mentorshipCalls } from "@/db/schema";

/**
 * The public application action of the Programa de Apadrinamiento against a
 * real database, with the request's network address simulated, the feature
 * flag switchable and Resend replaced.
 */

const requestIp = vi.hoisted(() => ({ value: "203.0.113.1" }));
const afterQueue = vi.hoisted(() => [] as (() => unknown)[]);
const sendEmail = vi.hoisted(() => vi.fn());
const flag = vi.hoisted(() => ({ enabled: true }));

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({
  after: (task: () => unknown) => afterQueue.push(task),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
  headers: async () => new Headers({ "x-forwarded-for": requestIp.value }),
}));
vi.mock("@/app/vendors/resend", () => ({ sendEmail }));
vi.mock("@/app/lib/feature_flags/helpers", () => ({
  featureFlagGuard: async (key: string) =>
    key === "mentorship_program" && flag.enabled
      ? null
      : { success: false, message: "Esta funcionalidad no está disponible" },
}));

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

function isSafeTestDatabase(url: string): boolean {
  try {
    const databaseName = decodeURIComponent(new URL(url).pathname.slice(1));
    return /(^|[_-])(test|ci)([_-]|$)/i.test(databaseName);
  } catch {
    return false;
  }
}

if (testDatabaseUrl && !isSafeTestDatabase(testDatabaseUrl)) {
  throw new Error(
    "TEST_DATABASE_URL must target a database whose name contains 'test' or 'ci'.",
  );
}

const pool = testDatabaseUrl
  ? new Pool({ connectionString: testDatabaseUrl })
  : null;
const integrationDb = pool ? drizzle(pool, { schema }) : null;
const describeDatabase = integrationDb ? describe : describe.skip;

type Actions = typeof import("@/app/lib/mentorship/actions");
let actions: Actions;

const createdCalls: number[] = [];
const DAY = 24 * 60 * 60 * 1000;

function suffix() {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

async function createCall(
  options: { opensAt?: Date; closesAt?: Date } = {},
): Promise<number> {
  const [call] = await integrationDb!
    .insert(mentorshipCalls)
    .values({
      title: `Apadrinamiento ${suffix()}`,
      places: 2,
      applicationsOpenAt: options.opensAt ?? new Date(Date.now() - DAY),
      applicationsCloseAt: options.closesAt ?? new Date(Date.now() + 7 * DAY),
      resultsOn: "2027-01-08",
    })
    .returning({ id: mentorshipCalls.id });
  createdCalls.push(call!.id);
  return call!.id;
}

function application(overrides: Record<string, unknown> = {}) {
  return {
    fullName: "Camila Rojas Vaca",
    artistName: "Cami Dibuja",
    email: `camila-${suffix()}@example.test`,
    phone: "+59170000000",
    birthdate: "2003-03-14",
    department: "Cochabamba",
    city: "Cochabamba",
    portfolioUrl: "instagram.com/camidibuja",
    socialLinks: [{ platform: "tiktok", profile: "@camidibuja" }],
    artDescription:
      "Ilustración digital de animales y plantas de Bolivia, con colores planos.",
    productIdeas: "Stickers, prints A5 y llaveros.",
    motivation:
      "Nunca me animé a feriar porque no sé cuánto producir ni cómo armar un stand.",
    salesExperience: "Algunos encargos por Instagram.",
    weeklyHours: "4_6",
    merchBudget: "not_yet",
    referralSource: "instagram",
    neverExhibited: true,
    travelCommitment: true,
    authorshipDeclaration: true,
    sessionsCommitment: true,
    imageConsent: true,
    dataConsent: true,
    termsAccepted: true,
    website: "",
    // What the form shows, and sends along with the answers.
    termsVersion: MENTORSHIP_TERMS_VERSION,
    privacyNoticeVersion: MENTORSHIP_PRIVACY_NOTICE_VERSION,
    ...overrides,
  };
}

async function applicationsFor(callId: number) {
  return integrationDb!
    .select()
    .from(mentorshipApplications)
    .where(eq(mentorshipApplications.callId, callId));
}

async function runAfterTasks() {
  while (afterQueue.length > 0) await afterQueue.shift()!();
}

describeDatabase("submitMentorshipApplication", () => {
  beforeAll(async () => {
    process.env.POSTGRES_URL = testDatabaseUrl;
    process.env.CLERK_SECRET_KEY ??= "sk_test_integration";
    process.env.RESEND_API_KEY ??= "integration-test";
    process.env.UPLOADTHING_TOKEN ??= "integration-test";

    actions = await import("@/app/lib/mentorship/actions");

    const result = await pool!.query<{ table: string | null }>(
      "select to_regclass('public.mentorship_applications')::text as table",
    );
    if (!result.rows[0]?.table) {
      throw new Error(
        "TEST_DATABASE_URL is safe but unmigrated; apply Drizzle migrations first.",
      );
    }
  }, 60_000);

  beforeEach(() => {
    afterQueue.length = 0;
    flag.enabled = true;
    sendEmail.mockReset();
    sendEmail.mockResolvedValue({ data: { id: "email" }, error: null });
    // Each test its own address, so rate limits never carry over.
    requestIp.value = `198.51.100.${Math.floor(Math.random() * 250) + 1}-${suffix()}`;
  });

  afterEach(async () => {
    const callIds = createdCalls.splice(0);
    if (callIds.length === 0) return;
    // Applications go with their round (cascade).
    await integrationDb!
      .delete(mentorshipCalls)
      .where(inArray(mentorshipCalls.id, callIds));
  });

  afterAll(async () => {
    await pool?.end();
  });

  it("stores the application with the accepted versions and mails a copy once", async () => {
    const callId = await createCall();
    const before = Date.now();
    const consoleLog = vi.spyOn(console, "log").mockImplementation(() => {});

    try {
      await expect(
        actions.submitMentorshipApplication(
          callId,
          application({ email: "  Camila.Rojas+a@Example.TEST " }),
        ),
      ).resolves.toEqual({ success: true });
      await runAfterTasks();

      // The query log carries no applicant data (db/index.ts).
      const logged = JSON.stringify(consoleLog.mock.calls);
      expect(logged).toContain("[REDACTED_MENTORSHIP]");
      expect(logged).not.toMatch(/camila|rojas|59170000000|camidibuja/i);
    } finally {
      consoleLog.mockRestore();
    }

    const [stored, ...others] = await applicationsFor(callId);
    expect(others).toEqual([]);
    expect(stored).toMatchObject({
      fullName: "Camila Rojas Vaca",
      artistName: "Cami Dibuja",
      email: "camila.rojas+a@example.test",
      phone: "+59170000000",
      birthdate: "2003-03-14",
      department: "Cochabamba",
      city: "Cochabamba",
      portfolioUrl: "https://instagram.com/camidibuja",
      socialLinks: ["https://www.tiktok.com/@camidibuja"],
      weeklyHours: "4_6",
      merchBudget: "not_yet",
      referralSource: "instagram",
      status: "pending",
      termsVersion: MENTORSHIP_TERMS_VERSION,
      privacyNoticeVersion: MENTORSHIP_PRIVACY_NOTICE_VERSION,
    });
    expect(stored!.consentedAt.getTime()).toBeGreaterThanOrEqual(before);
    expect(stored!.consentedAt.getTime()).toBeLessThanOrEqual(Date.now());

    expect(sendEmail).toHaveBeenCalledTimes(1);
    const [payload, options] = sendEmail.mock.calls[0]!;
    expect(payload).toMatchObject({
      to: ["camila.rojas+a@example.test"],
      subject: "Recibimos tu postulación al Programa de Apadrinamiento",
    });
    expect(options).toEqual({
      idempotencyKey: `mentorship-application-received:${stored!.id}`,
    });
  });

  it("stores nothing while the feature flag is off", async () => {
    const callId = await createCall();
    flag.enabled = false;

    const result = await actions.submitMentorshipApplication(
      callId,
      application(),
    );
    await runAfterTasks();

    expect(result).toEqual({
      success: false,
      message: "Esta funcionalidad no está disponible",
    });
    expect(await applicationsFor(callId)).toEqual([]);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("refuses a round that has closed", async () => {
    const callId = await createCall({
      opensAt: new Date(Date.now() - 10 * DAY),
      closesAt: new Date(Date.now() - 1000),
    });

    const result = await actions.submitMentorshipApplication(
      callId,
      application(),
    );
    await runAfterTasks();

    expect(result).toEqual({
      success: false,
      closed: true,
      message: MENTORSHIP_COPY.closedLabel,
    });
    expect(await applicationsFor(callId)).toEqual([]);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("refuses a round that has not opened yet", async () => {
    const callId = await createCall({
      opensAt: new Date(Date.now() + DAY),
      closesAt: new Date(Date.now() + 7 * DAY),
    });

    const result = await actions.submitMentorshipApplication(
      callId,
      application(),
    );

    expect(result).toEqual({
      success: false,
      message: MENTORSHIP_COPY.notOpen,
    });
    expect(await applicationsFor(callId)).toEqual([]);
  });

  it("answers a repeated email like the first, keeps the first and says so by mail", async () => {
    const callId = await createCall();
    const email = `repetida-${suffix()}@example.test`;

    await expect(
      actions.submitMentorshipApplication(callId, application({ email })),
    ).resolves.toEqual({ success: true });
    await runAfterTasks();
    sendEmail.mockClear();

    // The same address again, in other letters, with other answers.
    await expect(
      actions.submitMentorshipApplication(
        callId,
        application({
          email: ` ${email.toUpperCase()} `,
          fullName: "Otra Persona",
          city: "Tarija",
        }),
      ),
    ).resolves.toEqual({ success: true });
    await runAfterTasks();

    const stored = await applicationsFor(callId);
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({
      email,
      fullName: "Camila Rojas Vaca",
      city: "Cochabamba",
    });

    expect(sendEmail).toHaveBeenCalledTimes(1);
    const [payload, options] = sendEmail.mock.calls[0]!;
    expect(payload).toMatchObject({
      to: [email],
      subject: "Ya teníamos tu postulación al Programa de Apadrinamiento",
    });
    // Greets the first application's name, never the one just typed.
    const body = renderToStaticMarkup(payload.react);
    expect(body).toContain("Camila");
    expect(body).not.toContain("Otra");
    // One a day per application, however often the form is sent.
    expect(options.idempotencyKey).toMatch(
      new RegExp(
        `^mentorship-application-repeated:${stored[0]!.id}:\\d{4}-\\d{2}-\\d{2}$`,
      ),
    );
  });

  it("lets the same email apply to another round", async () => {
    const first = await createCall();
    const second = await createCall();
    const email = `dos-rondas-${suffix()}@example.test`;

    await actions.submitMentorshipApplication(first, application({ email }));
    await actions.submitMentorshipApplication(second, application({ email }));

    expect(await applicationsFor(first)).toHaveLength(1);
    expect(await applicationsFor(second)).toHaveLength(1);
  });

  it("thanks a bot that fills the honeypot and stores nothing", async () => {
    const callId = await createCall();

    await expect(
      actions.submitMentorshipApplication(
        callId,
        application({ website: "https://spam.example" }),
      ),
    ).resolves.toEqual({ success: true });
    await runAfterTasks();

    expect(await applicationsFor(callId)).toEqual([]);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("re-checks the form on the server: age and every declaration", async () => {
    const callId = await createCall();
    const seventeen = new Date(Date.now() - 17 * 365 * DAY)
      .toISOString()
      .slice(0, 10);

    await expect(
      actions.submitMentorshipApplication(
        callId,
        application({ birthdate: seventeen }),
      ),
    ).resolves.toEqual({
      success: false,
      message: MENTORSHIP_COPY.underageTitle,
    });
    await expect(
      actions.submitMentorshipApplication(
        callId,
        application({ authorshipDeclaration: false }),
      ),
    ).resolves.toEqual({
      success: false,
      message: MENTORSHIP_COPY.commitmentRequired,
    });
    await expect(
      actions.submitMentorshipApplication(
        callId,
        application({ motivation: "a".repeat(1001) }),
      ),
    ).resolves.toEqual({ success: false, message: MENTORSHIP_COPY.tooLong });

    expect(await applicationsFor(callId)).toEqual([]);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("refuses a form that showed another version of the bases or the data note", async () => {
    const callId = await createCall();

    for (const stale of [
      { termsVersion: "2026-11-v0" },
      { privacyNoticeVersion: "2026-11-v0" },
      { termsVersion: undefined },
    ]) {
      await expect(
        actions.submitMentorshipApplication(callId, application(stale)),
      ).resolves.toEqual({
        success: false,
        message: MENTORSHIP_COPY.termsChanged,
      });
    }
    await runAfterTasks();

    expect(await applicationsFor(callId)).toEqual([]);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("answers an unknown round with an error", async () => {
    await expect(
      actions.submitMentorshipApplication(2_000_000_000, application()),
    ).resolves.toEqual({
      success: false,
      message: MENTORSHIP_COPY.genericError,
    });
    await expect(
      actions.submitMentorshipApplication(-1, application()),
    ).resolves.toEqual({
      success: false,
      message: MENTORSHIP_COPY.genericError,
    });
  });

  it("stops a flood from one network address", async () => {
    const callId = await createCall();
    const results = [];
    // The limit counts per clock hour: with the clock held, the 61 requests
    // cannot straddle the turn of one.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date() });
    try {
      for (let attempt = 0; attempt < 61; attempt += 1) {
        results.push(
          await actions.submitMentorshipApplication(
            callId,
            application({ website: "bot" }),
          ),
        );
      }
    } finally {
      vi.useRealTimers();
    }

    expect(results.slice(0, 60).every((result) => result.success)).toBe(true);
    expect(results[60]).toEqual({
      success: false,
      message: MENTORSHIP_COPY.tooManyRequests,
    });
  }, 30_000);

  it("keeps the email out of the log when sending fails", async () => {
    const callId = await createCall();
    const email = `falla-${suffix()}@example.test`;
    sendEmail.mockRejectedValue(new Error(`could not reach ${email}`));
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    try {
      await expect(
        actions.submitMentorshipApplication(callId, application({ email })),
      ).resolves.toEqual({ success: true });
      await runAfterTasks();

      expect(await applicationsFor(callId)).toHaveLength(1);
      expect(JSON.stringify(consoleError.mock.calls)).not.toContain(email);
    } finally {
      consoleError.mockRestore();
    }
  });

  it("refuses rows the database's own rules forbid", async () => {
    const callId = await createCall();
    const row = {
      callId,
      fullName: "Camila Rojas",
      email: "camila@example.test",
      phone: "+59170000000",
      birthdate: "2003-03-14",
      department: "Cochabamba",
      city: "Cochabamba",
      portfolioUrl: "https://instagram.com/camidibuja",
      artDescription: "a",
      productIdeas: "a",
      motivation: "a",
      weeklyHours: "4_6" as const,
      merchBudget: "yes" as const,
      referralSource: "other" as const,
      termsVersion: MENTORSHIP_TERMS_VERSION,
      privacyNoticeVersion: MENTORSHIP_PRIVACY_NOTICE_VERSION,
      consentedAt: new Date(),
    };
    const insert = (values: Partial<typeof row>) =>
      integrationDb!
        .insert(mentorshipApplications)
        .values({ ...row, ...values });

    await expect(insert({ email: "Camila@Example.test" })).rejects.toThrow();
    await expect(insert({ motivation: "a".repeat(1001) })).rejects.toThrow();
    await expect(insert({ artDescription: "a".repeat(501) })).rejects.toThrow();
    await expect(
      integrationDb!.insert(mentorshipCalls).values({
        title: "Sin cupos",
        places: 0,
        applicationsOpenAt: new Date(),
        applicationsCloseAt: new Date(Date.now() + DAY),
        resultsOn: "2027-01-08",
      }),
    ).rejects.toThrow();
  });
});
