// @vitest-environment node

import { eq, inArray, like, or } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import * as schema from "@/db/schema";
import {
  programSessions,
  sessionOccurrences,
  sessionPurchaseLines,
  sessionPurchases,
  sessionTickets,
  users,
} from "@/db/schema";

/**
 * "One person, one seat per occurrence" against a real database: what the
 * partial unique indexes on `session_tickets` let through, and that the check
 * checkout runs first agrees with them. A guest is an address plus a name, so
 * a parent can enroll each child under the one email they have.
 */

vi.mock("server-only", () => ({}));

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

type InventoryQueries = typeof import("@/app/lib/programs/inventory-queries");
type Registration = typeof import("@/app/lib/programs/registration");
type AppDb = typeof import("@/db");
let inventory: InventoryQueries;
let registration: Registration;
let app: AppDb;

/** On every address, Clerk id and key a test makes, for cleanup. */
const MARK = `seat-it-${Math.random().toString(36).slice(2, 10)}`;
const PATTERN = `%${MARK}%`;
const created = { users: [] as number[] };

function suffix() {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function address(label: string) {
  return `${label}-${MARK}-${suffix()}@example.test`;
}

function key(label: string) {
  return `${label}-${MARK}-${suffix()}`;
}

async function makeUser(label: string) {
  const [user] = await integrationDb!
    .insert(users)
    .values({
      clerkId: key(`clerk-${label}`),
      email: address(label),
      displayName: `Persona ${label}`,
    })
    .returning();
  created.users.push(user.id);
  return user;
}

async function makeOccurrence() {
  const db = integrationDb!;
  const startsAt = new Date(Date.now() + 30 * 86_400_000);
  const [session] = await db
    .insert(programSessions)
    .values({ slug: key("taller"), title: "Taller", type: "workshop" })
    .returning({ id: programSessions.id });
  const [occurrence] = await db
    .insert(sessionOccurrences)
    .values({
      sessionId: session.id,
      startsAt,
      endsAt: new Date(startsAt.getTime() + 3_600_000),
    })
    .returning({ id: sessionOccurrences.id });
  return { sessionId: session.id, occurrenceId: occurrence.id, startsAt };
}

async function makeTicket(input: {
  occurrence: Awaited<ReturnType<typeof makeOccurrence>>;
  userId?: number;
  name: string;
  email: string;
  status?: "valid" | "cancelled";
}) {
  const db = integrationDb!;
  const now = new Date();
  const [purchase] = await db
    .insert(sessionPurchases)
    .values({
      ...(input.userId
        ? { userId: input.userId }
        : {
            guestName: input.name,
            guestEmail: input.email,
            guestPhone: "70000000",
          }),
      accessTokenHash: key("token"),
      paymentMode: "free",
      buyerEligibility: "public",
      eligibilityEvaluatedAt: now,
      eligibilitySnapshot: {},
      subtotalAmount: 0,
      totalAmount: 0,
      noRefundPolicyVersion: "v1",
      noRefundPolicyAcceptedAt: now,
      idempotencyKey: key("purchase"),
    })
    .returning({ id: sessionPurchases.id });
  const [line] = await db
    .insert(sessionPurchaseLines)
    .values({
      purchaseId: purchase.id,
      occurrenceId: input.occurrence.occurrenceId,
      sessionId: input.occurrence.sessionId,
      unitPrice: 0,
      basePrice: 0,
      existingPrice: 0,
      discountAmount: 0,
      priceBasis: "public",
      pricingSnapshot: {},
      sessionTitleSnapshot: "Taller",
      occurrenceStartsAtSnapshot: input.occurrence.startsAt,
    })
    .returning({ id: sessionPurchaseLines.id });
  const [ticket] = await db
    .insert(sessionTickets)
    .values({
      purchaseLineId: line.id,
      occurrenceId: input.occurrence.occurrenceId,
      code: key("qr"),
      status: input.status ?? "valid",
      cancelledAt: input.status === "cancelled" ? now : null,
      attendeeUserId: input.userId ?? null,
      attendeeName: input.name,
      attendeeEmail: input.email,
    })
    .returning({ id: sessionTickets.id });
  return ticket.id;
}

/** Whether the insert died on a "one person, one seat" index. */
async function isRefused(insert: Promise<unknown>) {
  try {
    await insert;
    return false;
  } catch (error) {
    if (!registration.isDuplicateAttendeeTicketError(error)) throw error;
    return true;
  }
}

function holdsSeat(
  occurrence: Awaited<ReturnType<typeof makeOccurrence>>,
  attendee: { userId: number | null; name: string; email: string },
) {
  return inventory.hasValidTicketFor(
    integrationDb!,
    occurrence.occurrenceId,
    attendee,
  );
}

describeDatabase("one person, one seat per occurrence", () => {
  beforeAll(async () => {
    process.env.POSTGRES_URL = testDatabaseUrl;
    process.env.CLERK_SECRET_KEY ??= "sk_test_integration";
    process.env.RESEND_API_KEY ??= "integration-test";
    process.env.UPLOADTHING_TOKEN ??= "integration-test";

    inventory = await import("@/app/lib/programs/inventory-queries");
    registration = await import("@/app/lib/programs/registration");
    app = await import("@/db");

    const result = await pool!.query<{ index: string | null }>(
      "select to_regclass('public.session_tickets_occurrence_attendee_email_name_idx')::text as index",
    );
    if (!result.rows[0]?.index) {
      throw new Error(
        "TEST_DATABASE_URL is safe but behind; apply Drizzle migrations first.",
      );
    }
  }, 60_000);

  afterEach(async () => {
    const db = integrationDb!;
    // Purchases take their lines and tickets with them, and have to go
    // before the occurrences and the users they hold on to.
    await db
      .delete(sessionPurchases)
      .where(like(sessionPurchases.idempotencyKey, PATTERN));
    await db.delete(programSessions).where(like(programSessions.slug, PATTERN));
    const userIds = created.users.splice(0);
    await db
      .delete(users)
      .where(
        or(
          like(users.clerkId, PATTERN),
          userIds.length > 0 ? inArray(users.id, userIds) : undefined,
        ),
      );
  });

  afterAll(async () => {
    await app?.pool.end();
    await pool?.end();
  });

  it("seats two children under one parent's address", async () => {
    const occurrence = await makeOccurrence();
    const email = address("mama");
    await makeTicket({ occurrence, name: "Lucía Rojas", email });

    expect(
      await holdsSeat(occurrence, { userId: null, name: "Mateo Rojas", email }),
    ).toBe(false);
    expect(
      await isRefused(makeTicket({ occurrence, name: "Mateo Rojas", email })),
    ).toBe(false);
  });

  it("refuses the same name and address twice, whatever the case or padding", async () => {
    const occurrence = await makeOccurrence();
    const email = address("mama");
    await makeTicket({ occurrence, name: "Lucía Rojas", email });

    const again = {
      name: "  LUCÍA rojas ",
      email: email.toUpperCase(),
    };
    expect(await holdsSeat(occurrence, { userId: null, ...again })).toBe(true);
    expect(await isRefused(makeTicket({ occurrence, ...again }))).toBe(true);
  });

  it("lets the same child take another occurrence, or the seat a cancelled ticket freed", async () => {
    const occurrence = await makeOccurrence();
    const other = await makeOccurrence();
    const child = { name: "Lucía Rojas", email: address("mama") };
    await makeTicket({ occurrence, ...child, status: "cancelled" });

    expect(await holdsSeat(occurrence, { userId: null, ...child })).toBe(false);
    expect(await isRefused(makeTicket({ occurrence, ...child }))).toBe(false);
    expect(await holdsSeat(other, { userId: null, ...child })).toBe(false);
    expect(await isRefused(makeTicket({ occurrence: other, ...child }))).toBe(
      false,
    );
  });

  it("keeps an account to one seat, even under another name", async () => {
    const occurrence = await makeOccurrence();
    const user = await makeUser("ana");
    await makeTicket({
      occurrence,
      userId: user.id,
      name: "Persona ana",
      email: user.email,
    });

    const renamed = { userId: user.id, name: "Otro Nombre", email: user.email };
    expect(await holdsSeat(occurrence, renamed)).toBe(true);
    expect(await isRefused(makeTicket({ occurrence, ...renamed }))).toBe(true);

    // The account holder's own address can still seat someone else as a guest.
    const child = { name: "Mateo Rojas", email: user.email };
    expect(await holdsSeat(occurrence, { userId: null, ...child })).toBe(false);
    expect(await isRefused(makeTicket({ occurrence, ...child }))).toBe(false);

    const seated = await integrationDb!
      .select({ id: sessionTickets.id })
      .from(sessionTickets)
      .where(eq(sessionTickets.occurrenceId, occurrence.occurrenceId));
    expect(seated).toHaveLength(2);
  });
});
