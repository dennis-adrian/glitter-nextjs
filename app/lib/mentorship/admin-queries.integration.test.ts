// @vitest-environment node

import { inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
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
  NO_MENTORSHIP_LIST_FILTERS,
  type MentorshipListFilters,
} from "@/app/lib/mentorship/admin-list-filters";
import * as schema from "@/db/schema";
import { mentorshipApplications, mentorshipCalls } from "@/db/schema";

/**
 * The admin reads of the Programa de Apadrinamiento against a real database,
 * with the signed-in profile and the feature flag switchable: what the list
 * filters, searches, orders and counts, and that nobody but a global admin
 * with the flag on is answered.
 */

type Role = "admin" | "festival_admin" | "user";
const viewer = vi.hoisted(() => ({ role: "admin" as Role | null }));
const flag = vi.hoisted(() => ({ enabled: true }));
const notFound = vi.hoisted(() => new Error("NEXT_NOT_FOUND"));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw notFound;
  },
}));
// The real rule: only the "admin" role passes.
vi.mock("@/app/lib/users/helpers", () => ({
  requireAdmin: async () =>
    viewer.role === "admin" ? { id: 1, role: viewer.role } : null,
}));
vi.mock("@/app/lib/feature_flags/helpers", () => ({
  isFeatureEnabled: async (key: string) =>
    key === "mentorship_program" && flag.enabled,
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

type Queries = typeof import("@/app/lib/mentorship/admin-queries");
type Access = typeof import("@/app/lib/mentorship/admin-access");
let queries: Queries;
let access: Access;

const createdCalls: number[] = [];
const DAY = 24 * 60 * 60 * 1000;

function suffix() {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

async function createCall(
  options: { opensAt?: Date; places?: number } = {},
): Promise<number> {
  const opensAt = options.opensAt ?? new Date(Date.now() - DAY);
  const [call] = await integrationDb!
    .insert(mentorshipCalls)
    .values({
      title: `Apadrinamiento ${suffix()}`,
      places: options.places ?? 2,
      applicationsOpenAt: opensAt,
      applicationsCloseAt: new Date(opensAt.getTime() + 15 * DAY),
      resultsOn: "2027-01-08",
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

const list = (filters: Partial<MentorshipListFilters> = {}) => ({
  ...NO_MENTORSHIP_LIST_FILTERS,
  ...filters,
});

describeDatabase("mentorship admin queries", () => {
  beforeAll(async () => {
    process.env.POSTGRES_URL = testDatabaseUrl;
    process.env.CLERK_SECRET_KEY ??= "sk_test_integration";
    process.env.RESEND_API_KEY ??= "integration-test";
    process.env.UPLOADTHING_TOKEN ??= "integration-test";

    queries = await import("@/app/lib/mentorship/admin-queries");
    access = await import("@/app/lib/mentorship/admin-access");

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
    viewer.role = "admin";
    flag.enabled = true;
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

  describe("access", () => {
    const everyRead = (callId: number, applicationId: number) => [
      () => queries.fetchMentorshipAdminCalls(),
      () => queries.fetchMentorshipAdminCall(callId),
      () => queries.fetchMentorshipApplicationsPage(callId, list()),
      () => queries.fetchMentorshipApplicationDetail(callId, applicationId),
    ];

    it.each([
      ["a festival admin", "festival_admin" as const],
      ["a participant", "user" as const],
      ["someone signed out", null],
    ])("answers nothing to %s, on any read", async (_name, role) => {
      const callId = await createCall();
      const applicationId = await createApplication(callId);

      viewer.role = role;
      for (const read of everyRead(callId, applicationId)) {
        await expect(read()).rejects.toBeInstanceOf(
          access.MentorshipAdminAccessError,
        );
      }
      await expect(access.getMentorshipAdmin()).resolves.toBeNull();
      await expect(access.requireMentorshipAdmin()).rejects.toBe(notFound);
    });

    it("answers nothing to an admin while the flag hides the program", async () => {
      const callId = await createCall();
      const applicationId = await createApplication(callId);

      flag.enabled = false;
      for (const read of everyRead(callId, applicationId)) {
        await expect(read()).rejects.toBeInstanceOf(
          access.MentorshipAdminAccessError,
        );
      }
      await expect(access.requireMentorshipAdmin()).rejects.toBe(notFound);
    });

    it("does not put the applicant's data in the refusal", async () => {
      const callId = await createCall();
      await createApplication(callId, { fullName: "Persona Secreta" });

      viewer.role = "festival_admin";
      const error = await queries
        .fetchMentorshipApplicationsPage(callId, list())
        .catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).toBe(
        "No tenés permiso para ver las postulaciones.",
      );
    });

    it("lets a global admin through with the flag on", async () => {
      await expect(access.requireMentorshipAdmin()).resolves.toMatchObject({
        role: "admin",
      });
      await expect(queries.fetchMentorshipAdminCalls()).resolves.toEqual(
        expect.any(Array),
      );
    });
  });

  describe("rounds", () => {
    it("lists every round newest first with its applications per status", async () => {
      const older = await createCall({
        opensAt: new Date(Date.now() + 4000 * DAY),
      });
      const newer = await createCall({
        opensAt: new Date(Date.now() + 4100 * DAY),
        places: 3,
      });
      await createApplication(older);
      await createApplication(older, { status: "shortlisted" });
      await createApplication(older, { status: "accepted" });
      await createApplication(older, { status: "accepted" });
      await createApplication(older, { status: "waitlist" });
      await createApplication(older, { status: "rejected" });

      const calls = await queries.fetchMentorshipAdminCalls();
      const mine = calls.filter((call) => [older, newer].includes(call.id));
      expect(mine.map((call) => call.id)).toEqual([newer, older]);
      expect(mine[0]).toMatchObject({
        places: 3,
        festivalName: null,
        resultsOn: "2027-01-08",
        statusTotals: {
          all: 0,
          pending: 0,
          shortlisted: 0,
          accepted: 0,
          waitlist: 0,
          rejected: 0,
        },
      });
      expect(mine[1]!.statusTotals).toEqual({
        all: 6,
        pending: 1,
        shortlisted: 1,
        accepted: 2,
        waitlist: 1,
        rejected: 1,
      });

      const one = await queries.fetchMentorshipAdminCall(older);
      expect(one).toEqual(mine[1]);
    });

    it("answers null for a round that does not exist", async () => {
      const callId = await createCall();
      await integrationDb!
        .delete(mentorshipCalls)
        .where(inArray(mentorshipCalls.id, [callId]));
      await expect(
        queries.fetchMentorshipAdminCall(callId),
      ).resolves.toBeNull();
    });
  });

  describe("applications list", () => {
    it("returns what the list shows and leaves the phone out", async () => {
      const callId = await createCall();
      const createdAt = new Date("2026-12-06T15:00:00.000Z");
      const id = await createApplication(callId, {
        fullName: "Camila Rojas Vaca",
        artistName: "Cami Dibuja",
        email: "camila.rojas@example.test",
        salesExperience: "Algunos encargos.",
        createdAt,
      });

      const page = await queries.fetchMentorshipApplicationsPage(
        callId,
        list(),
      );
      expect(page.total).toBe(1);
      expect(page.items).toEqual([
        {
          id,
          fullName: "Camila Rojas Vaca",
          artistName: "Cami Dibuja",
          email: "camila.rojas@example.test",
          birthdate: "2003-03-14",
          department: "Cochabamba",
          city: "Cochabamba",
          portfolioUrl: "https://instagram.com/camidibuja",
          weeklyHours: "4_6",
          merchBudget: "not_yet",
          hasSalesExperience: true,
          status: "pending",
          createdAt,
        },
      ]);
      expect(page.items[0]).not.toHaveProperty("phone");
    });

    it("says whether they told of earlier sales, blank answers aside", async () => {
      const callId = await createCall();
      const told = await createApplication(callId, {
        salesExperience: "Vendo por Instagram.",
      });
      const blank = await createApplication(callId, { salesExperience: "  " });
      const none = await createApplication(callId, { salesExperience: null });

      const { items } = await queries.fetchMentorshipApplicationsPage(
        callId,
        list(),
      );
      const byId = new Map(items.map((item) => [item.id, item]));
      expect(byId.get(told)!.hasSalesExperience).toBe(true);
      expect(byId.get(blank)!.hasSalesExperience).toBe(false);
      expect(byId.get(none)!.hasSalesExperience).toBe(false);
    });

    it("keeps to its own round", async () => {
      const callId = await createCall();
      const other = await createCall();
      const mine = await createApplication(callId);
      const theirs = await createApplication(other);

      const page = await queries.fetchMentorshipApplicationsPage(
        callId,
        list(),
      );
      expect(page.items.map((item) => item.id)).toEqual([mine]);
      expect(page.counts.all).toBe(1);
      await expect(
        queries.fetchMentorshipApplicationDetail(callId, theirs),
      ).resolves.toBeNull();
    });

    it("filters by status, counting every status under the other filters", async () => {
      const callId = await createCall();
      const pending = await createApplication(callId);
      const shortlisted = await createApplication(callId, {
        status: "shortlisted",
      });
      await createApplication(callId, {
        status: "shortlisted",
        department: "La Paz",
      });
      await createApplication(callId, { status: "rejected" });

      const page = await queries.fetchMentorshipApplicationsPage(
        callId,
        list({ status: "shortlisted", departments: ["Cochabamba"] }),
      );
      expect(page.items.map((item) => item.id)).toEqual([shortlisted]);
      expect(page.total).toBe(1);
      // The chips: what each status holds in Cochabamba.
      expect(page.counts).toEqual({
        all: 3,
        pending: 1,
        shortlisted: 1,
        accepted: 0,
        waitlist: 0,
        rejected: 1,
      });

      const everything = await queries.fetchMentorshipApplicationsPage(
        callId,
        list({ status: "pending" }),
      );
      expect(everything.items.map((item) => item.id)).toEqual([pending]);
      expect(everything.counts.all).toBe(4);
    });

    it("filters by any of several departments and referral sources", async () => {
      const callId = await createCall();
      const laPaz = await createApplication(callId, {
        department: "La Paz",
        referralSource: "tiktok",
      });
      const oruro = await createApplication(callId, {
        department: "Oruro",
        referralSource: "friend",
      });
      const tarija = await createApplication(callId, {
        department: "Tarija",
        referralSource: "tiktok",
      });

      const ids = async (filters: Partial<MentorshipListFilters>) =>
        (
          await queries.fetchMentorshipApplicationsPage(
            callId,
            list({ direction: "asc", ...filters }),
          )
        ).items.map((item) => item.id);

      expect(await ids({ departments: ["La Paz", "Oruro"] })).toEqual([
        laPaz,
        oruro,
      ]);
      expect(await ids({ referralSources: ["tiktok"] })).toEqual([
        laPaz,
        tarija,
      ]);
      expect(
        await ids({ departments: ["Tarija"], referralSources: ["tiktok"] }),
      ).toEqual([tarija]);
      expect(
        await ids({ departments: ["Oruro"], referralSources: ["tiktok"] }),
      ).toEqual([]);
    });

    it("searches the name, the artist name and the email, accents and case aside", async () => {
      const callId = await createCall();
      const maria = await createApplication(callId, {
        fullName: "María José Pérez",
        artistName: "Luna Ácida",
        email: "mjperez@example.test",
      });
      const camila = await createApplication(callId, {
        fullName: "Camila Rojas Vaca",
        artistName: null,
        email: "cami_dibuja@example.test",
      });

      const ids = async (query: string) =>
        (
          await queries.fetchMentorshipApplicationsPage(
            callId,
            list({ query, direction: "asc" }),
          )
        ).items.map((item) => item.id);

      expect(await ids("maria perez")).toEqual([maria]);
      expect(await ids("PÉREZ")).toEqual([maria]);
      expect(await ids("luna acida")).toEqual([maria]);
      expect(await ids("cami_dibuja@")).toEqual([camila]);
      // Every word has to match, each in any of the three.
      expect(await ids("camila perez")).toEqual([]);
      expect(await ids("rojas cami_dibuja")).toEqual([camila]);
      // LIKE's wildcards are plain characters here.
      expect(await ids("%")).toEqual([]);
      expect(await ids("camixdibuja")).toEqual([]);
      // Not by phone: the list does not carry it.
      expect(await ids("70000000")).toEqual([]);
    });

    it("orders by arrival, newest first unless asked, and pages without repeating", async () => {
      const callId = await createCall();
      const base = new Date("2026-12-06T12:00:00.000Z").getTime();
      const ids: number[] = [];
      for (let index = 0; index < 5; index++) {
        ids.push(
          await createApplication(callId, {
            // Two arrive in the same instant: the id breaks the tie.
            createdAt: new Date(base + Math.min(index, 3) * 60_000),
          }),
        );
      }
      const page = async (filters: Partial<MentorshipListFilters>) =>
        (
          await queries.fetchMentorshipApplicationsPage(callId, list(filters))
        ).items.map((item) => item.id);

      expect(await page({})).toEqual([...ids].reverse());
      expect(await page({ direction: "asc" })).toEqual(ids);

      const paged = async (direction: "asc" | "desc") => [
        ...(await page({ direction, limit: 25, offset: 0 })).slice(0, 2),
        ...(await queries
          .fetchMentorshipApplicationsPage(
            callId,
            list({ direction, limit: 25, offset: 2 }),
          )
          .then((result) => result.items.map((item) => item.id))),
      ];
      expect(await paged("desc")).toEqual([...ids].reverse());
      expect(await paged("asc")).toEqual(ids);

      const past = await queries.fetchMentorshipApplicationsPage(
        callId,
        list({ offset: 50 }),
      );
      expect(past.items).toEqual([]);
      expect(past.total).toBe(5);
    });

    it("pages a few hundred applications", async () => {
      const callId = await createCall();
      const base = new Date("2026-12-06T12:00:00.000Z").getTime();
      await integrationDb!.insert(mentorshipApplications).values(
        Array.from({ length: 230 }, (_, index) => ({
          callId,
          fullName: `Postulante ${index}`,
          email: `postulante-${index}-${suffix()}@example.test`,
          phone: "+59170000000",
          birthdate: "2000-01-01",
          department: index % 2 === 0 ? "La Paz" : "Santa Cruz",
          city: "Ciudad",
          portfolioUrl: "https://example.test/p",
          artDescription: "a",
          productIdeas: "b",
          motivation: "c",
          weeklyHours: "2_4" as const,
          merchBudget: "yes" as const,
          referralSource: "other" as const,
          termsVersion: "2026-12-v1",
          privacyNoticeVersion: "2026-12-v1",
          consentedAt: new Date(base),
          createdAt: new Date(base + index * 1000),
        })),
      );

      const seen = new Set<number>();
      for (let offset = 0; offset < 300; offset += 100) {
        const page = await queries.fetchMentorshipApplicationsPage(
          callId,
          list({ limit: 100, offset }),
        );
        expect(page.total).toBe(230);
        expect(page.items.length).toBe(Math.min(100, 230 - offset));
        for (const item of page.items) seen.add(item.id);
      }
      expect(seen.size).toBe(230);

      const laPaz = await queries.fetchMentorshipApplicationsPage(
        callId,
        list({ departments: ["La Paz"] }),
      );
      expect(laPaz.total).toBe(115);
      expect(laPaz.items).toHaveLength(25);
    });
  });

  describe("application detail", () => {
    it("returns every answer the application stores", async () => {
      const callId = await createCall();
      const consentedAt = new Date("2026-12-06T14:59:58.000Z");
      const createdAt = new Date("2026-12-06T15:00:00.000Z");
      const id = await createApplication(callId, {
        artistName: "Cami Dibuja",
        email: "camila.detail@example.test",
        socialLinks: [
          "https://www.tiktok.com/@camidibuja",
          "https://www.facebook.com/camidibuja",
        ],
        salesExperience: "Algunos encargos por Instagram.",
        referralSource: "illustrator",
        termsVersion: "2026-11-v0",
        consentedAt,
        createdAt,
        updatedAt: createdAt,
      });

      await expect(
        queries.fetchMentorshipApplicationDetail(callId, id),
      ).resolves.toEqual({
        id,
        callId,
        fullName: "Camila Rojas Vaca",
        artistName: "Cami Dibuja",
        email: "camila.detail@example.test",
        phone: "+59170000000",
        birthdate: "2003-03-14",
        department: "Cochabamba",
        city: "Cochabamba",
        portfolioUrl: "https://instagram.com/camidibuja",
        socialLinks: [
          "https://www.tiktok.com/@camidibuja",
          "https://www.facebook.com/camidibuja",
        ],
        artDescription: "Ilustración digital de animales y plantas.",
        productIdeas: "Stickers y prints.",
        motivation: "Nunca me animé a feriar.",
        salesExperience: "Algunos encargos por Instagram.",
        weeklyHours: "4_6",
        merchBudget: "not_yet",
        referralSource: "illustrator",
        termsVersion: "2026-11-v0",
        privacyNoticeVersion: "2026-12-v1",
        consentedAt,
        status: "pending",
        reviewedByUserId: null,
        reviewedAt: null,
        createdAt,
        updatedAt: createdAt,
      });
    });

    it("answers null for an application that does not exist", async () => {
      const callId = await createCall();
      await expect(
        queries.fetchMentorshipApplicationDetail(callId, 2_147_483_647),
      ).resolves.toBeNull();
    });
  });

  it("changes nothing: the reads leave every row as it was", async () => {
    const callId = await createCall();
    const id = await createApplication(callId);
    const snapshot = () =>
      pool!.query(
        "select md5(a::text) as row from mentorship_applications a where call_id = $1",
        [callId],
      );
    const before = (await snapshot()).rows;

    await queries.fetchMentorshipAdminCalls();
    await queries.fetchMentorshipAdminCall(callId);
    await queries.fetchMentorshipApplicationsPage(callId, list());
    await queries.fetchMentorshipApplicationDetail(callId, id);

    expect((await snapshot()).rows).toEqual(before);
  });
});
