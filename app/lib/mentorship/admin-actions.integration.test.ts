// @vitest-environment node

import { and, eq, gte, inArray, like } from "drizzle-orm";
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

import { NO_MENTORSHIP_LIST_FILTERS } from "@/app/lib/mentorship/admin-list-filters";
import { formatMentorshipIsoDate } from "@/app/lib/mentorship/format";
import { MENTORSHIP_RESULT_SUBJECTS } from "@/app/lib/mentorship/result-email-content";
import {
  MENTORSHIP_RESULT_CLAIM_STALE_MS,
  MENTORSHIP_RESULT_RETRY_WINDOW_MS,
  MENTORSHIP_REVIEW_COPY,
  type MentorshipCallInput,
} from "@/app/lib/mentorship/review";
import * as schema from "@/db/schema";
import {
  festivals,
  mentorshipApplicationNotes,
  mentorshipApplications,
  mentorshipCalls,
  mentorshipResultEmails,
  users,
} from "@/db/schema";

/**
 * The review of the Programa de Apadrinamiento against a real database, with
 * the signed-in profile and the feature flag switchable and Resend replaced:
 * status changes, internal notes, the round's setup and the result emails.
 */

type Role = "admin" | "festival_admin" | "user";
const viewer = vi.hoisted(() => ({
  id: 0,
  role: "admin" as Role | null,
}));
const flag = vi.hoisted(() => ({ enabled: true }));
const sendEmail = vi.hoisted(() => vi.fn());
const revalidatePath = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath }));
// Kept whole but for notFound: the write guard reads its unstable_rethrow.
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
// The real rule: only the "admin" role passes.
vi.mock("@/app/lib/users/helpers", () => ({
  requireAdmin: async () =>
    viewer.role === "admin" ? { id: viewer.id, role: viewer.role } : null,
}));
vi.mock("@/app/lib/feature_flags/helpers", () => ({
  isFeatureEnabled: async (key: string) =>
    key === "mentorship_program" && flag.enabled,
}));
vi.mock("@/app/vendors/resend", () => ({ sendEmail }));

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

type Actions = typeof import("@/app/lib/mentorship/admin-actions");
type Queries = typeof import("@/app/lib/mentorship/admin-queries");
let actions: Actions;
let queries: Queries;

const createdCalls: number[] = [];
const createdUsers: number[] = [];
const createdFestivals: number[] = [];
let ADMIN_ID = 0;
let OTHER_ADMIN_ID = 0;
const DAY = 24 * 60 * 60 * 1000;

/** yyyy-MM-dd, that many days from today: the fixtures outlive the calendar. */
function dayFromNow(days: number) {
  return new Date(Date.now() + days * DAY).toISOString().slice(0, 10);
}
/** After the results day, and far enough ahead never to be past. */
const RESULTS_ON = dayFromNow(20);
const CONFIRM_BY = dayFromNow(30);

const UNAUTHORIZED = {
  success: false,
  message: "No tenés permiso para ver las postulaciones.",
};
const NOT_FOUND = {
  success: false,
  message: "No encontramos esa postulación.",
};

