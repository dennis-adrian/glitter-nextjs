// @vitest-environment node

import { eq, like } from "drizzle-orm";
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

import * as schema from "@/db/schema";
import { surveyLinks } from "@/db/schema";

/**
 * The `/dashboard/surveys` actions and what `/survey/{slug}` resolves,
 * against a real database: who may change a link, which addresses are
 * refused, and that a stored link wins over the code's own.
 */

const currentProfileMock = vi.hoisted(() => vi.fn());
const redirectMock = vi.hoisted(() =>
  vi.fn((path: string) => {
    throw new Error(`REDIRECT ${path}`);
  }),
);

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  redirect: redirectMock,
}));
vi.mock("@/app/lib/users/helpers", () => ({
  getCurrentUserProfile: currentProfileMock,
  requireAdmin: async () => {
    const profile = await currentProfileMock();
    return profile?.role === "admin" ? profile : null;
  },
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

type Actions = typeof import("@/app/lib/surveys/actions");
type Queries = typeof import("@/app/lib/surveys/queries");
type Destinations = typeof import("@/app/lib/surveys/destinations");
let actions: Actions;
let queries: Queries;
let destinations: Destinations;

const MARK = `it-${Date.now().toString(36)}`;
const FORM = "https://docs.google.com/forms/d/e/abc/viewform";
const OTHER_FORM = "https://forms.gle/p9nWnymHR3CRkDTw8";
let counter = 0;

function newSlug() {
  counter += 1;
  return `${MARK}-${counter}`;
}

function signInAs(role: string | null) {
  currentProfileMock.mockResolvedValue(role ? { id: 1, role } : null);
}

function rowOf(slug: string) {
  return integrationDb!
    .select()
    .from(surveyLinks)
    .where(eq(surveyLinks.slug, slug))
    .then((rows) => rows[0]);
}

describeDatabase("survey links", () => {
  beforeAll(async () => {
    process.env.POSTGRES_URL = testDatabaseUrl;
    process.env.CLERK_SECRET_KEY ??= "sk_test_integration";
    process.env.RESEND_API_KEY ??= "integration-test";
    process.env.UPLOADTHING_TOKEN ??= "integration-test";

    const result = await pool!.query(
      "select 1 from information_schema.tables where table_name = 'survey_links'",
    );
    if (result.rowCount === 0) {
      throw new Error(
        "TEST_DATABASE_URL is safe but unmigrated; apply Drizzle migrations first.",
      );
    }
    actions = await import("@/app/lib/surveys/actions");
    queries = await import("@/app/lib/surveys/queries");
    destinations = await import("@/app/lib/surveys/destinations");
  }, 60_000);

  beforeEach(() => {
    currentProfileMock.mockReset();
    redirectMock.mockClear();
    signInAs("admin");
  });

  afterEach(async () => {
    await integrationDb!
      .delete(surveyLinks)
      .where(like(surveyLinks.slug, `${MARK}-%`));
    // The test that takes a built-in slug over restores it itself.
  });

  afterAll(async () => {
    await pool?.end();
  });

  it("stores a link an admin creates, and the route resolves it", async () => {
    const slug = newSlug();
    expect(await queries.resolveSurveyDestination(slug)).toBeNull();

    expect(
      await actions.createSurveyLink({ slug: ` ${slug} `, url: ` ${FORM} ` }),
    ).toEqual({ success: true, message: "Enlace creado." });
    expect(await rowOf(slug)).toMatchObject({ slug, url: FORM });
    expect(await queries.resolveSurveyDestination(slug)).toBe(FORM);

    const listed = (await actions.listSurveyLinksForAdmin()).find(
      (link) => link.slug === slug,
    );
    expect(listed).toMatchObject({
      url: FORM,
      source: "stored",
      allowed: true,
    });
    expect(listed!.id).toEqual(expect.any(Number));
  });

  it("refuses a second link with the same name, on the name's field", async () => {
    const slug = newSlug();
    await actions.createSurveyLink({ slug, url: FORM });
    expect(
      await actions.createSurveyLink({ slug, url: OTHER_FORM }),
    ).toMatchObject({ success: false, field: "slug" });
    expect(await rowOf(slug)).toMatchObject({ url: FORM });
  });

  it.each([
    ["an outside site", "https://evil.example/forms/d/e/abc"],
    ["a lookalike host", "https://docs.google.com.evil.example/forms/x"],
    ["plain http", "http://docs.google.com/forms/d/e/abc/viewform"],
    ["a Google document", "https://docs.google.com/document/d/abc/edit"],
    ["a script", "javascript:alert(1)"],
    ["a Glitter path", "/dashboard"],
  ])("refuses %s on create and on update, storing nothing", async (_, url) => {
    const slug = newSlug();
    const created = await actions.createSurveyLink({ slug, url });
    expect(created).toMatchObject({ success: false, field: "url" });
    expect(await rowOf(slug)).toBeUndefined();

    await actions.createSurveyLink({ slug, url: FORM });
    const { id } = (await rowOf(slug))!;
    expect(await actions.updateSurveyLinkUrl({ id, url })).toMatchObject({
      success: false,
      field: "url",
    });
    expect(await rowOf(slug)).toMatchObject({ url: FORM });
  });

  it.each([
    ["capitals", "Calurosa-Navidad"],
    ["spaces", "calurosa navidad"],
    ["a path", "../dashboard"],
    ["nothing", "  "],
    ["too long", "a".repeat(81)],
  ])("refuses a name with %s", async (_, slug) => {
    expect(await actions.createSurveyLink({ slug, url: FORM })).toEqual({
      success: false,
      message: "Datos inválidos",
    });
  });

  it("points a link at another form, keeping its name", async () => {
    const slug = newSlug();
    await actions.createSurveyLink({ slug, url: FORM });
    const before = (await rowOf(slug))!;

    expect(
      await actions.updateSurveyLinkUrl({
        id: before.id,
        url: OTHER_FORM,
        // Not part of the action: the name of a sent link never changes.
        slug: "otro-nombre",
      }),
    ).toEqual({ success: true, message: "Enlace actualizado." });
    const after = (await rowOf(slug))!;
    expect(after).toMatchObject({ id: before.id, slug, url: OTHER_FORM });
    expect(after.updatedAt.getTime()).toBeGreaterThanOrEqual(
      before.updatedAt.getTime(),
    );
    expect(await queries.resolveSurveyDestination(slug)).toBe(OTHER_FORM);
  });

  it("deletes a link, which then leads home", async () => {
    const slug = newSlug();
    await actions.createSurveyLink({ slug, url: FORM });
    const { id } = (await rowOf(slug))!;

    expect(await actions.deleteSurveyLink({ id })).toEqual({
      success: true,
      message: "Enlace eliminado.",
    });
    expect(await rowOf(slug)).toBeUndefined();
    expect(await queries.resolveSurveyDestination(slug)).toBeNull();
    // Twice, or from a stale tab: said so, nothing else touched.
    expect(await actions.deleteSurveyLink({ id })).toMatchObject({
      success: false,
    });
    expect(await actions.updateSurveyLinkUrl({ id, url: FORM })).toMatchObject({
      success: false,
    });
  });

  it.each([
    ["a festival admin", "festival_admin"],
    ["a participant", "user"],
    ["nobody signed in", null],
  ])("lets %s change nothing", async (_, role) => {
    const slug = newSlug();
    await actions.createSurveyLink({ slug, url: FORM });
    const { id } = (await rowOf(slug))!;
    signInAs(role);
    const refused = { success: false, message: "No autorizado" };

    expect(
      await actions.createSurveyLink({ slug: newSlug(), url: FORM }),
    ).toEqual(refused);
    expect(await actions.updateSurveyLinkUrl({ id, url: OTHER_FORM })).toEqual(
      refused,
    );
    expect(await actions.deleteSurveyLink({ id })).toEqual(refused);
    expect(await rowOf(slug)).toMatchObject({ url: FORM });
    await expect(actions.listSurveyLinksForAdmin()).rejects.toThrow(
      role ? "REDIRECT /dashboard" : "REDIRECT /sign_in",
    );
  });

  it("sends nobody to a stored address the code no longer allows", async () => {
    const slug = newSlug();
    // Past the action, as a row written before a host left the list.
    await integrationDb!
      .insert(surveyLinks)
      .values({ slug, url: "https://forms.example/abc" });
    expect(await queries.resolveSurveyDestination(slug)).toBeNull();
    const listed = (await actions.listSurveyLinksForAdmin()).find(
      (link) => link.slug === slug,
    );
    expect(listed).toMatchObject({ allowed: false });
  });

  it("keeps anything but an https address and a plain name out of the table", async () => {
    await expect(
      integrationDb!
        .insert(surveyLinks)
        .values({ slug: newSlug(), url: "http://forms.gle/x" }),
    ).rejects.toThrow();
    await expect(
      integrationDb!
        .insert(surveyLinks)
        .values({ slug: `${MARK}-Bad Slug`, url: FORM }),
    ).rejects.toThrow();
  });

  it("lists the code's links, and lets a stored one of the same name win", async () => {
    const [builtinSlug, builtinUrl] = Object.entries(
      destinations.SURVEY_DESTINATIONS,
    )[0]!;
    // A seed or a run that died may hold the slug: set its row aside, so
    // the built-in is always what this test starts from, and put it back.
    const held = await rowOf(builtinSlug);
    await integrationDb!
      .delete(surveyLinks)
      .where(eq(surveyLinks.slug, builtinSlug));

    try {
      expect(await queries.resolveSurveyDestination(builtinSlug)).toBe(
        builtinUrl,
      );
      expect(
        (await actions.listSurveyLinksForAdmin()).find(
          (link) => link.slug === builtinSlug,
        ),
      ).toEqual({
        id: null,
        slug: builtinSlug,
        url: builtinUrl,
        source: "builtin",
        allowed: true,
        updatedAt: null,
      });

      await actions.createSurveyLink({ slug: builtinSlug, url: OTHER_FORM });
      expect(await queries.resolveSurveyDestination(builtinSlug)).toBe(
        OTHER_FORM,
      );
      const listed = (await actions.listSurveyLinksForAdmin()).filter(
        (link) => link.slug === builtinSlug,
      );
      expect(listed).toHaveLength(1);
      expect(listed[0]).toMatchObject({ source: "stored", url: OTHER_FORM });
      const { id } = (await rowOf(builtinSlug))!;
      await actions.deleteSurveyLink({ id });
      expect(await queries.resolveSurveyDestination(builtinSlug)).toBe(
        builtinUrl,
      );
    } finally {
      await integrationDb!
        .delete(surveyLinks)
        .where(eq(surveyLinks.slug, builtinSlug));
      if (held) await integrationDb!.insert(surveyLinks).values(held);
    }
  });
});
