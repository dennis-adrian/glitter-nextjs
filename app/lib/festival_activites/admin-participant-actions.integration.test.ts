// @vitest-environment node

import { and, eq, inArray } from "drizzle-orm";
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
import {
  festivalActivities,
  festivalActivityDetails,
  festivalActivityParticipantProofs,
  festivalActivityParticipants,
  festivalActivityWaitlist,
  festivals,
  storageCleanupJobs,
  users,
} from "@/db/schema";

/**
 * Staff enrol participants and add or correct their proofs after the
 * registration window and the upload deadline closed. Every other enrolment
 * rule still holds.
 */

const { currentStaff, enqueueStorageCleanupJob, sendEmail } = vi.hoisted(
  () => ({
    currentStaff: vi.fn(),
    sendEmail: vi.fn(),
    enqueueStorageCleanupJob: vi.fn(async () => ({ id: 1 })),
  }),
);

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/app/vendors/resend", () => ({ sendEmail }));
vi.mock("@/app/emails/activity-waitlist-invitation", () => ({
  default: vi.fn(() => null),
}));
vi.mock("@/app/lib/uploadthing/storage", () => ({
  attemptStorageCleanupJob: vi.fn(),
  enqueueStorageCleanupJob,
}));
vi.mock("@/app/lib/users/helpers", () => ({
  getCurrentUserProfile: currentStaff,
  requireAdminOrFestivalAdmin: currentStaff,
  requireProfileOwnerOrAdmin: vi.fn(),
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

const DAY = 24 * 60 * 60 * 1000;

type Actions =
  typeof import("@/app/lib/festival_activites/admin-participant-actions");
let actions: Actions;
let signUploadReceipt: (typeof import("@/app/lib/uploadthing/upload-receipt"))["signUploadReceipt"];

type UserRow = typeof users.$inferSelect;

const festivalIds: number[] = [];
const userIds: number[] = [];

async function createUser(
  label: string,
  overrides: Partial<typeof users.$inferInsert> = {},
) {
  const suffix = `${label}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const [user] = await integrationDb!
    .insert(users)
    .values({
      clerkId: `admin-participants-${suffix}`,
      email: `admin-participants-${suffix}@example.test`,
      displayName: label,
      role: "user",
      status: "verified",
      category: "illustration",
      ...overrides,
    })
    .returning();
  userIds.push(user.id);
  return user;
}

let fixture: {
  activityId: number;
  /** Illustration only, one seat. */
  variant: number;
  /** Gastronomy only, unlimited. */
  gastronomyVariant: number;
  admin: UserRow;
  participant: UserRow;
};

async function participations(userId: number) {
  return integrationDb!
    .select()
    .from(festivalActivityParticipants)
    .where(eq(festivalActivityParticipants.userId, userId));
}

describeDatabase("staff tools for activity participants", () => {
  beforeAll(async () => {
    process.env.POSTGRES_URL = testDatabaseUrl;
    process.env.UPLOADTHING_TOKEN ??= "integration-test";
    actions =
      await import("@/app/lib/festival_activites/admin-participant-actions");
    ({ signUploadReceipt } =
      await import("@/app/lib/uploadthing/upload-receipt"));
  }, 60_000);

  beforeEach(async () => {
    const [festival] = await integrationDb!
      .insert(festivals)
      .values({
        name: `Admin participants ${Date.now()}`,
        status: "active",
        festivalType: "glitter",
      })
      .returning({ id: festivals.id });
    festivalIds.push(festival.id);

    // Both windows closed yesterday.
    const now = Date.now();
    const [activity] = await integrationDb!
      .insert(festivalActivities)
      .values({
        festivalId: festival.id,
        name: "Cuponera",
        type: "coupon_book",
        registrationStartDate: new Date(now - 10 * DAY),
        registrationEndDate: new Date(now - DAY),
        proofType: "both",
        proofUploadLimitDate: new Date(now - DAY),
      })
      .returning({ id: festivalActivities.id });

    const [variant, gastronomyVariant] = await integrationDb!
      .insert(festivalActivityDetails)
      .values([
        {
          activityId: activity.id,
          participationLimit: 1,
          category: "illustration",
        },
        { activityId: activity.id, category: "gastronomy" },
      ])
      .returning({ id: festivalActivityDetails.id });

    sendEmail.mockResolvedValue({
      data: { id: "email-1" },
      error: null,
      headers: null,
    });
    const admin = await createUser("admin", { role: "admin" });
    const participant = await createUser("participant");
    currentStaff.mockResolvedValue(admin);

    fixture = {
      activityId: activity.id,
      variant: variant.id,
      gastronomyVariant: gastronomyVariant.id,
      admin,
      participant,
    };
  });

  afterEach(async () => {
    vi.clearAllMocks();
    const db = integrationDb!;
    const leftoverFestivals = festivalIds.splice(0);
    if (leftoverFestivals.length > 0) {
      await db
        .delete(festivals)
        .where(inArray(festivals.id, leftoverFestivals));
    }
    const leftoverUsers = userIds.splice(0);
    if (leftoverUsers.length > 0) {
      await db.delete(users).where(inArray(users.id, leftoverUsers));
    }
  });

  afterAll(async () => {
    await pool?.end();
  });

  it("enrols a participant after the registration window closed", async () => {
    const { variant, participant } = fixture;

    const result = await actions.adminEnrollActivityParticipant(
      variant,
      participant.id,
    );

    expect(result.success).toBe(true);
    expect(result.emailFailed).toBeUndefined();
    const rows = await participations(participant.id);
    expect(rows).toHaveLength(1);
    expect(rows[0].detailsId).toBe(variant);

    // The participant hears about it, with the variant named.
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: [participant.email],
        subject: "Te inscribimos en la actividad - Cuponera",
      }),
    );
    const email = sendEmail.mock.calls[0][0].react;
    expect(email.props.variantLabel).toBe("Variante 1");
    // The upload deadline already passed: no reminder of it.
    expect(email.props.proofUploadLimitDate).toBeNull();
  });

  it("keeps the enrolment when its email fails, and says so", async () => {
    const { variant, participant } = fixture;
    sendEmail.mockResolvedValue({
      data: null,
      error: { message: "down" },
      headers: null,
    });

    const result = await actions.adminEnrollActivityParticipant(
      variant,
      participant.id,
    );

    expect(result.success).toBe(true);
    expect(result.emailFailed).toBe(true);
    expect(await participations(participant.id)).toHaveLength(1);
  });

  it("emails nobody when the enrolment is refused", async () => {
    const { gastronomyVariant, participant } = fixture;

    const result = await actions.adminEnrollActivityParticipant(
      gastronomyVariant,
      participant.id,
    );

    expect(result.success).toBe(false);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("refuses anyone who is not staff", async () => {
    const { variant, participant } = fixture;
    currentStaff.mockResolvedValue(null);

    const result = await actions.adminEnrollActivityParticipant(
      variant,
      participant.id,
    );

    expect(result.success).toBe(false);
    expect(await participations(participant.id)).toHaveLength(0);
  });

  it("keeps the category, seat and one-participation rules", async () => {
    const { activityId, variant, gastronomyVariant, participant } = fixture;

    const wrongCategory = await actions.adminEnrollActivityParticipant(
      gastronomyVariant,
      participant.id,
    );
    expect(wrongCategory.success).toBe(false);

    expect(
      (await actions.adminEnrollActivityParticipant(variant, participant.id))
        .success,
    ).toBe(true);
    // Another variant with room and the right category: refused only
    // because the participant is already in the activity.
    const [roomy] = await integrationDb!
      .insert(festivalActivityDetails)
      .values({ activityId, category: "illustration" })
      .returning({ id: festivalActivityDetails.id });
    const again = await actions.adminEnrollActivityParticipant(
      roomy.id,
      participant.id,
    );
    expect(again.success).toBe(false);
    expect(again.message).toMatch(/ya está inscrito/);
    expect(await participations(participant.id)).toHaveLength(1);

    const another = await createUser("another");
    const full = await actions.adminEnrollActivityParticipant(
      variant,
      another.id,
    );
    expect(full.success).toBe(false);
    expect(full.message).toMatch(/cupos/);
    expect(await participations(another.id)).toHaveLength(0);
  });

  it("lets waiters ahead take a free seat first", async () => {
    const { activityId, variant, participant } = fixture;
    await integrationDb!
      .update(festivalActivities)
      .set({ waitlistWindowMinutes: 60 })
      .where(eq(festivalActivities.id, activityId));
    const waiter = await createUser("waiter");
    await integrationDb!
      .insert(festivalActivityWaitlist)
      .values({ activityId, userId: waiter.id, position: 1 });

    const skipped = await actions.adminEnrollActivityParticipant(
      variant,
      participant.id,
    );
    expect(skipped.success).toBe(false);
    expect(skipped.message).toMatch(/lista de espera/);
    expect(await participations(participant.id)).toHaveLength(0);
    // The seat is offered to the waiter instead.
    const [entry] = await integrationDb!
      .select()
      .from(festivalActivityWaitlist)
      .where(eq(festivalActivityWaitlist.userId, waiter.id));
    expect(entry.notifiedForDetailId).toBe(variant);

    // The waiter holding that invitation may be added.
    const invited = await actions.adminEnrollActivityParticipant(
      variant,
      waiter.id,
    );
    expect(invited.success).toBe(true);
  });

  it("refuses a removed participant and an unverified profile", async () => {
    const { variant, participant } = fixture;
    await integrationDb!.insert(festivalActivityParticipants).values({
      detailsId: variant,
      userId: participant.id,
      removedAt: new Date(),
      removalReason: "Fuera de bases",
    });
    const removed = await actions.adminEnrollActivityParticipant(
      variant,
      participant.id,
    );
    expect(removed.success).toBe(false);
    expect(removed.message).toMatch(/removido/);

    const pending = await createUser("pending", { status: "pending" });
    const unverified = await actions.adminEnrollActivityParticipant(
      variant,
      pending.id,
    );
    expect(unverified.success).toBe(false);
  });

  it("puts nobody in a best stand variant without a category", async () => {
    const { activityId, participant } = fixture;
    await integrationDb!
      .update(festivalActivities)
      .set({ type: "best_stand" })
      .where(eq(festivalActivities.id, activityId));
    const [open] = await integrationDb!
      .insert(festivalActivityDetails)
      .values({ activityId, category: null })
      .returning({ id: festivalActivityDetails.id });

    const result = await actions.adminEnrollActivityParticipant(
      open.id,
      participant.id,
    );
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/categoría/);
    expect(await participations(participant.id)).toHaveLength(0);
  });

  it("does not review a proof again once its participant was removed", async () => {
    const { variant, participant } = fixture;
    const [participation] = await integrationDb!
      .insert(festivalActivityParticipants)
      .values({
        detailsId: variant,
        userId: participant.id,
        removedAt: new Date(),
        removalReason: "Fuera de bases",
      })
      .returning();
    const [proof] = await integrationDb!
      .insert(festivalActivityParticipantProofs)
      .values({ participationId: participation.id, promoDescription: "10%" })
      .returning();
    const { reviewActivityParticipantProof } =
      await import("@/app/lib/festival_activites/admin-actions");

    const result = await reviewActivityParticipantProof(
      proof.id,
      "rejected_removed",
      "Otra vez",
    );

    expect(result.success).toBe(false);
    expect(sendEmail).not.toHaveBeenCalled();
    const [after] = await integrationDb!
      .select()
      .from(festivalActivityParticipants)
      .where(eq(festivalActivityParticipants.id, participation.id));
    expect(after.removalReason).toBe("Fuera de bases");
  });

  it("refuses to enrol into a draft activity", async () => {
    const { activityId, variant, participant } = fixture;
    await integrationDb!
      .update(festivalActivities)
      .set({ isVisible: false })
      .where(eq(festivalActivities.id, activityId));

    const result = await actions.adminEnrollActivityParticipant(
      variant,
      participant.id,
    );
    expect(result.success).toBe(false);
    expect(await participations(participant.id)).toHaveLength(0);
  });

  it("adds and edits a text proof after the deadline, approved", async () => {
    const { variant, participant } = fixture;
    const [participation] = await integrationDb!
      .insert(festivalActivityParticipants)
      .values({ detailsId: variant, userId: participant.id })
      .returning();

    const added = await actions.adminSaveParticipantTextProof(
      participation.id,
      { promoDescription: "10% en stickers" },
    );
    expect(added.success).toBe(true);
    // Only when staff ask to notify.
    expect(sendEmail).not.toHaveBeenCalled();

    // A participant's pending text is corrected in place, not duplicated.
    await integrationDb!
      .update(festivalActivityParticipantProofs)
      .set({ proofStatus: "rejected_resubmit", adminFeedback: "Muy largo" })
      .where(
        eq(festivalActivityParticipantProofs.participationId, participation.id),
      );
    const edited = await actions.adminSaveParticipantTextProof(
      participation.id,
      {
        promoHighlight: "2x1",
        promoDescription: "en llaveros",
        promoConditions: "hasta agotar stock",
      },
      { notifyParticipant: true },
    );
    expect(edited.success).toBe(true);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    const [editMail] = sendEmail.mock.calls[0];
    expect(editMail.to).toEqual([participant.email]);
    expect(editMail.react.props).toMatchObject({
      change: "updated",
      promo: {
        highlight: "2x1",
        description: "en llaveros",
        conditions: "hasta agotar stock",
      },
    });

    const proofs = await integrationDb!
      .select()
      .from(festivalActivityParticipantProofs)
      .where(
        eq(festivalActivityParticipantProofs.participationId, participation.id),
      );
    expect(proofs).toHaveLength(1);
    expect(proofs[0]).toMatchObject({
      promoHighlight: "2x1",
      promoDescription: "en llaveros",
      promoConditions: "hasta agotar stock",
      proofStatus: "approved",
      adminFeedback: null,
      imageUrl: null,
    });

    const tooLong = await actions.adminSaveParticipantTextProof(
      participation.id,
      { promoDescription: "x".repeat(31) },
    );
    expect(tooLong.success).toBe(false);
  });

  it("keeps one text proof when first saves race", async () => {
    const { variant, participant } = fixture;
    const [participation] = await integrationDb!
      .insert(festivalActivityParticipants)
      .values({ detailsId: variant, userId: participant.id })
      .returning();

    const results = await Promise.all(
      ["uno", "dos", "tres"].map((promoDescription) =>
        actions.adminSaveParticipantTextProof(participation.id, {
          promoDescription,
        }),
      ),
    );

    expect(results.every((result) => result.success)).toBe(true);
    const proofs = await integrationDb!
      .select()
      .from(festivalActivityParticipantProofs)
      .where(
        eq(festivalActivityParticipantProofs.participationId, participation.id),
      );
    expect(proofs).toHaveLength(1);
  });

  it("refuses an image already on another participant's proof", async () => {
    const { variant, participant, admin } = fixture;
    const other = await createUser("other");
    const [first, second] = await integrationDb!
      .insert(festivalActivityParticipants)
      .values([
        { detailsId: variant, userId: participant.id },
        { detailsId: fixture.gastronomyVariant, userId: other.id },
      ])
      .returning();
    const imageUrl = "https://utfs.io/f/replayed.png";
    const upload = {
      imageUrl,
      receipt: signUploadReceipt(
        "festivalActivityParticipantProof",
        admin.clerkId,
        imageUrl,
      ),
    };

    expect(
      (await actions.adminAddParticipantImageProofs(first.id, [upload]))
        .success,
    ).toBe(true);
    // Replaying the receipt would let deleting one proof delete the other's
    // file.
    const replay = await actions.adminAddParticipantImageProofs(second.id, [
      upload,
    ]);
    expect(replay.success).toBe(false);
    const freshUrl = "https://utfs.io/f/fresh-twice.png";
    const fresh = {
      imageUrl: freshUrl,
      receipt: signUploadReceipt(
        "festivalActivityParticipantProof",
        admin.clerkId,
        freshUrl,
      ),
    };
    const doubled = await actions.adminAddParticipantImageProofs(first.id, [
      fresh,
      fresh,
    ]);
    expect(doubled.success).toBe(false);
    const freshRows = await integrationDb!
      .select()
      .from(festivalActivityParticipantProofs)
      .where(eq(festivalActivityParticipantProofs.imageUrl, freshUrl));
    expect(freshRows).toHaveLength(0);

    const rows = await integrationDb!
      .select()
      .from(festivalActivityParticipantProofs)
      .where(eq(festivalActivityParticipantProofs.imageUrl, imageUrl));
    expect(rows).toHaveLength(1);
  });

  it("treats a retried batch it already saved as saved, silently", async () => {
    const { variant, participant, admin } = fixture;
    const [participation] = await integrationDb!
      .insert(festivalActivityParticipants)
      .values({ detailsId: variant, userId: participant.id })
      .returning();
    const imageUrl = `https://utfs.io/f/retried-${Date.now()}.png`;
    const batch = [
      {
        imageUrl,
        receipt: signUploadReceipt(
          "festivalActivityParticipantProof",
          admin.clerkId,
          imageUrl,
        ),
      },
    ];

    expect(
      (await actions.adminAddParticipantImageProofs(participation.id, batch))
        .success,
    ).toBe(true);
    // The first answer was lost and staff retry the same batch.
    const retry = await actions.adminAddParticipantImageProofs(
      participation.id,
      batch,
      { notifyParticipant: true },
    );
    expect(retry.success).toBe(true);
    expect(sendEmail).not.toHaveBeenCalled();
    const rows = await integrationDb!
      .select()
      .from(festivalActivityParticipantProofs)
      .where(eq(festivalActivityParticipantProofs.imageUrl, imageUrl));
    expect(rows).toHaveLength(1);
  });

  it("refuses an image whose file is queued for deletion", async () => {
    const { variant, participant, admin } = fixture;
    const [participation] = await integrationDb!
      .insert(festivalActivityParticipants)
      .values({ detailsId: variant, userId: participant.id })
      .returning();
    const imageUrl = `https://utfs.io/f/deleted-${Date.now()}.png`;
    // What deleting a proof leaves behind (the enqueue is mocked here).
    const [job] = await integrationDb!
      .insert(storageCleanupJobs)
      .values({ entityType: "activity_proof", fileUrl: imageUrl })
      .returning({ id: storageCleanupJobs.id });

    try {
      const result = await actions.adminAddParticipantImageProofs(
        participation.id,
        [
          {
            imageUrl,
            receipt: signUploadReceipt(
              "festivalActivityParticipantProof",
              admin.clerkId,
              imageUrl,
            ),
          },
        ],
      );
      expect(result.success).toBe(false);
    } finally {
      await integrationDb!
        .delete(storageCleanupJobs)
        .where(eq(storageCleanupJobs.id, job.id));
    }
  });

  it("refuses proof edits for a removed participant", async () => {
    const { variant, participant } = fixture;
    const [participation] = await integrationDb!
      .insert(festivalActivityParticipants)
      .values({
        detailsId: variant,
        userId: participant.id,
        removedAt: new Date(),
      })
      .returning();

    const result = await actions.adminSaveParticipantTextProof(
      participation.id,
      { promoDescription: "10%" },
    );
    expect(result.success).toBe(false);
    const proofs = await integrationDb!
      .select()
      .from(festivalActivityParticipantProofs)
      .where(
        eq(festivalActivityParticipantProofs.participationId, participation.id),
      );
    expect(proofs).toHaveLength(0);
  });

  it("keeps a file another proof still shows", async () => {
    const { variant, participant } = fixture;
    const other = await createUser("other");
    const [first, second] = await integrationDb!
      .insert(festivalActivityParticipants)
      .values([
        { detailsId: variant, userId: participant.id },
        { detailsId: fixture.gastronomyVariant, userId: other.id },
      ])
      .returning();
    // Shared before reuse was refused (or by a participant's replay).
    const imageUrl = `https://utfs.io/f/shared-${Date.now()}.png`;
    const [proof] = await integrationDb!
      .insert(festivalActivityParticipantProofs)
      .values([
        { participationId: first.id, imageUrl },
        { participationId: second.id, imageUrl },
      ])
      .returning();

    const deleted = await actions.adminDeleteParticipantImageProof(proof.id);
    expect(deleted.success).toBe(true);
    expect(enqueueStorageCleanupJob).not.toHaveBeenCalled();
  });

  it("adds and deletes proof images after the deadline", async () => {
    const { variant, participant, admin } = fixture;
    const [participation] = await integrationDb!
      .insert(festivalActivityParticipants)
      .values({ detailsId: variant, userId: participant.id })
      .returning();
    const imageUrl = "https://utfs.io/f/admin-proof.png";

    const unsigned = await actions.adminAddParticipantImageProofs(
      participation.id,
      [{ imageUrl, receipt: "forged" }],
    );
    expect(unsigned.success).toBe(false);

    const added = await actions.adminAddParticipantImageProofs(
      participation.id,
      [
        {
          imageUrl,
          receipt: signUploadReceipt(
            "festivalActivityParticipantProof",
            admin.clerkId,
            imageUrl,
          ),
        },
      ],
      { notifyParticipant: true },
    );
    expect(added.success).toBe(true);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail.mock.calls[0][0].react.props).toMatchObject({
      change: "added",
      imageCount: 1,
      // The coupon book's material is its promotion; an image is named so.
      materialLabel: "imagen",
    });
    expect(sendEmail.mock.calls[0][0].subject).toMatch(/tu imagen/);

    const tooMany = await actions.adminAddParticipantImageProofs(
      participation.id,
      Array.from({ length: 11 }, (_, i) => ({
        imageUrl: `https://utfs.io/f/many-${i}.png`,
        receipt: "x",
      })),
    );
    expect(tooMany.message).toMatch(/hasta 10/);

    const [proof] = await integrationDb!
      .select()
      .from(festivalActivityParticipantProofs)
      .where(
        and(
          eq(
            festivalActivityParticipantProofs.participationId,
            participation.id,
          ),
          eq(festivalActivityParticipantProofs.imageUrl, imageUrl),
        ),
      );
    expect(proof.proofStatus).toBe("approved");

    const deleted = await actions.adminDeleteParticipantImageProof(proof.id);
    expect(deleted.success).toBe(true);
    expect(enqueueStorageCleanupJob).toHaveBeenCalledWith(
      expect.objectContaining({ fileUrl: imageUrl }),
      expect.anything(),
    );
    const remaining = await integrationDb!
      .select()
      .from(festivalActivityParticipantProofs)
      .where(eq(festivalActivityParticipantProofs.id, proof.id));
    expect(remaining).toHaveLength(0);
  });

  it("lists matching participants with their state in the activity", async () => {
    const { activityId, variant, participant } = fixture;
    await integrationDb!
      .insert(festivalActivityParticipants)
      .values({ detailsId: variant, userId: participant.id });

    const candidates = await actions.searchActivityEnrollmentCandidates(
      activityId,
      participant.email,
    );
    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toMatchObject({
      id: participant.id,
      participation: "active",
    });
  });

  it("finds by full name and matches wildcards literally", async () => {
    const { activityId } = fixture;
    const suffix = Math.random().toString(36).slice(2, 8);
    const named = await createUser("apodo", {
      firstName: `Ana${suffix}`,
      lastName: "Pérez",
    });

    const byFullName = await actions.searchActivityEnrollmentCandidates(
      activityId,
      `Ana${suffix} Pérez`,
    );
    expect(byFullName.map((c) => c.id)).toEqual([named.id]);

    // "_" would match any character if passed through as a wildcard.
    const literal = await actions.searchActivityEnrollmentCandidates(
      activityId,
      `An_${suffix}`,
    );
    expect(literal).toHaveLength(0);
  });
});