function suffix() {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

async function createAdmin(displayName: string) {
  const [admin] = await integrationDb!
    .insert(users)
    .values({
      clerkId: `clerk-mentorship-admin-${suffix()}`,
      email: `mentorship-admin-${suffix()}@example.test`,
      displayName,
      role: "admin",
      status: "verified",
    })
    .returning({ id: users.id });
  createdUsers.push(admin!.id);
  return admin!.id;
}

/** A closed round, as one under review is. Inserted directly: no overlap rule. */
async function createCall(
  options: { places?: number; confirmBy?: string | null } = {},
): Promise<number> {
  const opensAt = new Date(Date.now() - 30 * DAY);
  const [call] = await integrationDb!
    .insert(mentorshipCalls)
    .values({
      title: `Apadrinamiento ${suffix()}`,
      places: options.places ?? 1,
      applicationsOpenAt: opensAt,
      applicationsCloseAt: new Date(opensAt.getTime() + 15 * DAY),
      resultsOn: RESULTS_ON,
      confirmBy:
        options.confirmBy === undefined ? CONFIRM_BY : options.confirmBy,
    })
    .returning({ id: mentorshipCalls.id });
  createdCalls.push(call!.id);
  return call!.id;
}

type ApplicationValues = typeof mentorshipApplications.$inferInsert;

async function createApplication(
  callId: number,
  overrides: Partial<ApplicationValues> = {},
): Promise<number> {
  const [application] = await integrationDb!
    .insert(mentorshipApplications)
    .values({
      callId,
      fullName: "Camila Rojas Vaca",
      artistName: null,
      email: `camila-${suffix()}@example.test`,
      phone: "+59170000000",
      birthdate: "2003-03-14",
      department: "Cochabamba",
      city: "Cochabamba",
      portfolioUrl: "https://instagram.com/camidibuja",
      socialLinks: [],
      artDescription: "Ilustración digital de animales y plantas.",
      productIdeas: "Stickers y prints.",
      motivation: "Nunca me animé a feriar.",
      salesExperience: null,
      weeklyHours: "4_6",
      merchBudget: "not_yet",
      referralSource: "instagram",
      termsVersion: "2026-12-v1",
      privacyNoticeVersion: "2026-12-v1",
      consentedAt: new Date(),
      ...overrides,
    })
    .returning({ id: mentorshipApplications.id });
  return application!.id;
}

async function applicationRow(applicationId: number) {
  const [row] = await integrationDb!
    .select()
    .from(mentorshipApplications)
    .where(eq(mentorshipApplications.id, applicationId));
  return row!;
}

function resultEmailRows(applicationId: number) {
  return integrationDb!
    .select()
    .from(mentorshipResultEmails)
    .where(eq(mentorshipResultEmails.applicationId, applicationId));
}

/** The addresses Resend was handed, in order. */
function recipients() {
  return sendEmail.mock.calls.map(([payload]) => payload.to[0] as string);
}

/**
 * Days for a round saved through the action, in a year no other test uses:
 * the action refuses dates that overlap another round's, and other suites
 * create rounds around today in this same database.
 */
function farFutureCall(overrides: Partial<MentorshipCallInput> = {}) {
  const year = 2200 + Math.floor(Math.random() * 6000);
  return {
    title: `${SUITE_TITLE_MARK} ${suffix()}`,
    places: "2",
    opensOn: `${year}-12-05`,
    closesOn: `${year}-12-20`,
    resultsOn: `${year + 1}-01-08`,
    confirmBy: "",
    targetFestivalId: "",
    ...overrides,
  } satisfies MentorshipCallInput;
}

/** In the title of the rounds this suite saves: what its cleanup may delete. */
const SUITE_TITLE_MARK = "[it-mentorship-admin-actions]";

type SendInput = Parameters<Actions["sendMentorshipResultEmails"]>[0];

/**
 * "Enviar resultados" as the page sends it: with the round's places and
 * deadline as the page read them, unless the test says what it showed.
 */
async function sendResults(
  input: Omit<SendInput, "reviewed"> & { reviewed?: SendInput["reviewed"] },
) {
  const [call] = await integrationDb!
    .select({
      places: mentorshipCalls.places,
      confirmBy: mentorshipCalls.confirmBy,
      resultsOn: mentorshipCalls.resultsOn,
    })
    .from(mentorshipCalls)
    .where(eq(mentorshipCalls.id, Number(input.callId)));
  return actions.sendMentorshipResultEmails({
    reviewed: call ?? { places: 1, confirmBy: null, resultsOn: RESULTS_ON },
    ...input,
  });
}

async function saveCall(input: MentorshipCallInput) {
  const result = await actions.saveMentorshipCall(input);
  if (result.success && result.callId) createdCalls.push(result.callId);
  return result;
}

describeDatabase("mentorship admin actions", () => {
  beforeAll(async () => {
    process.env.POSTGRES_URL = testDatabaseUrl;
    process.env.CLERK_SECRET_KEY ??= "sk_test_integration";
    process.env.RESEND_API_KEY ??= "integration-test";
    process.env.UPLOADTHING_TOKEN ??= "integration-test";

    actions = await import("@/app/lib/mentorship/admin-actions");
    queries = await import("@/app/lib/mentorship/admin-queries");

    const result = await pool!.query<{ table: string | null }>(
      "select to_regclass('public.mentorship_result_emails')::text as table",
    );
    if (!result.rows[0]?.table) {
      throw new Error(
        "TEST_DATABASE_URL is safe but unmigrated; apply Drizzle migrations first.",
      );
    }

    // Rounds a run of this suite that was cut short left behind: the action
    // refuses dates that overlap one. Only rounds carrying this suite's own
    // mark, whatever else the database holds.
    await integrationDb!
      .delete(mentorshipCalls)
      .where(
        and(
          like(mentorshipCalls.title, `${SUITE_TITLE_MARK}%`),
          gte(mentorshipCalls.applicationsOpenAt, new Date("2200-01-01")),
        ),
      );

    ADMIN_ID = await createAdmin("Andrea Admin");
    OTHER_ADMIN_ID = await createAdmin("Adrián Admin");
  }, 60_000);

  beforeEach(() => {
    viewer.id = ADMIN_ID;
    viewer.role = "admin";
    flag.enabled = true;
    sendEmail.mockReset();
    sendEmail.mockResolvedValue({ data: { id: "email" }, error: null });
    revalidatePath.mockReset();
  });

  afterEach(async () => {
    try {
      const callIds = createdCalls.splice(0);
      if (callIds.length > 0) {
        // Applications, notes and result emails go with their round (cascade).
        await integrationDb!
          .delete(mentorshipCalls)
          .where(inArray(mentorshipCalls.id, callIds));
      }
      const festivalIds = createdFestivals.splice(0);
      if (festivalIds.length > 0) {
        await integrationDb!
          .delete(festivals)
          .where(inArray(festivals.id, festivalIds));
      }
    } finally {
      // A test that failed before its own mockRestore, or a cleanup that
      // threw, must not leave console.error silenced for the next test.
      vi.restoreAllMocks();
    }
  });

  afterAll(async () => {
    try {
      if (createdUsers.length > 0) {
        await integrationDb!
          .delete(users)
          .where(inArray(users.id, createdUsers));
      }
    } finally {
      // Also when the cleanup fails, whose error still surfaces.
      await pool?.end();
    }
  });

  describe("access", () => {
    it.each([
      ["a festival admin", "festival_admin" as const, true],
      ["a participant", "user" as const, true],
      ["someone signed out", null, true],
      ["an admin while the flag is hidden from them", "admin" as const, false],
    ])(
      "refuses every action to %s and changes nothing",
      async (_name, role, flagEnabled) => {
        const callId = await createCall();
        const applicationId = await createApplication(callId, {
          status: "accepted",
        });
        const before = await applicationRow(applicationId);

        viewer.role = role;
        flag.enabled = flagEnabled;

        await expect(
          actions.updateMentorshipApplicationStatus({
            callId,
            applicationId,
            status: "rejected",
            expectedStatus: "accepted",
          }),
        ).resolves.toEqual(UNAUTHORIZED);
        await expect(
          actions.addMentorshipApplicationNote({
            callId,
            applicationId,
            body: "Nota",
          }),
        ).resolves.toEqual(UNAUTHORIZED);
        await expect(
          actions.saveMentorshipCall(farFutureCall({ callId })),
        ).resolves.toEqual(UNAUTHORIZED);
        await expect(
          actions.saveMentorshipCall(farFutureCall()),
        ).resolves.toEqual(UNAUTHORIZED);
        await expect(
          sendResults({
            callId,
            recipients: [{ applicationId, kind: "accepted" }],
          }),
        ).resolves.toEqual(UNAUTHORIZED);

        await expect(
          actions.resolveMentorshipResultEmail({
            callId,
            applicationId,
            kind: "accepted",
            claimedAt: new Date().toISOString(),
            delivered: true,
          }),
        ).resolves.toEqual(UNAUTHORIZED);

        expect(await applicationRow(applicationId)).toEqual(before);
        expect(sendEmail).not.toHaveBeenCalled();
        expect(await resultEmailRows(applicationId)).toEqual([]);
        expect(
          await integrationDb!
            .select()
            .from(mentorshipApplicationNotes)
            .where(eq(mentorshipApplicationNotes.applicationId, applicationId)),
        ).toEqual([]);
        expect(revalidatePath).not.toHaveBeenCalled();
      },
    );

    it("answers the review reads to nobody but an admin", async () => {
      const callId = await createCall();
      const applicationId = await createApplication(callId);

      viewer.role = "festival_admin";
      await expect(
        queries.fetchMentorshipApplicationReview(callId, applicationId),
      ).rejects.toThrow("No tenés permiso");
      await expect(
        queries.fetchMentorshipResultEmailRows(callId),
      ).rejects.toThrow("No tenés permiso");
      await expect(queries.fetchMentorshipFestivalOptions()).rejects.toThrow(
        "No tenés permiso",
      );
    });
  });

  describe("status", () => {
    it("changes the status and records who did it and when", async () => {
      const callId = await createCall();
      const applicationId = await createApplication(callId);
      const startedAt = Date.now();

      await expect(
        actions.updateMentorshipApplicationStatus({
          callId,
          applicationId,
          status: "shortlisted",
          expectedStatus: "pending",
        }),
      ).resolves.toEqual({
        success: true,
        message: "Estado actualizado: Preseleccionada.",
      });

      const row = await applicationRow(applicationId);
      expect(row.status).toBe("shortlisted");
      expect(row.reviewedByUserId).toBe(ADMIN_ID);
      expect(row.reviewedAt!.getTime()).toBeGreaterThanOrEqual(
        startedAt - 1000,
      );
      expect(row.reviewedAt!.getTime()).toBeLessThanOrEqual(Date.now() + 1000);

      const review = await queries.fetchMentorshipApplicationReview(
        callId,
        applicationId,
      );
      expect(review?.reviewerName).toBe("Andrea Admin");
    });

    it("never sends an email, whatever the status", async () => {
      const callId = await createCall({ places: 3 });
      const applicationId = await createApplication(callId);

      let current = "pending";
      for (const status of [
        "shortlisted",
        "accepted",
        "waitlist",
        "rejected",
        "pending",
      ] as const) {
        const result = await actions.updateMentorshipApplicationStatus({
          callId,
          applicationId,
          status,
          expectedStatus: current as typeof status,
        });
        expect(result.success).toBe(true);
        current = status;
      }

      expect(sendEmail).not.toHaveBeenCalled();
      expect(await resultEmailRows(applicationId)).toEqual([]);
      expect((await applicationRow(applicationId)).status).toBe("pending");
    });

    it("records the last admin when another one changes it again", async () => {
      const callId = await createCall();
      const applicationId = await createApplication(callId);
      await actions.updateMentorshipApplicationStatus({
        callId,
        applicationId,
        status: "shortlisted",
        expectedStatus: "pending",
      });

      viewer.id = OTHER_ADMIN_ID;
      await actions.updateMentorshipApplicationStatus({
        callId,
        applicationId,
        status: "rejected",
        expectedStatus: "shortlisted",
      });

      expect((await applicationRow(applicationId)).reviewedByUserId).toBe(
        OTHER_ADMIN_ID,
      );
    });

    it("is what the list's counts and status filter then show", async () => {
      const callId = await createCall({ places: 2 });
      const first = await createApplication(callId);
      const second = await createApplication(callId);
      await createApplication(callId);

      await actions.updateMentorshipApplicationStatus({
        callId,
        applicationId: first,
        status: "accepted",
        expectedStatus: "pending",
      });
      await actions.updateMentorshipApplicationStatus({
        callId,
        applicationId: second,
        status: "waitlist",
        expectedStatus: "pending",
      });

      const call = await queries.fetchMentorshipAdminCall(callId);
      expect(call?.statusTotals).toEqual({
        all: 3,
        pending: 1,
        shortlisted: 0,
        accepted: 1,
        waitlist: 1,
        rejected: 0,
      });

      const page = await queries.fetchMentorshipApplicationsPage(callId, {
        ...NO_MENTORSHIP_LIST_FILTERS,
        status: "waitlist",
      });
      expect(page.items.map((item) => item.id)).toEqual([second]);
      expect(page.counts.accepted).toBe(1);
    });

    it("refuses a change from a screen that shows an older status", async () => {
      const callId = await createCall();
      const applicationId = await createApplication(callId, {
        status: "rejected",
      });

      await expect(
        actions.updateMentorshipApplicationStatus({
          callId,
          applicationId,
          status: "shortlisted",
          expectedStatus: "pending",
        }),
      ).resolves.toEqual({
        success: false,
        message: MENTORSHIP_REVIEW_COPY.staleStatus,
      });
      const row = await applicationRow(applicationId);
      expect(row.status).toBe("rejected");
      expect(row.reviewedByUserId).toBeNull();
    });

    it("finds nothing under another round's address", async () => {
      const callId = await createCall();
      const otherCallId = await createCall();
      const applicationId = await createApplication(callId);

      await expect(
        actions.updateMentorshipApplicationStatus({
          callId: otherCallId,
          applicationId,
          status: "accepted",
          expectedStatus: "pending",
        }),
      ).resolves.toEqual(NOT_FOUND);
      expect((await applicationRow(applicationId)).status).toBe("pending");
    });

    it("refuses a status that does not exist", async () => {
      const callId = await createCall();
      const applicationId = await createApplication(callId);

      const result = await actions.updateMentorshipApplicationStatus({
        callId,
        applicationId,
        status: "confirmed" as never,
        expectedStatus: "pending",
      });
      expect(result.success).toBe(false);
      expect((await applicationRow(applicationId)).status).toBe("pending");
    });

    it("does not accept past the round's places without a confirmation", async () => {
      const callId = await createCall({ places: 1 });
      await createApplication(callId, { status: "accepted" });
      const applicationId = await createApplication(callId);

      const first = await actions.updateMentorshipApplicationStatus({
        callId,
        applicationId,
        status: "accepted",
        expectedStatus: "pending",
      });
      expect(first).toEqual({
        success: false,
        message: "Confirmá el cambio para guardarlo.",
        warnings: [
          "La convocatoria tiene 1 cupo y ya hay 1 postulación aceptada. Con esta serían 2.",
        ],
      });
      const untouched = await applicationRow(applicationId);
      expect(untouched.status).toBe("pending");
      expect(untouched.reviewedAt).toBeNull();

      await expect(
        actions.updateMentorshipApplicationStatus({
          callId,
          applicationId,
          status: "accepted",
          expectedStatus: "pending",
          confirmedWarnings: (first as { warnings: string[] }).warnings,
        }),
      ).resolves.toMatchObject({ success: true });
      expect((await applicationRow(applicationId)).status).toBe("accepted");
    });

    it("asks again when the warnings changed since they were confirmed", async () => {
      const callId = await createCall({ places: 1 });
      await createApplication(callId, { status: "accepted" });
      const applicationId = await createApplication(callId);
      const change = (confirmedWarnings?: string[]) =>
        actions.updateMentorshipApplicationStatus({
          callId,
          applicationId,
          status: "accepted",
          expectedStatus: "pending",
          confirmedWarnings,
        });
      const first = (await change()) as { warnings: string[] };

      // Someone else accepts another application while the dialog is open.
      await createApplication(callId, { status: "accepted" });

      const second = await change(first.warnings);
      expect(second).toEqual({
        success: false,
        message: MENTORSHIP_REVIEW_COPY.confirmChange,
        warnings: [
          "La convocatoria tiene 1 cupo y ya hay 2 postulaciones aceptadas. Con esta serían 3.",
        ],
      });
      expect((await applicationRow(applicationId)).status).toBe("pending");
    });

    it("counts two admins accepting at once one after the other", async () => {
      const callId = await createCall({ places: 1 });
      const first = await createApplication(callId);
      const second = await createApplication(callId);

      const results = await Promise.all(
        [first, second].map((applicationId) =>
          actions.updateMentorshipApplicationStatus({
            callId,
            applicationId,
            status: "accepted",
            expectedStatus: "pending",
          }),
        ),
      );

      expect(results.filter((result) => result.success)).toHaveLength(1);
      expect(
        results.filter((result) => !result.success && result.warnings),
      ).toHaveLength(1);
      const call = await queries.fetchMentorshipAdminCall(callId);
      expect(call?.statusTotals.accepted).toBe(1);
    });

    it("asks before moving someone who was already sent their result", async () => {
      const callId = await createCall();
      const applicationId = await createApplication(callId, {
        status: "rejected",
      });
      await sendResults({
        callId,
        recipients: [{ applicationId, kind: "rejected" }],
      });

      const result = await actions.updateMentorshipApplicationStatus({
        callId,
        applicationId,
        status: "shortlisted",
        expectedStatus: "rejected",
      });
      expect(result).toMatchObject({
        success: false,
        warnings: [expect.stringContaining("«Esta vez no quedaste»")],
      });
      expect((await applicationRow(applicationId)).status).toBe("rejected");
    });
  });

  describe("status and the result emails", () => {
    it("asks before moving a selectee back to the waiting list, whatever an older email said", async () => {
      const callId = await createCall();
      const applicationId = await createApplication(callId, {
        status: "accepted",
      });
      const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
      const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
      await integrationDb!.insert(mentorshipResultEmails).values([
        { applicationId, kind: "waitlist", sentAt: twoHoursAgo, places: 1 },
        { applicationId, kind: "accepted", sentAt: hourAgo },
      ]);

      const first = await actions.updateMentorshipApplicationStatus({
        callId,
        applicationId,
        status: "waitlist",
        expectedStatus: "accepted",
      });
      expect(first).toMatchObject({
        success: false,
        warnings: [expect.stringContaining("«Quedaste en el programa»")],
      });
      expect((await applicationRow(applicationId)).status).toBe("accepted");

      await expect(
        actions.updateMentorshipApplicationStatus({
          callId,
          applicationId,
          status: "waitlist",
          expectedStatus: "accepted",
          confirmedWarnings: first.success ? null : first.warnings,
        }),
      ).resolves.toMatchObject({ success: true });

      // Back on the list, they are not shown as holding their result, and
      // the waiting-list email they once got is not sent again.
      const [row] = await queries.fetchMentorshipResultEmailRows(callId);
      expect(row?.plan).toMatchObject({ group: "changed", told: "accepted" });
      await expect(
        sendResults({
          callId,
          recipients: [{ applicationId, kind: "waitlist" }],
        }),
      ).resolves.toMatchObject({ outcomes: [{ outcome: "skipped" }] });
      expect(sendEmail).not.toHaveBeenCalled();

      // Given the place again, the last email already says so.
      await expect(
        actions.updateMentorshipApplicationStatus({
          callId,
          applicationId,
          status: "accepted",
          expectedStatus: "waitlist",
        }),
      ).resolves.toMatchObject({ success: true });
    });

    it("does not let a status change slip under a result email that is leaving", async () => {
      const callId = await createCall();
      const applicationId = await createApplication(callId, {
        status: "accepted",
      });
      const reject = (confirmedWarnings?: string[]) =>
        actions.updateMentorshipApplicationStatus({
          callId,
          applicationId,
          status: "rejected",
          expectedStatus: "accepted",
          confirmedWarnings,
        });

      // The claim is committed and the email is on its way to Resend when
      // another admin rejects the application.
      let during: Awaited<ReturnType<typeof reject>> | undefined;
      sendEmail.mockImplementationOnce(async () => {
        during = await reject();
        return { data: { id: "email" }, error: null };
      });
      await expect(
        sendResults({
          callId,
          recipients: [{ applicationId, kind: "accepted" }],
        }),
      ).resolves.toMatchObject({ outcomes: [{ outcome: "sent" }] });

      expect(during).toEqual({
        success: false,
        message: MENTORSHIP_REVIEW_COPY.statusWhileSending,
      });
      expect((await applicationRow(applicationId)).status).toBe("accepted");

      // Once the email is recorded, the change is the usual one: it says
      // what the person was told, and saves once that is confirmed.
      const after = await reject();
      expect(after).toMatchObject({
        success: false,
        warnings: [expect.stringContaining("«Quedaste en el programa»")],
      });
      await expect(
        reject(after.success ? undefined : after.warnings),
      ).resolves.toMatchObject({ success: true });
    });
  });

  describe("notes", () => {
    it("keeps one row per note, signed, oldest first", async () => {
      const callId = await createCall();
      const applicationId = await createApplication(callId);

      await expect(
        actions.addMentorshipApplicationNote({
          callId,
          applicationId,
          body: "  Buen manejo del color.  ",
        }),
      ).resolves.toEqual({ success: true, message: "Nota guardada." });
      viewer.id = OTHER_ADMIN_ID;
      await actions.addMentorshipApplicationNote({
        callId,
        applicationId,
        body: "La entrevisto el lunes.",
      });

      const review = await queries.fetchMentorshipApplicationReview(
        callId,
        applicationId,
      );
      expect(review?.notes.map((note) => [note.authorName, note.body])).toEqual(
        [
          ["Andrea Admin", "Buen manejo del color."],
          ["Adrián Admin", "La entrevisto el lunes."],
        ],
      );
      expect(review?.notes[0]?.createdAt).toBeInstanceOf(Date);
    });

    it("does not touch the application or send anything", async () => {
      const callId = await createCall();
      const applicationId = await createApplication(callId);
      const before = await applicationRow(applicationId);

      await actions.addMentorshipApplicationNote({
        callId,
        applicationId,
        body: "Nota",
      });

      expect(await applicationRow(applicationId)).toEqual(before);
      expect(sendEmail).not.toHaveBeenCalled();
    });

    it("refuses an empty note and one under another round's address", async () => {
      const callId = await createCall();
      const otherCallId = await createCall();
      const applicationId = await createApplication(callId);

      await expect(
        actions.addMentorshipApplicationNote({
          callId,
          applicationId,
          body: "   ",
        }),
      ).resolves.toEqual({
        success: false,
        message: MENTORSHIP_REVIEW_COPY.noteRequired,
      });
      await expect(
        actions.addMentorshipApplicationNote({
          callId: otherCallId,
          applicationId,
          body: "Nota",
        }),
      ).resolves.toEqual(NOT_FOUND);

      const review = await queries.fetchMentorshipApplicationReview(
        callId,
        applicationId,
      );
      expect(review?.notes).toEqual([]);
      await expect(
        queries.fetchMentorshipApplicationReview(otherCallId, applicationId),
      ).resolves.toBeNull();
    });
  });

  describe("round setup", () => {
    it("creates a round on La Paz's days, as the first one was stored", async () => {
      const input = farFutureCall({ places: "3" });
      const result = await saveCall(input);
      expect(result).toMatchObject({
        success: true,
        message: "Convocatoria creada.",
      });

      const [row] = await integrationDb!
        .select()
        .from(mentorshipCalls)
        .where(eq(mentorshipCalls.id, (result as { callId: number }).callId));
      expect(row).toMatchObject({
        title: input.title,
        places: 3,
        resultsOn: input.resultsOn,
        confirmBy: null,
        targetFestivalId: null,
      });
      // 00:00 and 23:59:59.999 in La Paz, which is UTC−4 all year.
      expect(row!.applicationsOpenAt.toISOString()).toBe(
        `${input.opensOn}T04:00:00.000Z`,
      );
      const year = Number(input.closesOn.slice(0, 4));
      expect(row!.applicationsCloseAt.toISOString()).toBe(
        `${year}-12-21T03:59:59.999Z`,
      );
    });

    it("stores the confirmation deadline and the target festival", async () => {
      const [festival] = await integrationDb!
        .insert(festivals)
        .values({ name: `Festival ${suffix()}` })
        .returning({ id: festivals.id });
      createdFestivals.push(festival!.id);
      const input = farFutureCall();
      const year = Number(input.resultsOn.slice(0, 4));

      const result = await saveCall({
        ...input,
        confirmBy: `${year}-01-15`,
        targetFestivalId: festival!.id,
      });
      expect(result.success).toBe(true);

      const call = await queries.fetchMentorshipAdminCall(
        (result as { callId: number }).callId,
      );
      expect(call).toMatchObject({
        confirmBy: `${year}-01-15`,
        targetFestivalId: festival!.id,
      });
      expect(call?.festivalName).toMatch(/^Festival /);
    });

    it.each([
      [{ places: "0" }, "Tiene que haber al menos 1 cupo."],
      [
        { closesOn: "2199-01-01" },
        "El cierre no puede ser anterior a la apertura.",
      ],
      [{ title: " " }, "Escribí el título de la convocatoria."],
    ])("refuses %j", async (overrides, message) => {
      await expect(saveCall(farFutureCall(overrides))).resolves.toEqual({
        success: false,
        message,
      });
    });

    it("refuses a festival that does not exist", async () => {
      await expect(
        saveCall(farFutureCall({ targetFestivalId: 2_000_000_000 })),
      ).resolves.toEqual({
        success: false,
        message: "No encontramos ese festival. Actualizá la página.",
      });
    });

    it("refuses dates that overlap another round's", async () => {
      const first = farFutureCall();
      expect((await saveCall(first)).success).toBe(true);

      const year = first.opensOn.slice(0, 4);
      const result = await saveCall(
        farFutureCall({
          opensOn: `${year}-12-20`,
          closesOn: `${year}-12-28`,
          resultsOn: first.resultsOn,
        }),
      );
      expect(result).toEqual({
        success: false,
        message: `Esas fechas se superponen con las de «${first.title}». Solo una convocatoria puede recibir postulaciones a la vez.`,
      });
    });

    it("edits a round without tripping over its own dates", async () => {
      const input = farFutureCall();
      const created = await saveCall(input);
      const callId = (created as { callId: number }).callId;

      await expect(
        actions.saveMentorshipCall({
          ...input,
          callId,
          title: "Programa de Apadrinamiento, segunda convocatoria",
          places: "4",
        }),
      ).resolves.toEqual({
        success: true,
        callId,
        message: "Convocatoria guardada.",
      });

      const call = await queries.fetchMentorshipAdminCall(callId);
      expect(call).toMatchObject({
        title: "Programa de Apadrinamiento, segunda convocatoria",
        places: 4,
      });
    });

    it("keeps the instants of a round whose dates the edit did not change", async () => {
      const callId = await createCall();
      const [before] = await integrationDb!
        .select()
        .from(mentorshipCalls)
        .where(eq(mentorshipCalls.id, callId));
      const laPazDay = (date: Date) =>
        new Date(date.getTime() - 4 * 60 * 60 * 1000)
          .toISOString()
          .slice(0, 10);

      const result = await actions.saveMentorshipCall({
        callId,
        title: "Otro título",
        places: 1,
        opensOn: laPazDay(before!.applicationsOpenAt),
        closesOn: laPazDay(before!.applicationsCloseAt),
        // Valid against the round's own dates, whatever today is.
        resultsOn: RESULTS_ON,
        confirmBy: CONFIRM_BY,
        targetFestivalId: null,
      });
      expect(result.success).toBe(true);

      const [after] = await integrationDb!
        .select()
        .from(mentorshipCalls)
        .where(eq(mentorshipCalls.id, callId));
      expect(after!.title).toBe("Otro título");
      expect(after!.applicationsOpenAt).toEqual(before!.applicationsOpenAt);
      expect(after!.applicationsCloseAt).toEqual(before!.applicationsCloseAt);
    });

    it("asks before changing the dates of a round people applied to, and keeps their applications", async () => {
      const input = farFutureCall();
      const created = await saveCall(input);
      const callId = (created as { callId: number }).callId;
      const year = Number(input.opensOn.slice(0, 4));
      const applicationId = await createApplication(callId, {
        createdAt: new Date(`${year}-12-06T15:00:00.000Z`),
      });

      const edit = {
        ...input,
        callId,
        opensOn: `${year}-12-10`,
        resultsOn: `${year + 1}-01-20`,
      };
      const first = await actions.saveMentorshipCall(edit);
      expect(first).toMatchObject({
        success: false,
        message: "Confirmá el cambio para guardarlo.",
      });
      expect((first as { warnings: string[] }).warnings).toEqual([
        expect.stringContaining(
          "la fecha de resultados que tenía la convocatoria",
        ),
        "1 postulación ya recibida queda fuera de las nuevas fechas. Se conserva y se puede revisar igual.",
      ]);
      const unchanged = await queries.fetchMentorshipAdminCall(callId);
      expect(unchanged?.resultsOn).toBe(input.resultsOn);

      // Confirming something else than what applies saves nothing.
      await expect(
        actions.saveMentorshipCall({
          ...edit,
          confirmedWarnings: ["Otra advertencia"],
        }),
      ).resolves.toMatchObject({ success: false, warnings: expect.any(Array) });
      await expect(
        actions.saveMentorshipCall({
          ...edit,
          confirmedWarnings: (first as { warnings: string[] }).warnings,
        }),
      ).resolves.toMatchObject({ success: true });
      const saved = await queries.fetchMentorshipAdminCall(callId);
      expect(saved?.resultsOn).toBe(`${year + 1}-01-20`);
      expect(saved?.statusTotals.all).toBe(1);
      expect((await applicationRow(applicationId)).status).toBe("pending");
      expect(sendEmail).not.toHaveBeenCalled();
    });

    it("answers a round that does not exist", async () => {
      await expect(
        actions.saveMentorshipCall(farFutureCall({ callId: 2_000_000_000 })),
      ).resolves.toEqual({
        success: false,
        message: MENTORSHIP_REVIEW_COPY.callNotFound,
      });
    });
  });

  describe("result emails", () => {
    /** One application per status, and the recipients a review would list. */
    async function reviewedRound(options: { places?: number } = {}) {
      const callId = await createCall({ places: options.places ?? 1 });
      const ids = {
        accepted: await createApplication(callId, {
          status: "accepted",
          fullName: "Ana Aceptada",
        }),
        waitlist: await createApplication(callId, {
          status: "waitlist",
          fullName: "Wara Espera",
        }),
        rejected: await createApplication(callId, {
          status: "rejected",
          fullName: "Rita Rechazada",
        }),
        pending: await createApplication(callId, {
          fullName: "Pedro Pendiente",
        }),
        shortlisted: await createApplication(callId, {
          status: "shortlisted",
          fullName: "Paula Preseleccionada",
        }),
      };
      const recipients = [
        { applicationId: ids.accepted, kind: "accepted" as const },
        { applicationId: ids.waitlist, kind: "waitlist" as const },
        { applicationId: ids.rejected, kind: "rejected" as const },
      ];
      return { callId, ids, recipients };
    }

    it("lists who is owed which email, and surfaces who is undecided", async () => {
      const { callId, ids } = await reviewedRound();

      const rows = await queries.fetchMentorshipResultEmailRows(callId);
      const plans = Object.fromEntries(
        rows.map((row) => [row.applicationId, row.plan]),
      );
      expect(plans[ids.accepted]).toEqual({
        group: "send",
        kind: "accepted",
        after: null,
      });
      expect(plans[ids.waitlist]).toMatchObject({
        group: "send",
        kind: "waitlist",
      });
      expect(plans[ids.rejected]).toMatchObject({
        group: "send",
        kind: "rejected",
      });
      expect(plans[ids.pending]).toEqual({ group: "undecided" });
      expect(plans[ids.shortlisted]).toEqual({ group: "undecided" });
      // By name, so the admin finds people.
      expect(rows.map((row) => row.fullName)).toEqual([
        "Ana Aceptada",
        "Paula Preseleccionada",
        "Pedro Pendiente",
        "Rita Rechazada",
        "Wara Espera",
      ]);
    });

    it("sends each decided application its own email and records it", async () => {
      const { callId, ids, recipients: reviewed } = await reviewedRound();
      const startedAt = Date.now();

      const result = await sendResults({
        callId,
        recipients: reviewed,
      });
      expect(result).toEqual({
        success: true,
        outcomes: [
          { applicationId: ids.accepted, outcome: "sent" },
          { applicationId: ids.waitlist, outcome: "sent" },
          { applicationId: ids.rejected, outcome: "sent" },
        ],
      });

      expect(sendEmail).toHaveBeenCalledTimes(3);
      const sent = Object.fromEntries(
        await Promise.all(
          (["accepted", "waitlist", "rejected"] as const).map(async (kind) => {
            const row = await applicationRow(ids[kind]);
            const call = sendEmail.mock.calls.find(
              ([payload]) => payload.to[0] === row.email,
            )!;
            return [kind, call] as const;
          }),
        ),
      );
      for (const kind of ["accepted", "waitlist", "rejected"] as const) {
        const [payload, options] = sent[kind]!;
        expect(payload.subject).toBe(MENTORSHIP_RESULT_SUBJECTS[kind]);
        expect(payload.to).toHaveLength(1);
        // The application, the kind and when it was first attempted.
        expect(options).toEqual({
          idempotencyKey: expect.stringMatching(
            new RegExp(`^mentorship-result:${ids[kind]}:${kind}:\\d+$`),
          ),
        });
      }

      const selected = renderToStaticMarkup(sent.accepted![0].react);
      expect(selected).toContain("Hola, Ana.");
      expect(selected).toContain(formatMentorshipIsoDate(CONFIRM_BY));
      expect(selected).toContain("respondé a este correo");
      const notSelected = renderToStaticMarkup(sent.rejected![0].react);
      expect(notSelected).toContain("teníamos 1 cupo");
      expect(notSelected).not.toContain("cupos");

      for (const kind of ["accepted", "waitlist", "rejected"] as const) {
        const records = await resultEmailRows(ids[kind]);
        expect(records).toHaveLength(1);
        expect(records[0]).toMatchObject({ kind, sentByUserId: ADMIN_ID });
        expect(records[0]!.sentAt!.getTime()).toBeGreaterThanOrEqual(
          startedAt - 1000,
        );
      }

      const review = await queries.fetchMentorshipApplicationReview(
        callId,
        ids.waitlist,
      );
      expect(review?.resultEmails).toEqual([
        {
          kind: "waitlist",
          sentAt: expect.any(Date),
          sentByName: "Andrea Admin",
        },
      ]);
    });

    it("words the places in the plural for a round with several", async () => {
      const { callId, ids } = await reviewedRound({ places: 2 });

      await sendResults({
        callId,
        recipients: [{ applicationId: ids.waitlist, kind: "waitlist" }],
      });

      const markup = renderToStaticMarkup(sendEmail.mock.calls[0]![0].react);
      expect(markup).toContain("teníamos 2 cupos");
      expect(markup).toContain(
        "Si una persona seleccionada no puede participar",
      );
    });

    it("never emails an application still pending or shortlisted, even when asked to", async () => {
      const { callId, ids } = await reviewedRound();

      const result = await sendResults({
        callId,
        recipients: [
          { applicationId: ids.pending, kind: "rejected" },
          { applicationId: ids.shortlisted, kind: "accepted" },
        ],
      });

      expect(result).toEqual({
        success: true,
        outcomes: [
          { applicationId: ids.pending, outcome: "skipped" },
          { applicationId: ids.shortlisted, outcome: "skipped" },
        ],
      });
      expect(sendEmail).not.toHaveBeenCalled();
      expect(await resultEmailRows(ids.pending)).toEqual([]);
      expect(await resultEmailRows(ids.shortlisted)).toEqual([]);
    });

    it("sends nobody the same result twice", async () => {
      const { callId, ids, recipients: reviewed } = await reviewedRound();
      await sendResults({
        callId,
        recipients: reviewed,
      });
      sendEmail.mockClear();

      const again = await sendResults({
        callId,
        recipients: reviewed,
      });

      expect(again).toEqual({
        success: true,
        outcomes: reviewed.map(({ applicationId }) => ({
          applicationId,
          outcome: "skipped",
        })),
      });
      expect(sendEmail).not.toHaveBeenCalled();
      expect(await resultEmailRows(ids.accepted)).toHaveLength(1);

      const rows = await queries.fetchMentorshipResultEmailRows(callId);
      const accepted = rows.find((row) => row.applicationId === ids.accepted);
      expect(accepted?.plan).toMatchObject({ group: "sent", kind: "accepted" });
      expect(accepted?.sent).toEqual([
        {
          kind: "accepted",
          sentAt: expect.any(Date),
          sentByName: "Andrea Admin",
        },
      ]);
    });

    it("sends two requests at once only one email each", async () => {
      const { callId, recipients: reviewed } = await reviewedRound();

      const results = await Promise.all([
        sendResults({ callId, recipients: reviewed }),
        sendResults({ callId, recipients: reviewed }),
      ]);

      expect(results.every((result) => result.success)).toBe(true);
      expect(sendEmail).toHaveBeenCalledTimes(3);
      expect(new Set(recipients()).size).toBe(3);
    });

    it("after a partial failure, a retry sends only what is missing", async () => {
      const { callId, ids, recipients: reviewed } = await reviewedRound();
      const waitlistEmail = (await applicationRow(ids.waitlist)).email;
      sendEmail.mockImplementation(async (payload: { to: string[] }) =>
        payload.to[0] === waitlistEmail
          ? {
              data: null,
              // A refusal: Resend took nothing.
              error: {
                name: "validation_error",
                message: "boom",
                statusCode: 422,
              },
            }
          : { data: { id: "email" }, error: null },
      );
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => undefined);

      const first = await sendResults({
        callId,
        recipients: reviewed,
      });
      expect(first).toEqual({
        success: true,
        outcomes: [
          { applicationId: ids.accepted, outcome: "sent" },
          { applicationId: ids.waitlist, outcome: "failed" },
          { applicationId: ids.rejected, outcome: "sent" },
        ],
      });
      // The failure is logged by id and kind of error, never by address.
      expect(JSON.stringify(consoleError.mock.calls)).not.toContain(
        waitlistEmail,
      );
      consoleError.mockRestore();
      expect(await resultEmailRows(ids.waitlist)).toEqual([]);

      const rows = await queries.fetchMentorshipResultEmailRows(callId);
      expect(
        rows.find((row) => row.applicationId === ids.waitlist)?.plan,
      ).toMatchObject({ group: "send", kind: "waitlist" });

      sendEmail.mockReset();
      sendEmail.mockResolvedValue({ data: { id: "email" }, error: null });
      const retry = await sendResults({
        callId,
        recipients: reviewed,
      });
      expect(retry).toEqual({
        success: true,
        outcomes: [
          { applicationId: ids.accepted, outcome: "skipped" },
          { applicationId: ids.waitlist, outcome: "sent" },
          { applicationId: ids.rejected, outcome: "skipped" },
        ],
      });
      expect(recipients()).toEqual([waitlistEmail]);
    });

    it("keeps the claim of a send whose outcome is unknown, and retries it under the same key", async () => {
      const { callId, ids } = await reviewedRound();
      // A timeout: Resend may or may not have taken the email.
      sendEmail.mockRejectedValueOnce(new Error("Resend request timed out"));
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => undefined);
      const send = () =>
        sendResults({
          callId,
          recipients: [{ applicationId: ids.rejected, kind: "rejected" }],
        });

      // Not "failed": nobody knows whether it went out.
      await expect(send()).resolves.toEqual({
        success: true,
        outcomes: [{ applicationId: ids.rejected, outcome: "unconfirmed" }],
      });
      consoleError.mockRestore();
      const [claim] = await resultEmailRows(ids.rejected);
      expect(claim).toMatchObject({
        kind: "rejected",
        sentAt: null,
        places: 1,
      });

      // Right away it counts as in flight: nothing is sent on top of it.
      await expect(send()).resolves.toMatchObject({
        outcomes: [{ outcome: "skipped" }],
      });
      expect(sendEmail).toHaveBeenCalledTimes(1);

      // Later, inside Resend's window, the same email goes under the same key.
      // Only the claim ages: the first attempt's time is what the key holds.
      await integrationDb!
        .update(mentorshipResultEmails)
        .set({ claimedAt: new Date(Date.now() - 60 * 60 * 1000) })
        .where(eq(mentorshipResultEmails.id, claim!.id));
      await expect(send()).resolves.toMatchObject({
        outcomes: [{ outcome: "sent" }],
      });
      // The same row: the first attempt's time is kept, never restarted.
      const [finished] = await resultEmailRows(ids.rejected);
      expect(finished!.id).toBe(claim!.id);
      expect(finished!.firstAttemptAt).toEqual(claim!.firstAttemptAt);
      expect(finished!.sentAt).not.toBeNull();
      const keys = sendEmail.mock.calls.map(
        ([, options]) => options.idempotencyKey as string,
      );
      expect(keys).toHaveLength(2);
      expect(keys[1]).toBe(keys[0]);
    });

    it("does not retry an unconfirmed send past Resend's window until an admin settles it", async () => {
      const { callId, ids } = await reviewedRound();
      const old = new Date(
        Date.now() - MENTORSHIP_RESULT_RETRY_WINDOW_MS - 60 * 60 * 1000,
      );
      const stuck = async () => {
        await integrationDb!.insert(mentorshipResultEmails).values({
          applicationId: ids.rejected,
          kind: "rejected",
          claimedAt: old,
          firstAttemptAt: old,
          places: 1,
        });
      };
      const resolve = (delivered: boolean, claimedAt: Date = old) =>
        actions.resolveMentorshipResultEmail({
          callId,
          applicationId: ids.rejected,
          kind: "rejected",
          claimedAt: claimedAt.toISOString(),
          delivered,
        });
      const planOf = async () =>
        (await queries.fetchMentorshipResultEmailRows(callId)).find(
          (row) => row.applicationId === ids.rejected,
        )?.plan;
      const send = () =>
        sendResults({
          callId,
          recipients: [{ applicationId: ids.rejected, kind: "rejected" }],
        });

      await stuck();
      expect(await planOf()).toMatchObject({
        group: "unresolved",
        kind: "rejected",
      });
      await expect(send()).resolves.toMatchObject({
        outcomes: [{ outcome: "skipped" }],
      });
      expect(sendEmail).not.toHaveBeenCalled();

      // An answer about another attempt settles nothing.
      await expect(
        resolve(true, new Date(old.getTime() - 60_000)),
      ).resolves.toMatchObject({ success: false });
      expect(await planOf()).toMatchObject({ group: "unresolved" });

      // It did arrive: recorded as sent when it was attempted, never resent.
      await expect(resolve(true)).resolves.toMatchObject({ success: true });
      expect(await planOf()).toMatchObject({ group: "sent", kind: "rejected" });
      expect((await resultEmailRows(ids.rejected))[0]!.sentAt).toEqual(old);
      await expect(send()).resolves.toMatchObject({
        outcomes: [{ outcome: "skipped" }],
      });
      expect(sendEmail).not.toHaveBeenCalled();

      // Settling it twice is refused.
      await expect(resolve(false)).resolves.toMatchObject({ success: false });

      // It did not arrive: the attempt is forgotten and the email is owed.
      await integrationDb!
        .delete(mentorshipResultEmails)
        .where(eq(mentorshipResultEmails.applicationId, ids.rejected));
      await stuck();
      await expect(resolve(false)).resolves.toMatchObject({ success: true });
      expect(await planOf()).toMatchObject({ group: "send", kind: "rejected" });
      await expect(send()).resolves.toMatchObject({
        outcomes: [{ outcome: "sent" }],
      });
      // A send that starts over does not reuse the abandoned attempt's key:
      // under it Resend would answer with that request instead of sending.
      expect(sendEmail.mock.calls[0]![1].idempotencyKey).not.toBe(
        `mentorship-result:${ids.rejected}:rejected:${old.getTime()}`,
      );
    });

    it("keeps the claim when Resend answers with a server error: it may have taken the email", async () => {
      const { callId, ids } = await reviewedRound();
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => undefined);
      sendEmail.mockResolvedValueOnce({
        data: null,
        error: {
          name: "internal_server_error",
          message: "boom",
          statusCode: 500,
        },
      });

      await expect(
        sendResults({
          callId,
          recipients: [{ applicationId: ids.rejected, kind: "rejected" }],
        }),
      ).resolves.toMatchObject({ outcomes: [{ outcome: "unconfirmed" }] });
      consoleError.mockRestore();
      expect(await resultEmailRows(ids.rejected)).toHaveLength(1);
    });

    it("leaves an unfinished selected send to a person once its deadline has passed", async () => {
      const passed = dayFromNow(-2);
      const callId = await createCall({ confirmBy: passed });
      const applicationId = await createApplication(callId, {
        status: "accepted",
      });
      const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
      await integrationDb!.insert(mentorshipResultEmails).values({
        applicationId,
        kind: "accepted",
        claimedAt: hourAgo,
        firstAttemptAt: hourAgo,
        places: 1,
        confirmBy: passed,
      });

      const [row] = await queries.fetchMentorshipResultEmailRows(callId);
      expect(row?.plan).toMatchObject({
        group: "unresolved",
        kind: "accepted",
        confirmBy: passed,
      });
      await expect(
        actions.resolveMentorshipResultEmail({
          callId,
          applicationId,
          kind: "accepted",
          claimedAt: hourAgo.toISOString(),
          delivered: true,
        }),
      ).resolves.toMatchObject({ success: true });
    });

    it("does not refuse a batch over a recipient that is no longer selected", async () => {
      // No deadline, and the page listed someone as selected who is not now.
      const callId = await createCall({ confirmBy: null });
      const moved = await createApplication(callId, { status: "rejected" });
      const rejected = await createApplication(callId, { status: "rejected" });

      await expect(
        sendResults({
          callId,
          recipients: [
            { applicationId: moved, kind: "accepted" },
            { applicationId: rejected, kind: "rejected" },
          ],
        }),
      ).resolves.toEqual({
        success: true,
        outcomes: [
          { applicationId: moved, outcome: "skipped" },
          { applicationId: rejected, outcome: "sent" },
        ],
      });
    });

    it("stops retrying on its own once two unknown outcomes span Resend's window", async () => {
      const { callId, ids } = await reviewedRound();
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => undefined);
      const send = () =>
        sendResults({
          callId,
          recipients: [{ applicationId: ids.rejected, kind: "rejected" }],
        });
      const age = (set: { claimedAt?: Date; firstAttemptAt?: Date }) =>
        integrationDb!
          .update(mentorshipResultEmails)
          .set(set)
          .where(eq(mentorshipResultEmails.applicationId, ids.rejected));
      const hoursAgo = (hours: number) =>
        new Date(Date.now() - hours * 60 * 60 * 1000);

      // First attempt: a timeout.
      sendEmail.mockRejectedValue(new Error("Resend request timed out"));
      await expect(send()).resolves.toMatchObject({
        outcomes: [{ outcome: "unconfirmed" }],
      });
      // Twelve hours later, a retry under the same key: a timeout again.
      await age({ claimedAt: hoursAgo(12), firstAttemptAt: hoursAgo(12) });
      await expect(send()).resolves.toMatchObject({
        outcomes: [{ outcome: "unconfirmed" }],
      });
      expect(sendEmail).toHaveBeenCalledTimes(2);

      // Twelve more: 24 h since the FIRST attempt, 12 h since the last one.
      await age({ claimedAt: hoursAgo(12), firstAttemptAt: hoursAgo(24) });
      sendEmail.mockResolvedValue({ data: { id: "email" }, error: null });
      await expect(send()).resolves.toMatchObject({
        outcomes: [{ outcome: "skipped" }],
      });
      consoleError.mockRestore();
      expect(sendEmail).toHaveBeenCalledTimes(2);
      const rows = await queries.fetchMentorshipResultEmailRows(callId);
      expect(
        rows.find((row) => row.applicationId === ids.rejected)?.plan,
      ).toMatchObject({ group: "unresolved", kind: "rejected" });
    });

    it("keeps the claim of a retry Resend refuses: its first attempt may have landed", async () => {
      const { callId, ids } = await reviewedRound();
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => undefined);
      const send = () =>
        sendResults({
          callId,
          recipients: [{ applicationId: ids.rejected, kind: "rejected" }],
        });
      // The same refusal both times: Resend took nothing of THIS request.
      const refusal = {
        data: null,
        error: { name: "validation_error", message: "boom", statusCode: 422 },
      };

      // On a first attempt that is certain: the claim goes back.
      sendEmail.mockResolvedValueOnce(refusal);
      await expect(send()).resolves.toMatchObject({
        outcomes: [{ outcome: "failed" }],
      });
      expect(await resultEmailRows(ids.rejected)).toEqual([]);

      sendEmail.mockRejectedValueOnce(new Error("Resend request timed out"));
      await send();
      const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
      await integrationDb!
        .update(mentorshipResultEmails)
        .set({ claimedAt: hourAgo, firstAttemptAt: hourAgo })
        .where(eq(mentorshipResultEmails.applicationId, ids.rejected));

      // On a retry it says nothing of the attempt that timed out.
      sendEmail.mockResolvedValueOnce(refusal);
      await expect(send()).resolves.toMatchObject({
        outcomes: [{ outcome: "unconfirmed" }],
      });
      consoleError.mockRestore();
      expect(await resultEmailRows(ids.rejected)).toHaveLength(1);
    });

    it("keeps the claim while Resend says an earlier request is still running", async () => {
      const { callId, ids } = await reviewedRound();
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => undefined);
      sendEmail.mockResolvedValueOnce({
        data: null,
        error: {
          name: "concurrent_idempotent_requests",
          message: "in progress",
          statusCode: 409,
        },
      });

      await expect(
        sendResults({
          callId,
          recipients: [{ applicationId: ids.rejected, kind: "rejected" }],
        }),
      ).resolves.toMatchObject({ outcomes: [{ outcome: "unconfirmed" }] });
      consoleError.mockRestore();
      expect(await resultEmailRows(ids.rejected)).toHaveLength(1);
    });

    it("does not retry a selected email after its deadline was edited, and shows what it said", async () => {
      const { callId, ids } = await reviewedRound();
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => undefined);
      sendEmail.mockRejectedValueOnce(new Error("Resend request timed out"));
      await sendResults({
        callId,
        recipients: [{ applicationId: ids.accepted, kind: "accepted" }],
      });
      consoleError.mockRestore();
      const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
      await integrationDb!
        .update(mentorshipResultEmails)
        .set({ claimedAt: hourAgo, firstAttemptAt: hourAgo })
        .where(eq(mentorshipResultEmails.applicationId, ids.accepted));

      // The deadline moves while nobody knows whether that email arrived.
      await integrationDb!
        .update(mentorshipCalls)
        .set({ confirmBy: dayFromNow(45) })
        .where(eq(mentorshipCalls.id, callId));

      const rows = await queries.fetchMentorshipResultEmailRows(callId);
      expect(
        rows.find((row) => row.applicationId === ids.accepted)?.plan,
      ).toMatchObject({
        group: "unresolved",
        kind: "accepted",
        confirmBy: CONFIRM_BY,
      });
      sendEmail.mockClear();
      await expect(
        sendResults({
          callId,
          recipients: [{ applicationId: ids.accepted, kind: "accepted" }],
        }),
      ).resolves.toMatchObject({ outcomes: [{ outcome: "skipped" }] });
      expect(sendEmail).not.toHaveBeenCalled();
    });

    it("stops the batch when the round is edited between two recipients", async () => {
      const { callId, ids, recipients: reviewed } = await reviewedRound();
      // The first email leaves; the round changes before the second claim.
      sendEmail.mockImplementationOnce(async () => {
        await integrationDb!
          .update(mentorshipCalls)
          .set({ places: 2 })
          .where(eq(mentorshipCalls.id, callId));
        return { data: { id: "email" }, error: null };
      });

      const result = await sendResults({
        callId,
        recipients: reviewed,
        reviewed: { places: 1, confirmBy: CONFIRM_BY, resultsOn: RESULTS_ON },
      });

      expect(result).toEqual({
        success: false,
        message: MENTORSHIP_REVIEW_COPY.callChanged,
        outcomes: [{ applicationId: ids.accepted, outcome: "sent" }],
      });
      expect(sendEmail).toHaveBeenCalledTimes(1);
      expect(await resultEmailRows(ids.waitlist)).toEqual([]);
      expect(await resultEmailRows(ids.rejected)).toEqual([]);
    });

    it("warns of a selected email that may have gone out when the deadline changes", async () => {
      const callId = await createCall();
      const applicationId = await createApplication(callId, {
        status: "accepted",
      });
      // Claimed long enough ago that no request can still be sending it.
      const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
      await integrationDb!.insert(mentorshipResultEmails).values({
        applicationId,
        kind: "accepted",
        confirmBy: CONFIRM_BY,
        claimedAt: hourAgo,
        firstAttemptAt: hourAgo,
      });
      const [round] = await integrationDb!
        .select()
        .from(mentorshipCalls)
        .where(eq(mentorshipCalls.id, callId));
      const laPazDay = (date: Date) =>
        new Date(date.getTime() - 4 * 60 * 60 * 1000)
          .toISOString()
          .slice(0, 10);

      const result = await actions.saveMentorshipCall({
        callId,
        title: round!.title,
        places: 1,
        opensOn: laPazDay(round!.applicationsOpenAt),
        closesOn: laPazDay(round!.applicationsCloseAt),
        resultsOn: RESULTS_ON,
        confirmBy: dayFromNow(45),
        targetFestivalId: null,
      });
      expect(result).toMatchObject({
        success: false,
        warnings: [
          expect.stringContaining(
            "El correo a una persona seleccionada puede haber salido",
          ),
        ],
      });
    });

    it("sends no other result while one is in flight for the same person", async () => {
      const { callId, ids } = await reviewedRound({ places: 2 });
      // A waiting-list email is leaving when the status becomes accepted.
      await integrationDb!
        .insert(mentorshipResultEmails)
        .values({ applicationId: ids.waitlist, kind: "waitlist" });
      await integrationDb!
        .update(mentorshipApplications)
        .set({ status: "accepted" })
        .where(eq(mentorshipApplications.id, ids.waitlist));

      await expect(
        sendResults({
          callId,
          recipients: [{ applicationId: ids.waitlist, kind: "accepted" }],
        }),
      ).resolves.toMatchObject({ outcomes: [{ outcome: "skipped" }] });
      expect(sendEmail).not.toHaveBeenCalled();
    });

    it("sends nothing when the round changed after the admin read the emails", async () => {
      const { callId, ids, recipients: reviewed } = await reviewedRound();

      await expect(
        sendResults({
          callId,
          recipients: reviewed,
          reviewed: { places: 2, confirmBy: CONFIRM_BY, resultsOn: RESULTS_ON },
        }),
      ).resolves.toEqual({
        success: false,
        message: MENTORSHIP_REVIEW_COPY.callChanged,
      });
      await expect(
        sendResults({
          callId,
          recipients: reviewed,
          reviewed: {
            places: 1,
            confirmBy: dayFromNow(40),
            resultsOn: RESULTS_ON,
          },
        }),
      ).resolves.toEqual({
        success: false,
        message: MENTORSHIP_REVIEW_COPY.callChanged,
      });
      expect(sendEmail).not.toHaveBeenCalled();
      expect(await resultEmailRows(ids.rejected)).toEqual([]);
    });

    it("does not ask anyone to confirm by a day that is gone", async () => {
      const callId = await createCall({ confirmBy: dayFromNow(-2) });
      const accepted = await createApplication(callId, { status: "accepted" });
      const rejected = await createApplication(callId, { status: "rejected" });

      await expect(
        sendResults({
          callId,
          recipients: [{ applicationId: accepted, kind: "accepted" }],
        }),
      ).resolves.toEqual({
        success: false,
        message: MENTORSHIP_REVIEW_COPY.confirmByPast,
      });
      expect(sendEmail).not.toHaveBeenCalled();

      // The other results do not state the deadline.
      await expect(
        sendResults({
          callId,
          recipients: [{ applicationId: rejected, kind: "rejected" }],
        }),
      ).resolves.toMatchObject({ outcomes: [{ outcome: "sent" }] });
    });

    it("sets the reply address to the team's inbox", async () => {
      const { callId, ids } = await reviewedRound();
      await sendResults({
        callId,
        recipients: [{ applicationId: ids.accepted, kind: "accepted" }],
      });
      const [payload] = sendEmail.mock.calls[0]!;
      expect(payload.replyTo).toBe("equipo@productoraglitter.com");
      expect(payload.from).toContain("equipo@productoraglitter.com");
    });

    it("skips whoever changed status after the admin reviewed the list", async () => {
      const { callId, ids, recipients: reviewed } = await reviewedRound();
      // Another admin moves two people while the first one reads the list.
      await integrationDb!
        .update(mentorshipApplications)
        .set({ status: "shortlisted" })
        .where(eq(mentorshipApplications.id, ids.rejected));
      await integrationDb!
        .update(mentorshipApplications)
        .set({ status: "rejected" })
        .where(eq(mentorshipApplications.id, ids.waitlist));

      const result = await sendResults({
        callId,
        recipients: reviewed,
      });

      expect(result).toEqual({
        success: true,
        outcomes: [
          { applicationId: ids.accepted, outcome: "sent" },
          // Now owed another email than the one reviewed: not sent either.
          { applicationId: ids.waitlist, outcome: "skipped" },
          { applicationId: ids.rejected, outcome: "skipped" },
        ],
      });
      expect(sendEmail).toHaveBeenCalledTimes(1);
    });

    it("skips an application of another round", async () => {
      const { callId } = await reviewedRound();
      const otherCallId = await createCall();
      const foreign = await createApplication(otherCallId, {
        status: "rejected",
      });

      const result = await sendResults({
        callId,
        recipients: [{ applicationId: foreign, kind: "rejected" }],
      });

      expect(result).toEqual({
        success: true,
        outcomes: [{ applicationId: foreign, outcome: "skipped" }],
      });
      expect(sendEmail).not.toHaveBeenCalled();
    });

    it("does not send the selected email while the round has no deadline to confirm", async () => {
      const callId = await createCall({ confirmBy: null });
      const accepted = await createApplication(callId, { status: "accepted" });
      const rejected = await createApplication(callId, { status: "rejected" });

      await expect(
        sendResults({
          callId,
          recipients: [
            { applicationId: rejected, kind: "rejected" },
            { applicationId: accepted, kind: "accepted" },
          ],
        }),
      ).resolves.toEqual({
        success: false,
        message: MENTORSHIP_REVIEW_COPY.confirmByMissing,
      });
      expect(sendEmail).not.toHaveBeenCalled();
      expect(await resultEmailRows(rejected)).toEqual([]);
    });

    it("sends the selected email to someone given a place off the waiting list", async () => {
      const { callId, ids } = await reviewedRound({ places: 2 });
      await sendResults({
        callId,
        recipients: [{ applicationId: ids.waitlist, kind: "waitlist" }],
      });
      await integrationDb!
        .update(mentorshipApplications)
        .set({ status: "accepted" })
        .where(eq(mentorshipApplications.id, ids.waitlist));
      sendEmail.mockClear();

      const rows = await queries.fetchMentorshipResultEmailRows(callId);
      expect(
        rows.find((row) => row.applicationId === ids.waitlist)?.plan,
      ).toEqual({ group: "send", kind: "accepted", after: "waitlist" });

      const result = await sendResults({
        callId,
        recipients: [{ applicationId: ids.waitlist, kind: "accepted" }],
      });
      expect(result).toMatchObject({ outcomes: [{ outcome: "sent" }] });
      expect(sendEmail.mock.calls[0]![0].subject).toBe(
        MENTORSHIP_RESULT_SUBJECTS.accepted,
      );
      expect(
        (await resultEmailRows(ids.waitlist)).map((row) => row.kind).sort(),
      ).toEqual(["accepted", "waitlist"]);
    });

    it("leaves any other change after a result to a person", async () => {
      const { callId, ids } = await reviewedRound();
      await sendResults({
        callId,
        recipients: [{ applicationId: ids.accepted, kind: "accepted" }],
      });
      await integrationDb!
        .update(mentorshipApplications)
        .set({ status: "rejected" })
        .where(eq(mentorshipApplications.id, ids.accepted));
      sendEmail.mockClear();

      const rows = await queries.fetchMentorshipResultEmailRows(callId);
      expect(
        rows.find((row) => row.applicationId === ids.accepted)?.plan,
      ).toMatchObject({ group: "changed", told: "accepted" });

      const result = await sendResults({
        callId,
        recipients: [{ applicationId: ids.accepted, kind: "rejected" }],
      });
      expect(result).toMatchObject({ outcomes: [{ outcome: "skipped" }] });
      expect(sendEmail).not.toHaveBeenCalled();
    });

    it("lets an admin settle a waiting-list send that timed out before the person was accepted, then sends the selected email", async () => {
      const { callId, ids } = await reviewedRound({ places: 2 });
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => undefined);
      sendEmail.mockRejectedValueOnce(new Error("Resend request timed out"));
      await expect(
        sendResults({
          callId,
          recipients: [{ applicationId: ids.waitlist, kind: "waitlist" }],
        }),
      ).resolves.toMatchObject({ outcomes: [{ outcome: "unconfirmed" }] });
      consoleError.mockRestore();
      sendEmail.mockClear();

      // The request is long over; the person is then given a place.
      const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
      await integrationDb!
        .update(mentorshipResultEmails)
        .set({ claimedAt: hourAgo, firstAttemptAt: hourAgo })
        .where(eq(mentorshipResultEmails.applicationId, ids.waitlist));
      await integrationDb!
        .update(mentorshipApplications)
        .set({ status: "accepted" })
        .where(eq(mentorshipApplications.id, ids.waitlist));

      const planOf = async () =>
        (await queries.fetchMentorshipResultEmailRows(callId)).find(
          (row) => row.applicationId === ids.waitlist,
        )?.plan;
      const sendSelected = () =>
        sendResults({
          callId,
          recipients: [{ applicationId: ids.waitlist, kind: "accepted" }],
        });

      // The old claim blocks the selected email, and the page says which
      // attempt it is asking about.
      const blocked = await planOf();
      expect(blocked).toMatchObject({
        group: "unresolved",
        kind: "waitlist",
        claimedAt: hourAgo,
      });
      await expect(sendSelected()).resolves.toMatchObject({
        outcomes: [{ outcome: "skipped" }],
      });
      expect(sendEmail).not.toHaveBeenCalled();

      // The admin answers for exactly that attempt: it did arrive.
      await expect(
        actions.resolveMentorshipResultEmail({
          callId,
          applicationId: ids.waitlist,
          kind: "waitlist",
          claimedAt: hourAgo.toISOString(),
          delivered: true,
        }),
      ).resolves.toMatchObject({ success: true });
      expect(await planOf()).toEqual({
        group: "send",
        kind: "accepted",
        after: "waitlist",
      });

      await expect(sendSelected()).resolves.toMatchObject({
        outcomes: [{ outcome: "sent" }],
      });
      expect(sendEmail).toHaveBeenCalledTimes(1);
      expect(sendEmail.mock.calls[0]![0].subject).toBe(
        MENTORSHIP_RESULT_SUBJECTS.accepted,
      );
      expect(await planOf()).toMatchObject({ group: "sent", kind: "accepted" });
    });

    it("does not refuse a batch over a selected recipient who already has the email", async () => {
      // The deadline passed after the selected email went out; a page left
      // open since still lists that person next to the others.
      const callId = await createCall({ confirmBy: dayFromNow(-2) });
      const accepted = await createApplication(callId, { status: "accepted" });
      const rejected = await createApplication(callId, { status: "rejected" });
      await integrationDb!.insert(mentorshipResultEmails).values({
        applicationId: accepted,
        kind: "accepted",
        sentAt: new Date(Date.now() - 5 * DAY),
        confirmBy: dayFromNow(-2),
      });

      await expect(
        sendResults({
          callId,
          recipients: [
            { applicationId: accepted, kind: "accepted" },
            { applicationId: rejected, kind: "rejected" },
          ],
        }),
      ).resolves.toEqual({
        success: true,
        outcomes: [
          { applicationId: accepted, outcome: "skipped" },
          { applicationId: rejected, outcome: "sent" },
        ],
      });
      expect(sendEmail).toHaveBeenCalledTimes(1);
    });

    it("sends nothing from a page that showed another results day, and sends early from one that shows today's", async () => {
      const { callId, ids, recipients: reviewed } = await reviewedRound();
      const round = {
        places: 1,
        confirmBy: CONFIRM_BY,
        resultsOn: RESULTS_ON,
      };

      // The results day moved after the page loaded: its warning is stale.
      await expect(
        sendResults({
          callId,
          recipients: reviewed,
          reviewed: { ...round, resultsOn: dayFromNow(-1) },
        }),
      ).resolves.toEqual({
        success: false,
        message: MENTORSHIP_REVIEW_COPY.callChanged,
      });
      expect(sendEmail).not.toHaveBeenCalled();
      expect(await resultEmailRows(ids.rejected)).toEqual([]);

      // A fresh page shows the day, still ahead, and its warning: sending
      // early is the admin's call.
      await expect(
        sendResults({ callId, recipients: reviewed, reviewed: round }),
      ).resolves.toMatchObject({
        success: true,
        outcomes: [
          { outcome: "sent" },
          { outcome: "sent" },
          { outcome: "sent" },
        ],
      });
    });

    it("stops the batch when the results day is edited between two recipients", async () => {
      const { callId, ids, recipients: reviewed } = await reviewedRound();
      sendEmail.mockImplementationOnce(async () => {
        await integrationDb!
          .update(mentorshipCalls)
          .set({ resultsOn: dayFromNow(25) })
          .where(eq(mentorshipCalls.id, callId));
        return { data: { id: "email" }, error: null };
      });

      await expect(
        sendResults({ callId, recipients: reviewed }),
      ).resolves.toEqual({
        success: false,
        message: MENTORSHIP_REVIEW_COPY.callChanged,
        outcomes: [{ applicationId: ids.accepted, outcome: "sent" }],
      });
      expect(sendEmail).toHaveBeenCalledTimes(1);
    });

    it("does not let the deadline or the places change under an email that is leaving", async () => {
      const { callId, ids } = await reviewedRound();
      const [round] = await integrationDb!
        .select()
        .from(mentorshipCalls)
        .where(eq(mentorshipCalls.id, callId));
      const laPazDay = (date: Date) =>
        new Date(date.getTime() - 4 * 60 * 60 * 1000)
          .toISOString()
          .slice(0, 10);
      const edit = (changes: Partial<MentorshipCallInput>) =>
        actions.saveMentorshipCall({
          callId,
          title: round!.title,
          places: 1,
          opensOn: laPazDay(round!.applicationsOpenAt),
          closesOn: laPazDay(round!.applicationsCloseAt),
          resultsOn: RESULTS_ON,
          confirmBy: CONFIRM_BY,
          targetFestivalId: null,
          ...changes,
        });

      // The selected email is claimed, with the deadline it read, and on
      // its way to Resend when the setup form is saved.
      const during: Awaited<ReturnType<typeof edit>>[] = [];
      sendEmail.mockImplementationOnce(async () => {
        during.push(await edit({ confirmBy: dayFromNow(45) }));
        during.push(await edit({ places: 3 }));
        // What no email states is not held back.
        during.push(await edit({ title: "Otro título" }));
        return { data: { id: "email" }, error: null };
      });
      await expect(
        sendResults({
          callId,
          recipients: [{ applicationId: ids.accepted, kind: "accepted" }],
        }),
      ).resolves.toMatchObject({ outcomes: [{ outcome: "sent" }] });

      const refusal = {
        success: false,
        message: MENTORSHIP_REVIEW_COPY.setupWhileSending,
      };
      expect(during[0]).toEqual(refusal);
      expect(during[1]).toEqual(refusal);
      expect(during[2]).toMatchObject({ success: true });

      // The email said the deadline the round still has.
      const [saved] = await integrationDb!
        .select()
        .from(mentorshipCalls)
        .where(eq(mentorshipCalls.id, callId));
      expect(saved).toMatchObject({ places: 1, confirmBy: CONFIRM_BY });
      const html = renderToStaticMarkup(sendEmail.mock.calls[0]![0].react);
      expect(html).toContain(formatMentorshipIsoDate(CONFIRM_BY));

      // With the send recorded, the edit is the usual one: it warns that
      // the email stated the old deadline, and asks.
      await expect(
        edit({ title: "Otro título", confirmBy: dayFromNow(45) }),
      ).resolves.toMatchObject({
        success: false,
        warnings: [expect.stringContaining("Ya salió el correo")],
      });
    });

    it("does not hand a retry to Resend once its key's window ran out while it waited", async () => {
      const { callId, ids } = await reviewedRound();
      // An unfinished send whose retry window has a second and a half left.
      const marginMs = 1_500;
      const firstAttemptAt = new Date(
        Date.now() - MENTORSHIP_RESULT_RETRY_WINDOW_MS + marginMs,
      );
      const [stuck] = await integrationDb!
        .insert(mentorshipResultEmails)
        .values({
          applicationId: ids.rejected,
          kind: "rejected",
          claimedAt: firstAttemptAt,
          firstAttemptAt,
          places: 1,
        })
        .returning({ id: mentorshipResultEmails.id });

      // The claim finds it retryable, then waits on its row past the window.
      const blocker = await pool!.connect();
      let sending: ReturnType<typeof sendResults>;
      try {
        await blocker.query("begin");
        await blocker.query(
          "select id from mentorship_result_emails where id = $1 for update",
          [stuck!.id],
        );
        sending = sendResults({
          callId,
          recipients: [{ applicationId: ids.rejected, kind: "rejected" }],
        });
        await new Promise((resolve) => setTimeout(resolve, marginMs + 1_000));
        await blocker.query("commit");
      } finally {
        blocker.release();
      }

      await expect(sending).resolves.toMatchObject({
        success: true,
        outcomes: [{ outcome: "unconfirmed" }],
      });
      expect(sendEmail).not.toHaveBeenCalled();
      // Still claimed and never stamped: an admin settles it.
      const [row] = await resultEmailRows(ids.rejected);
      expect(row).toMatchObject({ sentAt: null, firstAttemptAt });
    });

    it("reports a send as sent only once its row says so", async () => {
      const { callId, ids } = await reviewedRound();
      // An admin settles the claim as not delivered while Resend answers.
      sendEmail.mockImplementationOnce(async () => {
        await integrationDb!
          .delete(mentorshipResultEmails)
          .where(eq(mentorshipResultEmails.applicationId, ids.rejected));
        return { data: { id: "email" }, error: null };
      });
      // Another request records the send first.
      const recordedAt = new Date(Date.now() - 1_000);
      sendEmail.mockImplementationOnce(async () => {
        await integrationDb!
          .update(mentorshipResultEmails)
          .set({ sentAt: recordedAt, claimedAt: recordedAt })
          .where(eq(mentorshipResultEmails.applicationId, ids.waitlist));
        return { data: { id: "email" }, error: null };
      });

      await expect(
        sendResults({
          callId,
          recipients: [
            { applicationId: ids.rejected, kind: "rejected" },
            { applicationId: ids.waitlist, kind: "waitlist" },
          ],
        }),
      ).resolves.toEqual({
        success: true,
        outcomes: [
          { applicationId: ids.rejected, outcome: "unconfirmed" },
          { applicationId: ids.waitlist, outcome: "sent" },
        ],
      });
      expect((await resultEmailRows(ids.waitlist))[0]!.sentAt).toEqual(
        recordedAt,
      );
    });

    it("settles nothing when the attempt was recorded while the admin's answer waited", async () => {
      const { callId, ids } = await reviewedRound();
      const old = new Date(
        Date.now() - MENTORSHIP_RESULT_RETRY_WINDOW_MS - 60 * 60 * 1000,
      );
      const [stuck] = await integrationDb!
        .insert(mentorshipResultEmails)
        .values({
          applicationId: ids.rejected,
          kind: "rejected",
          claimedAt: old,
          firstAttemptAt: old,
          places: 1,
        })
        .returning({ id: mentorshipResultEmails.id });

      // The answer waits on the application's lock; meanwhile the request
      // that made the attempt, which takes no lock, records it as sent.
      const blocker = await pool!.connect();
      const recordedAt = new Date();
      let resolving: ReturnType<Actions["resolveMentorshipResultEmail"]>;
      try {
        await blocker.query("begin");
        await blocker.query(
          "select id from mentorship_result_emails where id = $1 for update",
          [stuck!.id],
        );
        resolving = actions.resolveMentorshipResultEmail({
          callId,
          applicationId: ids.rejected,
          kind: "rejected",
          claimedAt: old.toISOString(),
          delivered: false,
        });
        await new Promise((resolve) => setTimeout(resolve, 500));
        await blocker.query(
          "update mentorship_result_emails set sent_at = $2 where id = $1",
          [stuck!.id, recordedAt],
        );
        await blocker.query("commit");
      } finally {
        blocker.release();
      }

      await expect(resolving).resolves.toEqual({
        success: false,
        message: "Ese envío ya no está sin confirmar. Actualizá la página.",
      });
      // The email that went out is still on record.
      expect(await resultEmailRows(ids.rejected)).toHaveLength(1);
    });

    it("waits for a send in flight, and retakes one that never finished", async () => {
      const { callId, ids } = await reviewedRound();
      const [claim] = await integrationDb!
        .insert(mentorshipResultEmails)
        .values({ applicationId: ids.rejected, kind: "rejected", places: 1 })
        .returning({ id: mentorshipResultEmails.id });
      const send = () =>
        sendResults({
          callId,
          recipients: [{ applicationId: ids.rejected, kind: "rejected" }],
        });

      await expect(send()).resolves.toMatchObject({
        outcomes: [{ outcome: "skipped" }],
      });
      expect(sendEmail).not.toHaveBeenCalled();

      await integrationDb!
        .update(mentorshipResultEmails)
        .set({
          claimedAt: new Date(
            Date.now() - MENTORSHIP_RESULT_CLAIM_STALE_MS - 60_000,
          ),
        })
        .where(eq(mentorshipResultEmails.id, claim!.id));

      await expect(send()).resolves.toMatchObject({
        outcomes: [{ outcome: "sent" }],
      });
      expect(sendEmail).toHaveBeenCalledTimes(1);
      const records = await integrationDb!
        .select()
        .from(mentorshipResultEmails)
        .where(
          and(
            eq(mentorshipResultEmails.applicationId, ids.rejected),
            eq(mentorshipResultEmails.kind, "rejected"),
          ),
        );
      expect(records).toHaveLength(1);
      expect(records[0]!.sentAt).not.toBeNull();
    });
  });
});
