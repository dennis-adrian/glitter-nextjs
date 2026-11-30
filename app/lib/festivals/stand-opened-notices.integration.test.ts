// @vitest-environment node

import { and, eq, inArray } from "drizzle-orm";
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
  festivalSectors,
  festivalStandsAvailableReminders,
  festivalTermsDocuments,
  festivalTermsVersions,
  festivals,
  notificationCampaigns,
  notifications,
  profileSubcategories,
  reservationParticipants,
  standReservations,
  stands,
  standSubcategories,
  subcategories,
  userRequests,
  users,
} from "@/db/schema";

const {
  requireAdminOrFestivalAdmin,
  getCurrentUserProfile,
  after,
  revalidatePath,
  failNotify,
} = vi.hoisted(() => ({
  requireAdminOrFestivalAdmin: vi.fn(),
  getCurrentUserProfile: vi.fn(),
  after: vi.fn(),
  revalidatePath: vi.fn(),
  failNotify: { on: false },
}));

vi.mock("server-only", () => ({}));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after,
}));
vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  revalidatePath,
}));
vi.mock("@/app/lib/users/helpers", () => ({
  requireAdminOrFestivalAdmin,
  getCurrentUserProfile,
}));
// A send that breaks halfway, to show the stand change it follows stays.
vi.mock("@/app/lib/notifications/notify", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/app/lib/notifications/notify")>();
  return {
    ...actual,
    notifyMany: (...args: Parameters<typeof actual.notifyMany>) => {
      if (failNotify.on) throw new Error("notify failed");
      return actual.notifyMany(...args);
    },
  };
});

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

let standActions: typeof import("@/app/api/stands/actions");
let subcategoryActions: typeof import("@/app/lib/stands/subcategory-actions");
let noticeActions: typeof import("@/app/lib/festivals/stand-opened-notice-actions");
let reminderActions: typeof import("@/app/lib/festivals/stands-available-actions");
let reminders: typeof import("@/app/lib/festivals/stands-available-reminders");

const KIND = "festival_stand_opened";
const HOUR = 60 * 60 * 1000;
const ALL = { email: true, inApp: true, push: true };

type Category = "illustration" | "gastronomy" | "entrepreneurship";
type Opening = NonNullable<
  Awaited<ReturnType<typeof import("@/app/api/stands/actions").updateStand>>["opening"]
>;

const created = {
  festivals: [] as number[],
  users: [] as number[],
  subcategories: [] as number[],
};

