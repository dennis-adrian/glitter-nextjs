// @vitest-environment node

import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type { FeatureFlagVisibility } from "@/app/lib/feature_flags/definitions";
import * as schema from "@/db/schema";
import { featureFlagUserTargets, featureFlags, users } from "@/db/schema";

/**
 * The gate of the Programa de Apadrinamiento's admin with the helpers it
 * runs on in production: `requireAdmin` reading the profile's role and
 * `isFeatureEnabled` reading the stored flag and who is marked on it, both
 * against a real database. The other suites replace those two; here the only
 * thing replaced is Clerk's answer to "who is signed in".
 */

const session = vi.hoisted(() => ({ clerkId: null as string | null }));

vi.mock("server-only", () => ({}));
vi.mock("@/app/lib/impersonation/viewer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/app/lib/impersonation/viewer")>()),
  getViewerClerkId: async () => session.clerkId,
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

const FLAG_KEY = "mentorship_program";
type Role = "admin" | "festival_admin" | "user";

let access: typeof import("@/app/lib/mentorship/admin-access");
let queries: typeof import("@/app/lib/mentorship/admin-queries");
let actions: typeof import("@/app/lib/mentorship/admin-actions");

let flagId = 0;
/** The flag as this suite found it, put back when it ends. */
let visibilityBefore: FeatureFlagVisibility | null = null;
const createdUsers: number[] = [];

function suffix() {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** A profile with that role, optionally marked on the flag. */
async function createViewer(role: Role, options: { marked: boolean }) {
  const clerkId = `clerk-mentorship-access-${suffix()}`;
  const [user] = await integrationDb!
    .insert(users)
    .values({
      clerkId,
      email: `mentorship-access-${suffix()}@example.test`,
      displayName: `Acceso ${role}`,
      role,
      status: "verified",
    })
    .returning({ id: users.id });
  createdUsers.push(user!.id);
  if (options.marked) {
    await integrationDb!
      .insert(featureFlagUserTargets)
      .values({ flagId, userId: user!.id, note: "integration test" });
  }
  return { id: user!.id, clerkId };
}

async function setVisibility(visibility: FeatureFlagVisibility) {
  await integrationDb!
    .update(featureFlags)
    .set({ visibility })
    .where(eq(featureFlags.id, flagId));
}

const UNAUTHORIZED = {
  success: false,
  message: "No tenés permiso para ver las postulaciones.",
};

describeDatabase("mentorship admin access, on the real helpers", () => {
  beforeAll(async () => {
    process.env.POSTGRES_URL = testDatabaseUrl;
    process.env.CLERK_SECRET_KEY ??= "sk_test_integration";
    process.env.RESEND_API_KEY ??= "integration-test";
    process.env.UPLOADTHING_TOKEN ??= "integration-test";

    access = await import("@/app/lib/mentorship/admin-access");
    queries = await import("@/app/lib/mentorship/admin-queries");
    actions = await import("@/app/lib/mentorship/admin-actions");

    const [existing] = await integrationDb!
      .select()
      .from(featureFlags)
      .where(eq(featureFlags.key, FLAG_KEY));
    if (existing) {
      flagId = existing.id;
      visibilityBefore = existing.visibility;
    } else {
      const [created] = await integrationDb!
        .insert(featureFlags)
        .values({ key: FLAG_KEY, visibility: "hidden" })
        .returning({ id: featureFlags.id });
      flagId = created!.id;
    }
  }, 60_000);

  beforeEach(async () => {
    session.clerkId = null;
    await setVisibility("hidden");
  });

  afterAll(async () => {
    try {
      if (!integrationDb) return;
      {
        // The marks go with their users (cascade).
        if (createdUsers.length > 0) {
          await integrationDb
            .delete(users)
            .where(inArray(users.id, createdUsers));
        }
        if (visibilityBefore) await setVisibility(visibilityBefore);
        else if (flagId) {
          await integrationDb
            .delete(featureFlags)
            .where(eq(featureFlags.id, flagId));
        }
      }
    } finally {
      await pool?.end();
    }
  });

  /** What the gate, a read and a write answer to whoever is signed in. */
  async function isAdmitted(): Promise<boolean> {
    const viewer = await access.getMentorshipAdmin();
    const read = await queries.fetchMentorshipFestivalOptions().then(
      () => true,
      (error: unknown) => {
        expect(error).toBeInstanceOf(access.MentorshipAdminAccessError);
        return false;
      },
    );
    // A round that does not exist: an admitted admin is told so, and anyone
    // else gets no further than the gate.
    const write = await actions.addMentorshipApplicationNote({
      callId: 2_000_000_000,
      applicationId: 2_000_000_000,
      body: "Nota",
    });
    const wrote = write.message !== UNAUTHORIZED.message;
    expect(read).toBe(viewer !== null);
    expect(wrote).toBe(viewer !== null);
    return viewer !== null;
  }

  describe("while the flag is hidden", () => {
    it("admits a global admin who is marked on the flag, as themselves", async () => {
      const admin = await createViewer("admin", { marked: true });
      session.clerkId = admin.clerkId;

      await expect(access.getMentorshipAdmin()).resolves.toMatchObject({
        id: admin.id,
        role: "admin",
      });
      await expect(access.assertMentorshipAdmin()).resolves.toMatchObject({
        id: admin.id,
      });
      expect(await isAdmitted()).toBe(true);
    });

    it("denies a festival admin even when marked on the flag", async () => {
      const festivalAdmin = await createViewer("festival_admin", {
        marked: true,
      });
      session.clerkId = festivalAdmin.clerkId;

      await expect(access.getMentorshipAdmin()).resolves.toBeNull();
      await expect(access.assertMentorshipAdmin()).rejects.toBeInstanceOf(
        access.MentorshipAdminAccessError,
      );
      await expect(access.requireMentorshipAdmin()).rejects.toThrow();
      expect(await isAdmitted()).toBe(false);
    });

    it("denies a global admin who is not marked", async () => {
      // Someone else is marked: a mark admits only its own user.
      await createViewer("admin", { marked: true });
      const admin = await createViewer("admin", { marked: false });
      session.clerkId = admin.clerkId;

      await expect(access.getMentorshipAdmin()).resolves.toBeNull();
      expect(await isAdmitted()).toBe(false);
    });

    it("denies a marked participant and someone signed out", async () => {
      const participant = await createViewer("user", { marked: true });
      session.clerkId = participant.clerkId;
      expect(await isAdmitted()).toBe(false);

      session.clerkId = null;
      expect(await isAdmitted()).toBe(false);
    });
  });

  it("once the flag is visible to staff, admits global admins only", async () => {
    await setVisibility("admin_only");
    const admin = await createViewer("admin", { marked: false });
    const festivalAdmin = await createViewer("festival_admin", {
      marked: false,
    });

    session.clerkId = admin.clerkId;
    expect(await isAdmitted()).toBe(true);

    // The flag itself is visible to a festival admin; the role still is not.
    session.clerkId = festivalAdmin.clerkId;
    expect(await isAdmitted()).toBe(false);
  });
});