function tag() {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

describeDatabase("stand-opened notices", () => {
  const subcategoryIds = {} as Record<Category, number>;
  let otherIllustrationSubcategoryId: number;
  let termsDocumentId: number;
  let termsVersionId: number;
  let admin: typeof users.$inferSelect;

  beforeAll(async () => {
    process.env.POSTGRES_URL = testDatabaseUrl;
    process.env.CLERK_SECRET_KEY ??= "integration-test";
    process.env.RESEND_API_KEY ??= "integration-test";
    process.env.UPLOADTHING_TOKEN ??= "integration-test";

    standActions = await import("@/app/api/stands/actions");
    subcategoryActions = await import("@/app/lib/stands/subcategory-actions");
    noticeActions = await import(
      "@/app/lib/festivals/stand-opened-notice-actions"
    );
    reminderActions = await import(
      "@/app/lib/festivals/stands-available-actions"
    );
    reminders = await import("@/app/lib/festivals/stands-available-reminders");

    const result = await pool!.query<{ trigger: string | null }>(
      `select column_name as trigger from information_schema.columns
       where table_name = 'festival_stands_available_reminders'
         and column_name = 'trigger'`,
    );
    if (!result.rows[0]?.trigger) {
      throw new Error(
        "TEST_DATABASE_URL is safe but unmigrated; apply Drizzle migrations first.",
      );
    }

    const db = integrationDb!;
    for (const category of [
      "illustration",
      "gastronomy",
      "entrepreneurship",
    ] as const) {
      const [row] = await db
        .insert(subcategories)
        .values({ label: `Opened ${category} ${tag()}`, category })
        .returning();
      subcategoryIds[category] = row!.id;
      created.subcategories.push(row!.id);
    }
    const [other] = await db
      .insert(subcategories)
      .values({ label: `Opened other ${tag()}`, category: "illustration" })
      .returning();
    otherIllustrationSubcategoryId = other!.id;
    created.subcategories.push(other!.id);

    const [document] = await db
      .insert(festivalTermsDocuments)
      .values({ slug: `opened-terms-${tag()}` })
      .returning();
    termsDocumentId = document!.id;
    const [version] = await db
      .insert(festivalTermsVersions)
      .values({ documentId: document!.id, versionNumber: 1 })
      .returning();
    termsVersionId = version!.id;
  }, 60_000);

  afterEach(async () => {
    requireAdminOrFestivalAdmin.mockReset();
    getCurrentUserProfile.mockReset();
    after.mockReset();
    failNotify.on = false;
    const db = integrationDb!;
    const festivalIds = created.festivals.splice(0);
    if (festivalIds.length > 0) {
      const rows = await db
        .select({ campaignId: festivalStandsAvailableReminders.campaignId })
        .from(festivalStandsAvailableReminders)
        .where(
          inArray(festivalStandsAvailableReminders.festivalId, festivalIds),
        );
      await db
        .delete(userRequests)
        .where(inArray(userRequests.festivalId, festivalIds));
      await db
        .delete(standReservations)
        .where(inArray(standReservations.festivalId, festivalIds));
      await db.delete(stands).where(inArray(stands.festivalId, festivalIds));
      await db
        .delete(festivalSectors)
        .where(inArray(festivalSectors.festivalId, festivalIds));
      await db.delete(festivals).where(inArray(festivals.id, festivalIds));
      if (rows.length > 0) {
        await db.delete(notificationCampaigns).where(
          inArray(
            notificationCampaigns.id,
            rows.map((row) => row.campaignId),
          ),
        );
      }
    }
    const userIds = created.users.splice(0);
    if (userIds.length > 0) {
      await db.delete(users).where(inArray(users.id, userIds));
    }
  });

  afterAll(async () => {
    const db = integrationDb!;
    await db
      .delete(festivalTermsVersions)
      .where(eq(festivalTermsVersions.id, termsVersionId));
    await db
      .delete(festivalTermsDocuments)
      .where(eq(festivalTermsDocuments.id, termsDocumentId));
    const ids = created.subcategories.splice(0);
    if (ids.length > 0) {
      await db.delete(subcategories).where(inArray(subcategories.id, ids));
    }
    await pool?.end();
  });

  type StandSpec = {
    category: Category;
    status?: (typeof stands.$inferInsert)["status"];
    onlyFor?: number[];
  };

  async function makeFestival(
    standSpecs: StandSpec[],
    values: Partial<typeof festivals.$inferInsert> = {},
  ) {
    const db = integrationDb!;
    const [festival] = await db
      .insert(festivals)
      .values({
        name: `Opened ${tag()}`,
        status: "active",
        festivalType: "glitter",
        reservationsStartDate: new Date(Date.now() - 3 * HOUR),
        ...values,
      })
      .returning();
    created.festivals.push(festival!.id);
    const [sector] = await db
      .insert(festivalSectors)
      .values({ name: "Galería", festivalId: festival!.id })
      .returning();
    const standIds: number[] = [];
    for (const [index, spec] of standSpecs.entries()) {
      const [stand] = await db
        .insert(stands)
        .values({
          label: "S",
          standNumber: index + 1,
          standCategory: spec.category,
          status: spec.status ?? "available",
          festivalId: festival!.id,
          festivalSectorId: sector!.id,
        })
        .returning();
      standIds.push(stand!.id);
      for (const subcategoryId of spec.onlyFor ?? []) {
        await db
          .insert(standSubcategories)
          .values({ standId: stand!.id, subcategoryId });
      }
    }
    admin = await makeUser(festival!.id, {
      requestStatus: null,
      values: { role: "admin" },
    });
    requireAdminOrFestivalAdmin.mockResolvedValue(admin);
    getCurrentUserProfile.mockResolvedValue(admin);
    return { festival: festival!, sectorId: sector!.id, standIds };
  }

  async function makeUser(
    festivalId: number,
    {
      category = "illustration",
      requestStatus = "accepted",
      subcategoryId,
      values = {},
    }: {
      category?: Category;
      requestStatus?: "accepted" | null;
      subcategoryId?: number;
      values?: Partial<typeof users.$inferInsert>;
    } = {},
  ) {
    const db = integrationDb!;
    const t = tag();
    const [user] = await db
      .insert(users)
      .values({
        clerkId: `clerk-opened-${t}`,
        email: `opened-${t}@example.test`,
        status: "verified",
        category,
        ...values,
      })
      .returning();
    created.users.push(user!.id);
    await db.insert(profileSubcategories).values({
      profileId: user!.id,
      subcategoryId: subcategoryId ?? subcategoryIds[category],
    });
    if (requestStatus) {
      await db.insert(userRequests).values({
        userId: user!.id,
        festivalId,
        type: "festival_participation",
        status: requestStatus,
        termsVersionId,
      });
    }
    return user!;
  }

  async function reserve(standId: number, festivalId: number, userId: number) {
    const [reservation] = await integrationDb!
      .insert(standReservations)
      .values({ standId, festivalId, status: "accepted", ownerUserId: userId })
      .returning();
    await integrationDb!
      .insert(reservationParticipants)
      .values({ userId, reservationId: reservation!.id });
  }

  async function enable(standId: number) {
    const [stand] = await integrationDb!
      .select()
      .from(stands)
      .where(eq(stands.id, standId));
    return standActions.updateStand({
      id: standId,
      label: stand!.label ?? "S",
      standNumber: stand!.standNumber,
      status: "available",
    });
  }

  function send(opening: Opening, requestId: string = crypto.randomUUID()) {
    return noticeActions.sendStandOpenedNotice({
      festivalId: opening.festivalId,
      requestId,
      stands: opening.stands.map((stand) => ({
        id: stand.id,
        triggers: stand.triggers,
      })),
      audience: "terms_accepted",
      channels: ALL,
    });
  }

  async function itemsFor(festivalId: number) {
    const rows = await reminders.fetchStandsAvailableReminders(festivalId);
    if (rows.length === 0) return [];
    return integrationDb!
      .select({
        userId: notifications.userId,
        title: notifications.title,
        body: notifications.body,
        data: notifications.data,
      })
      .from(notifications)
      .where(
        and(
          eq(notifications.kind, KIND),
          inArray(
            notifications.campaignId,
            rows.map((row) => row.campaignId),
          ),
        ),
      );
  }

  it("enabling a stand offers the notice, and it reaches only who can take it", async () => {
    const { festival, standIds } = await makeFestival([
      { category: "illustration", status: "disabled" },
      { category: "illustration", status: "reserved" },
    ]);
    const illustrator = await makeUser(festival.id);
    const cook = await makeUser(festival.id, { category: "gastronomy" });
    const holder = await makeUser(festival.id);
    await reserve(standIds[1]!, festival.id, holder.id);

    const saved = await enable(standIds[0]!);
    expect(saved).toMatchObject({ success: true });
    expect(saved.opening).toEqual({
      festivalId: festival.id,
      stands: [
        {
          id: standIds[0],
          label: "S1",
          category: "illustration",
          triggers: ["enabled"],
        },
      ],
    });

    const preview = await noticeActions.fetchStandOpenedNoticePreview({
      festivalId: festival.id,
      standIds: [standIds[0]!],
    });
    expect(preview).toMatchObject({
      success: true,
      preview: {
        categories: [{ category: "illustration", stands: 1, labels: ["S1"] }],
        audiences: { terms_accepted: { recipients: 1 } },
        recent: [],
      },
    });

    expect(await send(saved.opening!)).toMatchObject({
      success: true,
      alreadySent: false,
      recipients: 1,
    });
    expect(after).toHaveBeenCalledOnce();
    const items = await itemsFor(festival.id);
    expect(items.map((item) => item.userId)).toEqual([illustrator.id]);
    expect(items[0]).toMatchObject({
      title: `Se habilitó un espacio de Ilustración en ${festival.name}`,
      data: { category: "illustration", stands: 1 },
    });
    for (const user of [cook, holder]) {
      expect(items.some((item) => item.userId === user.id)).toBe(false);
    }

    const [history] = await reminders.fetchStandsAvailableReminders(
      festival.id,
    );
    expect(history).toMatchObject({
      trigger: "stand_opened",
      triggerDetail: "Habilitó S1",
      categories: ["illustration"],
      recipients: 1,
    });
  });

  it("a category change tells only the new category", async () => {
    const { festival, standIds } = await makeFestival([
      { category: "gastronomy" },
      // Gastronomy keeps a free stand: the manual reminder would tell them.
      { category: "gastronomy" },
    ]);
    const entrepreneur = await makeUser(festival.id, {
      category: "entrepreneurship",
    });
    const cook = await makeUser(festival.id, { category: "gastronomy" });

    const saved = await standActions.updateStand({
      id: standIds[0]!,
      label: "S",
      standNumber: 1,
      status: "available",
      standCategory: "entrepreneurship",
    });
    expect(saved.opening?.stands).toEqual([
      expect.objectContaining({
        category: "entrepreneurship",
        triggers: ["category_changed"],
      }),
    ]);
    expect(await send(saved.opening!)).toMatchObject({
      success: true,
      recipients: 1,
    });
    const items = await itemsFor(festival.id);
    expect(items.map((item) => item.userId)).toEqual([entrepreneur.id]);
    expect(items.some((item) => item.userId === cook.id)).toBe(false);
  });

  it("creating reservable stands and loosening subcategories also offer it", async () => {
    const { festival, sectorId, standIds } = await makeFestival([
      {
        category: "illustration",
        onlyFor: [otherIllustrationSubcategoryId],
      },
    ]);

    const createdStands = await standActions.createStands({
      sectorId,
      festivalId: festival.id,
      label: "N",
      count: 2,
      startNumber: 1,
      status: "available",
    });
    expect(createdStands.opening?.stands).toEqual([
      expect.objectContaining({ label: "N1", triggers: ["created"] }),
      expect.objectContaining({ label: "N2", triggers: ["created"] }),
    ]);
    const disabledNew = await standActions.createStands({
      sectorId,
      festivalId: festival.id,
      label: "D",
      count: 1,
      startNumber: 1,
    });
    expect(disabledNew.opening).toBeNull();

    // Narrowing is not an opening; widening is.
    const narrowed = await subcategoryActions.addStandSubcategory(
      createdStands.stands[0]!.id,
      subcategoryIds.illustration,
      festival.id,
    );
    expect(narrowed).toMatchObject({ success: true, opening: null });
    const widened = await subcategoryActions.removeStandSubcategory(
      standIds[0]!,
      otherIllustrationSubcategoryId,
      festival.id,
    );
    expect(widened.opening?.stands).toEqual([
      expect.objectContaining({
        id: standIds[0],
        triggers: ["subcategories_loosened"],
      }),
    ]);
    const bulk = await subcategoryActions.setStandSubcategoriesBulk(
      [createdStands.stands[0]!.id],
      [subcategoryIds.illustration, otherIllustrationSubcategoryId],
      festival.id,
    );
    expect(bulk.opening?.stands).toEqual([
      expect.objectContaining({ triggers: ["subcategories_loosened"] }),
    ]);
  });

  it("is not offered when the festival is inactive, closed, or the stand stays unavailable", async () => {
    const { festival: draft, standIds: draftStands } = await makeFestival(
      [{ category: "illustration", status: "disabled" }],
      { status: "draft" },
    );
    expect((await enable(draftStands[0]!)).opening).toBeNull();

    const { festival: upcoming, standIds: upcomingStands } =
      await makeFestival([{ category: "illustration", status: "disabled" }], {
        reservationsStartDate: new Date(Date.now() + HOUR),
      });
    expect((await enable(upcomingStands[0]!)).opening).toBeNull();
    // The server refuses even if a client asks anyway.
    expect(
      await noticeActions.fetchStandOpenedNoticePreview({
        festivalId: upcoming.id,
        standIds: upcomingStands,
      }),
    ).toMatchObject({ success: false });
    expect(
      await send({
        festivalId: draft.id,
        stands: [
          {
            id: draftStands[0]!,
            label: "S1",
            category: "illustration",
            triggers: ["enabled"],
          },
        ],
      }),
    ).toMatchObject({
      success: false,
      message: "El festival no está activo: no se puede avisar.",
    });

    const { festival: open, standIds } = await makeFestival([
      { category: "illustration", status: "disabled" },
      { category: "illustration", status: "disabled" },
    ]);
    const held = await standActions.updateStand({
      id: standIds[0]!,
      label: "S",
      standNumber: 1,
      status: "held",
    });
    expect(held).toMatchObject({ success: true, opening: null });
    const noCategory = await standActions.updateStand({
      id: standIds[1]!,
      label: "S",
      standNumber: 2,
      status: "available",
      standCategory: "none",
    });
    expect(noCategory).toMatchObject({ success: true, opening: null });
    expect(
      await reminders.fetchStandsAvailableReminders(open.id),
    ).toEqual([]);
  });

  it("a bulk save is one notice, one item per person, by category", async () => {
    const { festival, standIds } = await makeFestival([
      { category: "illustration", status: "disabled" },
      { category: "illustration", status: "disabled" },
      { category: "gastronomy", status: "disabled" },
      { category: "entrepreneurship", status: "reserved" },
    ]);
    const illustrator = await makeUser(festival.id);
    const cook = await makeUser(festival.id, { category: "gastronomy" });

    const saved = await standActions.bulkUpdateStands({
      festivalId: festival.id,
      standIds,
      patch: { status: "available" },
    });
    expect(saved.opening?.stands.map((stand) => stand.id)).toEqual(
      standIds.slice(0, 3),
    );
    expect(await send(saved.opening!)).toMatchObject({
      success: true,
      recipients: 2,
    });

    const history = await reminders.fetchStandsAvailableReminders(festival.id);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      triggerDetail: "Habilitó S1, S2 y S3",
      categories: ["illustration", "gastronomy"],
    });
    const items = await itemsFor(festival.id);
    expect(items).toHaveLength(2);
    expect(items.find((item) => item.userId === illustrator.id)).toMatchObject({
      title: `Se habilitaron espacios de Ilustración en ${festival.name}`,
      data: { category: "illustration", stands: 2 },
    });
    expect(items.find((item) => item.userId === cook.id)).toMatchObject({
      data: { category: "gastronomy", stands: 1 },
    });
  });

  it("with nobody to tell, says so and sends nothing", async () => {
    const { festival, standIds } = await makeFestival([
      { category: "entrepreneurship", status: "disabled" },
    ]);
    const saved = await enable(standIds[0]!);
    const preview = await noticeActions.fetchStandOpenedNoticePreview({
      festivalId: festival.id,
      standIds,
    });
    expect(preview).toMatchObject({
      success: true,
      preview: { audiences: { terms_accepted: { recipients: 0 } } },
    });
    expect(await send(saved.opening!)).toMatchObject({
      success: false,
      message: expect.stringContaining("No hay a quién avisar"),
    });
    expect(await reminders.fetchStandsAvailableReminders(festival.id)).toEqual(
      [],
    );
    expect(after).not.toHaveBeenCalled();
  });

  it("warns about a recent send for the category, from either trigger", async () => {
    const { festival, standIds } = await makeFestival([
      { category: "illustration", status: "disabled" },
      { category: "gastronomy", status: "disabled" },
      { category: "gastronomy" },
    ]);
    await makeUser(festival.id);
    await makeUser(festival.id, { category: "gastronomy" });

    const first = await enable(standIds[0]!);
    expect(await send(first.opening!)).toMatchObject({ success: true });

    let preview = await noticeActions.fetchStandOpenedNoticePreview({
      festivalId: festival.id,
      standIds: [standIds[0]!],
    });
    expect(preview.success && preview.preview.recent).toEqual([
      expect.objectContaining({
        trigger: "stand_opened",
        categories: ["illustration"],
        sentByName: null,
      }),
    ]);
    expect(preview.success && preview.preview.repeatWindowMinutes).toBe(60);

    // Gastronomy was not told by that one; a manual reminder does tell it.
    preview = await noticeActions.fetchStandOpenedNoticePreview({
      festivalId: festival.id,
      standIds: [standIds[2]!],
    });
    expect(preview.success && preview.preview.recent).toEqual([]);
    expect(
      await reminderActions.sendStandsAvailableReminder({
        festivalId: festival.id,
        requestId: crypto.randomUUID(),
        audience: "terms_accepted",
        channels: ALL,
      }),
    ).toMatchObject({ success: true });
    preview = await noticeActions.fetchStandOpenedNoticePreview({
      festivalId: festival.id,
      standIds: [standIds[2]!],
    });
    expect(preview.success && preview.preview.recent).toEqual([
      expect.objectContaining({
        trigger: "manual",
        categories: ["gastronomy"],
      }),
    ]);

    // Outside the window, nothing to warn about.
    await integrationDb!
      .update(festivalStandsAvailableReminders)
      .set({ createdAt: new Date(Date.now() - 2 * HOUR) })
      .where(eq(festivalStandsAvailableReminders.festivalId, festival.id));
    preview = await noticeActions.fetchStandOpenedNoticePreview({
      festivalId: festival.id,
      standIds: [standIds[0]!, standIds[2]!],
    });
    expect(preview.success && preview.preview.recent).toEqual([]);
  });

  it("a double submit is one send", async () => {
    const { festival, standIds } = await makeFestival([
      { category: "illustration", status: "disabled" },
    ]);
    await makeUser(festival.id);
    const saved = await enable(standIds[0]!);
    const requestId = crypto.randomUUID();
    const [a, b] = await Promise.all([
      send(saved.opening!, requestId),
      send(saved.opening!, requestId),
    ]);
    expect([a, b]).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ success: true, alreadySent: false }),
        expect.objectContaining({ success: true, alreadySent: true }),
      ]),
    );
    expect(
      await reminders.fetchStandsAvailableReminders(festival.id),
    ).toHaveLength(1);
    expect(await itemsFor(festival.id)).toHaveLength(1);
  });

  it("a failed send leaves the stand change committed", async () => {
    const { festival, standIds } = await makeFestival([
      { category: "illustration", status: "disabled" },
    ]);
    await makeUser(festival.id);
    const saved = await enable(standIds[0]!);
    expect(saved.success).toBe(true);

    failNotify.on = true;
    const result = await send(saved.opening!);
    expect(result).toMatchObject({
      success: false,
      message: expect.stringContaining("El cambio del espacio ya quedó guardado"),
    });
    const [stand] = await integrationDb!
      .select({ status: stands.status })
      .from(stands)
      .where(eq(stands.id, standIds[0]!));
    expect(stand!.status).toBe("available");
    // The campaign rolled back whole: nothing half-written to deliver.
    expect(await reminders.fetchStandsAvailableReminders(festival.id)).toEqual(
      [],
    );
    expect(after).not.toHaveBeenCalled();

    // And it can be retried.
    failNotify.on = false;
    expect(await send(saved.opening!)).toMatchObject({ success: true });
  });

  it("a stand taken between the save and the send tells nobody", async () => {
    const { festival, standIds } = await makeFestival([
      { category: "illustration", status: "disabled" },
      { category: "illustration", status: "disabled" },
    ]);
    await makeUser(festival.id);
    const holder = await makeUser(festival.id);
    const saved = await standActions.bulkUpdateStands({
      festivalId: festival.id,
      standIds,
      patch: { status: "available" },
    });

    // Someone reserves the first one before the admin confirms.
    await integrationDb!
      .update(stands)
      .set({ status: "reserved" })
      .where(eq(stands.id, standIds[0]!));
    await reserve(standIds[0]!, festival.id, holder.id);
    const partial = await noticeActions.fetchStandOpenedNoticePreview({
      festivalId: festival.id,
      standIds,
    });
    expect(partial).toMatchObject({
      success: true,
      preview: {
        categories: [{ category: "illustration", stands: 1, labels: ["S2"] }],
        audiences: { terms_accepted: { recipients: 1 } },
      },
    });

    // Then the second, too: nothing is left to announce.
    await integrationDb!
      .update(stands)
      .set({ status: "reserved" })
      .where(eq(stands.id, standIds[1]!));
    expect(await send(saved.opening!)).toEqual({
      success: false,
      message:
        "El espacio ya no está disponible (alguien lo reservó o cambió): no se envió ningún aviso.",
    });
    expect(await reminders.fetchStandsAvailableReminders(festival.id)).toEqual(
      [],
    );
  });

  it("refuses non-admins and stands of another festival", async () => {
    const { festival, standIds } = await makeFestival([
      { category: "illustration", status: "disabled" },
    ]);
    const { festival: other } = await makeFestival([
      { category: "illustration" },
    ]);
    await makeUser(festival.id);
    const saved = await enable(standIds[0]!);

    requireAdminOrFestivalAdmin.mockResolvedValue(null);
    expect(await send(saved.opening!)).toEqual({
      success: false,
      message: "No autorizado",
    });
    requireAdminOrFestivalAdmin.mockResolvedValue(admin);
    expect(
      await send({ ...saved.opening!, festivalId: other.id }),
    ).toMatchObject({ success: false });
    expect(await reminders.fetchStandsAvailableReminders(other.id)).toEqual(
      [],
    );
  });
});
