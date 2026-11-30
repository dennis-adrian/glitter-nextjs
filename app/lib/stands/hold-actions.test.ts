import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const claimRequestMock = vi.hoisted(() => vi.fn());
const completeRequestMock = vi.hoisted(() => vi.fn());
const abandonRequestMock = vi.hoisted(() => vi.fn());

vi.mock("@/app/lib/reservations/request-registry", () => ({
  claimRequest: claimRequestMock,
  completeRequest: completeRequestMock,
  abandonRequest: abandonRequestMock,
}));

const authMock = vi.hoisted(() => vi.fn());
const denySelfServiceMock = vi.hoisted(() => vi.fn());
const denyStandMock = vi.hoisted(() => vi.fn());
const transactionMock = vi.hoisted(() => vi.fn());

vi.mock("@/app/lib/users/helpers", () => ({
  getCurrentBaseProfile: authMock,
}));

vi.mock("@/app/lib/reservations/tx-eligibility", () => ({
  denySelfServiceMutation: denySelfServiceMock,
  denyIfStandNotEligibleForProfile: denyStandMock,
}));

vi.mock("@/app/lib/users/queries", () => ({
  fetchAdminUsers: vi.fn().mockResolvedValue([]),
  fetchBaseProfileById: vi.fn(),
}));

vi.mock("@/app/api/stands/actions", () => ({
  fetchStandById: vi.fn(),
}));

vi.mock("@/app/lib/festivals/actions", () => ({
  fetchBaseFestival: vi.fn(),
}));

vi.mock("@/app/lib/reservations/locks", () => ({
  uniqueSortedIds: (ids: readonly number[]) =>
    [...new Set(ids.filter((id) => Number.isInteger(id) && id > 0))].sort(
      (a, b) => a - b,
    ),
  lockFestivalRow: vi.fn(),
  lockFestivalTermsDocument: vi.fn(),
  lockHoldRows: vi.fn(),
  lockParticipantEligibilityRows: vi.fn(),
  lockParticipants: vi.fn(),
  lockParticipantsBeforeRegistryClaim: vi.fn(),
  lockReservationAggregate: vi.fn(),
  lockStandRows: vi.fn(),
}));

vi.mock("@/app/lib/reservations/notification-outbox", () => ({
  enqueueAdminAndOwnerNotifications: vi.fn().mockResolvedValue([]),
  enqueueReservationNotification: vi.fn(),
  scheduleReservationNotificationJobs: vi.fn(),
}));

vi.mock("@/app/vendors/resend", () => ({
  sendEmail: vi.fn(),
}));

vi.mock("@/db", () => ({
  db: {
    transaction: transactionMock,
    query: {
      standHolds: {
        findFirst: vi.fn(),
      },
    },
  },
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@/app/lib/reservations/occupancy", () => ({
  releaseStandIfVacant: vi.fn(),
}));

vi.mock("@/app/lib/reservations/partner-eligibility", () => ({
  assertReservationPartner: vi.fn(),
}));

vi.mock("@/app/lib/reservations/events", () => ({
  insertStandReservationEvent: vi.fn(),
}));

import { reservationFailure } from "@/app/lib/reservations/errors";
import { assertReservationPartner } from "@/app/lib/reservations/partner-eligibility";
import {
  lockFestivalRow,
  lockFestivalTermsDocument,
  lockHoldRows,
  lockParticipantEligibilityRows,
  lockParticipants,
  lockParticipantsBeforeRegistryClaim,
  lockReservationAggregate,
  lockStandRows,
} from "@/app/lib/reservations/locks";
import {
  confirmStandHold,
  createStandHold,
} from "@/app/lib/stands/hold-actions";

const HOLD_KEY = "11111111-1111-4111-8111-111111111111";
const CONFIRM_KEY = "22222222-2222-4222-8222-222222222222";

function selectChain(rows: unknown[]) {
  const thenable = Object.assign(Promise.resolve(rows), {
    limit: vi.fn(() =>
      Object.assign(Promise.resolve(rows), {
        for: vi.fn().mockResolvedValue(rows),
      }),
    ),
    // Aggregate membership is read ordered by position.
    orderBy: vi.fn().mockResolvedValue(rows),
  });
  const joined: Record<string, unknown> = {
    where: vi.fn(() => thenable),
  };
  joined.innerJoin = vi.fn(() => joined);
  joined.leftJoin = vi.fn(() => joined);

  return {
    from: vi.fn(() => ({
      where: vi.fn(() => thenable),
      innerJoin: vi.fn(() => joined),
      leftJoin: vi.fn(() => joined),
    })),
  };
}

const availableStand = {
  id: 7,
  status: "available",
  festivalId: 10,
  standCategory: "illustration",
  participationType: "standard",
  price: 100,
};

describe("stand hold authorization and eligibility wiring", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  beforeEach(() => {
    authMock.mockReset();
    denySelfServiceMock.mockReset();
    denyStandMock.mockReset();
    transactionMock.mockReset();
    claimRequestMock.mockReset();
    completeRequestMock.mockReset();
    abandonRequestMock.mockReset();
    vi.mocked(lockFestivalRow).mockReset();
    vi.mocked(lockFestivalTermsDocument).mockReset();
    vi.mocked(lockHoldRows).mockReset();
    vi.mocked(lockParticipantEligibilityRows).mockReset();
    vi.mocked(lockParticipants).mockReset();
    vi.mocked(lockParticipantsBeforeRegistryClaim).mockReset();
    vi.mocked(lockReservationAggregate).mockReset();
    vi.mocked(lockStandRows).mockReset();
    vi.mocked(assertReservationPartner).mockReset();
    denySelfServiceMock.mockResolvedValue(null);
    denyStandMock.mockResolvedValue(null);
    vi.mocked(assertReservationPartner).mockResolvedValue(null);
    claimRequestMock.mockResolvedValue({ kind: "claimed" });
    vi.mocked(lockReservationAggregate).mockResolvedValue({
      ok: true,
      locked: {
        festivalId: 10,
        userIds: [3],
        standIds: [7],
        holdIds: [20],
        reservationIds: [],
        invoiceIds: [],
        paymentIds: [],
        submissionIds: [],
        scheduledTaskIds: [],
        participantsByReservationId: new Map(),
      },
    });
  });

  it("rejects unauthenticated hold creation", async () => {
    authMock.mockResolvedValue(null);
    const result = await createStandHold({
      standId: 7,
      idempotencyKey: HOLD_KEY,
    });
    expect(result).toMatchObject({
      success: false,
      code: "UNAUTHENTICATED",
    });
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it("rejects hold creation without an idempotency key", async () => {
    authMock.mockResolvedValue({ id: 3, role: "user", status: "verified" });
    const result = await createStandHold(7);
    expect(result).toMatchObject({ success: false, code: "VALIDATION" });
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it("rejects a missing stand", async () => {
    authMock.mockResolvedValue({ id: 3, role: "user", status: "verified" });
    const tx = {
      select: vi.fn(() => selectChain([])),
    };
    transactionMock.mockImplementation(
      async (callback: (value: unknown) => unknown) => callback(tx),
    );

    const result = await createStandHold({
      standId: 7,
      idempotencyKey: HOLD_KEY,
    });
    expect(result).toMatchObject({ success: false, code: "STAND_NOT_FOUND" });
  });

  it("does not insert a hold when canonical eligibility denies the actor", async () => {
    authMock.mockResolvedValue({ id: 3, role: "user", status: "verified" });
    denySelfServiceMock.mockResolvedValue(
      reservationFailure("SANCTION_BLOCKED"),
    );
    const insert = vi.fn();
    const select = vi
      .fn(() => selectChain([]))
      .mockImplementationOnce(() => selectChain([availableStand]))
      .mockImplementationOnce(() => selectChain([availableStand]))
      .mockImplementationOnce(() => selectChain([]))
      .mockImplementationOnce(() => selectChain([]))
      .mockImplementationOnce(() => selectChain([availableStand]));
    const tx = {
      select,
      insert,
      delete: vi.fn(() => ({ where: vi.fn().mockResolvedValue([]) })),
      update: vi.fn(),
    };
    transactionMock.mockImplementation(
      async (callback: (value: unknown) => unknown) => callback(tx),
    );

    const result = await createStandHold({
      standId: 7,
      idempotencyKey: HOLD_KEY,
    });

    expect(result).toMatchObject({
      success: false,
      code: "SANCTION_BLOCKED",
    });
    expect(denySelfServiceMock).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ userId: 3, festivalId: 10 }),
    );
    expect(insert).not.toHaveBeenCalled();
  });

  it("locks festival and participant eligibility rows before the stand", async () => {
    authMock.mockResolvedValue({ id: 3, role: "user", status: "verified" });
    const order: string[] = [];
    vi.mocked(lockParticipants).mockImplementation(async () => {
      order.push("participants");
    });
    vi.mocked(lockFestivalRow).mockImplementation(async () => {
      order.push("festival");
      return null;
    });
    vi.mocked(lockFestivalTermsDocument).mockImplementation(async () => {
      order.push("terms");
    });
    vi.mocked(lockParticipantEligibilityRows).mockImplementation(async () => {
      order.push("eligibilityRows");
    });
    vi.mocked(lockStandRows).mockImplementation(async () => {
      order.push("stand");
      return [];
    });
    vi.mocked(lockHoldRows).mockImplementation(async () => {
      order.push("holds");
      return [];
    });
    denySelfServiceMock.mockImplementation(async () => {
      order.push("eligibilityCheck");
      return reservationFailure("SANCTION_BLOCKED");
    });
    const select = vi
      .fn(() => selectChain([]))
      .mockImplementationOnce(() => selectChain([availableStand]))
      .mockImplementationOnce(() => selectChain([availableStand]))
      .mockImplementationOnce(() => selectChain([]))
      .mockImplementationOnce(() => selectChain([]))
      .mockImplementationOnce(() => selectChain([availableStand]));
    const tx = {
      select,
      insert: vi.fn(),
      delete: vi.fn(() => ({ where: vi.fn().mockResolvedValue([]) })),
      update: vi.fn(),
    };
    transactionMock.mockImplementation(
      async (callback: (value: unknown) => unknown) => callback(tx),
    );

    await createStandHold({
      standId: 7,
      idempotencyKey: HOLD_KEY,
    });

    expect(order).toEqual([
      "participants",
      "festival",
      "terms",
      "eligibilityRows",
      "stand",
      "holds",
      "eligibilityCheck",
    ]);
    expect(lockParticipantsBeforeRegistryClaim).toHaveBeenCalledWith(
      tx,
      10,
      [3],
    );
  });

  it("starts the hold clock after the festival lock, not when the request arrived", async () => {
    const T0 = Date.UTC(2026, 10, 7, 0, 0, 0);
    vi.useFakeTimers({ now: T0 });
    authMock.mockResolvedValue({ id: 3, role: "user", status: "verified" });
    // Two minutes queued behind other participants for the festival lock.
    vi.mocked(lockFestivalTermsDocument).mockImplementation(async () => {
      vi.advanceTimersByTime(120_000);
    });
    const select = vi
      .fn(() => selectChain([]))
      .mockImplementationOnce(() => selectChain([availableStand])) // standPreview
      .mockImplementationOnce(() => selectChain([availableStand])) // stand
      .mockImplementationOnce(() => selectChain([])) // existingHoldPreview
      .mockImplementationOnce(() => selectChain([])) // reconcile
      .mockImplementationOnce(() => selectChain([availableStand])) // freshStand
      .mockImplementationOnce(() => selectChain([])) // existingHold
      .mockImplementationOnce(() => selectChain([availableStand])) // currentStand
      .mockImplementationOnce(() =>
        selectChain([{ reservationHoldMinutes: 5 }]),
      ); // festivalHold
    const values = vi.fn(() =>
      Object.assign(Promise.resolve([]), {
        returning: vi.fn().mockResolvedValue([{ id: 99 }]),
      }),
    );
    const tx = {
      select,
      insert: vi.fn(() => ({ values })),
      delete: vi.fn(() => ({ where: vi.fn().mockResolvedValue([]) })),
      update: vi.fn(() => ({
        set: () => ({ where: vi.fn().mockResolvedValue([]) }),
      })),
    };
    transactionMock.mockImplementation(
      async (callback: (value: unknown) => unknown) => callback(tx),
    );

    const result = await createStandHold({
      standId: 7,
      idempotencyKey: HOLD_KEY,
    });

    expect(result).toMatchObject({ success: true, data: { holdId: 99 } });
    expect(values.mock.calls[0][0]).toMatchObject({
      expiresAt: new Date(T0 + 420_000),
      createdAt: new Date(T0 + 120_000),
      updatedAt: new Date(T0 + 120_000),
    });
    expect(denySelfServiceMock).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ now: new Date(T0 + 120_000) }),
    );
  });

  it("locks festival and participant eligibility rows before the stand on confirm", async () => {
    authMock.mockResolvedValue({ id: 3, role: "user", status: "verified" });
    const order: string[] = [];
    vi.mocked(lockParticipants).mockImplementation(async () => {
      order.push("participants");
    });
    vi.mocked(lockFestivalRow).mockImplementation(async () => {
      order.push("festival");
      return null;
    });
    vi.mocked(lockFestivalTermsDocument).mockImplementation(async () => {
      order.push("terms");
    });
    vi.mocked(lockParticipantEligibilityRows).mockImplementation(async () => {
      order.push("eligibilityRows");
    });
    vi.mocked(lockStandRows).mockImplementation(async () => {
      order.push("stand");
      return [];
    });
    vi.mocked(lockReservationAggregate).mockImplementation(
      async (tx, preview) => {
        await lockParticipants(tx, preview.festivalId, preview.userIds);
        await lockFestivalRow(tx, preview.festivalId);
        await lockFestivalTermsDocument(tx);
        await lockParticipantEligibilityRows(
          tx,
          preview.festivalId,
          preview.userIds,
        );
        await lockStandRows(tx, preview.standIds);
        return {
          ok: true as const,
          locked: {
            festivalId: preview.festivalId,
            userIds: [...preview.userIds],
            standIds: [...preview.standIds],
            holdIds: [...(preview.holdIds ?? [])],
            reservationIds: [],
            invoiceIds: [],
            paymentIds: [],
            submissionIds: [],
            scheduledTaskIds: [],
            participantsByReservationId: new Map(),
          },
        };
      },
    );
    denySelfServiceMock.mockImplementation(async () => {
      order.push("eligibilityCheck");
      return reservationFailure("SANCTION_BLOCKED");
    });
    const holdRow = {
      id: 20,
      standId: 7,
      festivalId: 10,
      userId: 3,
      standFestivalId: 10,
      standPrice: 100,
      standStatus: "held",
      standCategory: "illustration",
      participationType: "standard",
    };
    const select = vi.fn(() => selectChain([holdRow]));
    const tx = { select, insert: vi.fn() };
    transactionMock.mockImplementation(
      async (callback: (value: unknown) => unknown) => callback(tx),
    );

    await confirmStandHold({
      holdId: 20,
      partnerId: 4,
      idempotencyKey: CONFIRM_KEY,
    });

    expect(order).toEqual([
      "participants",
      "festival",
      "terms",
      "eligibilityRows",
      "stand",
      "eligibilityCheck",
    ]);
    expect(lockParticipantsBeforeRegistryClaim).toHaveBeenCalledWith(
      tx,
      10,
      [3, 4],
    );
    expect(lockParticipants).toHaveBeenCalledWith(tx, 10, [3, 4]);
    expect(lockParticipantEligibilityRows).toHaveBeenCalledWith(tx, 10, [3, 4]);
    expect(lockStandRows).toHaveBeenCalledWith(tx, [7]);
  });

  it("rejects a partner who fails eligibility during confirmation", async () => {
    authMock.mockResolvedValue({ id: 3, role: "user", status: "verified" });
    vi.mocked(assertReservationPartner).mockResolvedValue(
      reservationFailure("PARTNER_NOT_ELIGIBLE"),
    );
    const insert = vi.fn();
    const tx = {
      select: vi.fn(() =>
        selectChain([
          {
            id: 20,
            standId: 7,
            festivalId: 10,
            userId: 3,
            standFestivalId: 10,
            standPrice: 100,
            standStatus: "held",
            standCategory: "illustration",
            participationType: "standard",
          },
        ]),
      ),
      insert,
    };
    transactionMock.mockImplementation(
      async (callback: (value: unknown) => unknown) => callback(tx),
    );

    const result = await confirmStandHold({
      holdId: 20,
      partnerId: 4,
      idempotencyKey: CONFIRM_KEY,
    });

    expect(result).toMatchObject({
      success: false,
      code: "PARTNER_NOT_ELIGIBLE",
    });
    expect(assertReservationPartner).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        partnerUserId: 4,
        ownerUserId: 3,
        mode: "self_service",
      }),
    );
    expect(insert).not.toHaveBeenCalled();
  });

  it("rejects festival_admin self-service holds when policy denies the session actor", async () => {
    authMock.mockResolvedValue({
      id: 1,
      role: "festival_admin",
      status: "verified",
    });
    denySelfServiceMock.mockResolvedValue(reservationFailure("UNAUTHORIZED"));
    const insert = vi.fn();
    const select = vi
      .fn(() => selectChain([]))
      .mockImplementationOnce(() => selectChain([availableStand]))
      .mockImplementationOnce(() => selectChain([availableStand]))
      .mockImplementationOnce(() => selectChain([]))
      .mockImplementationOnce(() => selectChain([]))
      .mockImplementationOnce(() => selectChain([availableStand]));
    const tx = {
      select,
      insert,
      delete: vi.fn(() => ({ where: vi.fn().mockResolvedValue([]) })),
      update: vi.fn(),
    };
    transactionMock.mockImplementation(
      async (callback: (value: unknown) => unknown) => callback(tx),
    );

    const result = await createStandHold({
      standId: 7,
      idempotencyKey: HOLD_KEY,
    });
    expect(result).toMatchObject({ success: false, code: "UNAUTHORIZED" });
    expect(insert).not.toHaveBeenCalled();
  });

  it("replays the live self-service reservation when the hold is already gone", async () => {
    authMock.mockResolvedValue({ id: 3, role: "user", status: "verified" });
    const insert = vi.fn();
    const select = vi
      .fn()
      .mockImplementationOnce(() => selectChain([]))
      .mockImplementationOnce(() => selectChain([]))
      .mockImplementationOnce(() => selectChain([{ festivalId: 10 }]))
      .mockImplementationOnce(() => selectChain([{ id: 88 }]));
    const tx = { select, insert };
    transactionMock.mockImplementation(
      async (callback: (value: unknown) => unknown) => callback(tx),
    );

    const result = await confirmStandHold({
      holdId: 20,
      idempotencyKey: CONFIRM_KEY,
    });

    expect(result).toMatchObject({
      success: true,
      data: { reservationId: 88 },
    });
    expect(insert).not.toHaveBeenCalled();
  });

  it("returns HOLD_EXPIRED when the hold is gone and no owned hold exists", async () => {
    authMock.mockResolvedValue({ id: 3, role: "user", status: "verified" });
    const insert = vi.fn();
    const select = vi
      .fn()
      .mockImplementationOnce(() => selectChain([]))
      .mockImplementationOnce(() => selectChain([]))
      .mockImplementationOnce(() => selectChain([]));
    const tx = { select, insert };
    transactionMock.mockImplementation(
      async (callback: (value: unknown) => unknown) => callback(tx),
    );

    const result = await confirmStandHold({
      holdId: 20,
      idempotencyKey: CONFIRM_KEY,
    });

    expect(result).toMatchObject({
      success: false,
      code: "HOLD_EXPIRED",
    });
    expect(insert).not.toHaveBeenCalled();
    expect(select).toHaveBeenCalledTimes(3);
  });

  it("answers a thrown confirm transaction with CONFLICT_RETRY", async () => {
    authMock.mockResolvedValue({ id: 3, role: "user", status: "verified" });
    transactionMock.mockRejectedValueOnce(new Error("timeout"));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await confirmStandHold({
      holdId: 20,
      idempotencyKey: CONFIRM_KEY,
    });

    expect(result).toMatchObject({ success: false, code: "CONFLICT_RETRY" });
    error.mockRestore();
  });

  it("replays a confirmation from the request registry before resolving the hold", async () => {
    authMock.mockResolvedValue({ id: 3, role: "user", status: "verified" });
    claimRequestMock.mockResolvedValue({
      kind: "replayed",
      resultIds: { reservationId: 88 },
    });
    const select = vi.fn(() => selectChain([{ festivalId: 10 }]));
    const tx = { select, insert: vi.fn() };
    transactionMock.mockImplementation(
      async (callback: (value: unknown) => unknown) => callback(tx),
    );

    const result = await confirmStandHold({
      holdId: 20,
      partnerId: 4,
      idempotencyKey: CONFIRM_KEY,
    });

    expect(result).toMatchObject({
      success: true,
      data: { reservationId: 88 },
    });
    expect(lockParticipantsBeforeRegistryClaim).toHaveBeenCalledWith(
      tx,
      10,
      [3, 4],
    );
    expect(denySelfServiceMock).not.toHaveBeenCalled();
  });

  it("returns the existing reservation instead of ALREADY_RESERVED on confirm retry", async () => {
    authMock.mockResolvedValue({ id: 3, role: "user", status: "verified" });
    denySelfServiceMock.mockResolvedValue(
      reservationFailure("ALREADY_RESERVED"),
    );
    const insert = vi.fn();
    const holdRow = {
      id: 20,
      standId: 7,
      festivalId: 10,
      userId: 3,
      standFestivalId: 10,
      standPrice: 100,
      standStatus: "held",
      standCategory: "illustration",
      participationType: "standard",
    };
    const select = vi
      .fn()
      .mockImplementationOnce(() => selectChain([holdRow]))
      .mockImplementationOnce(() => selectChain([holdRow]))
      // Aggregate membership, read before the stands are locked.
      .mockImplementationOnce(() => selectChain([{ standId: 7 }]))
      .mockImplementationOnce(() => selectChain([holdRow]))
      .mockImplementationOnce(() => selectChain([{ id: 88 }]));
    const tx = { select, insert };
    transactionMock.mockImplementation(
      async (callback: (value: unknown) => unknown) => callback(tx),
    );

    const result = await confirmStandHold({
      holdId: 20,
      idempotencyKey: CONFIRM_KEY,
    });

    expect(result).toMatchObject({
      success: true,
      data: { reservationId: 88 },
    });
    expect(insert).not.toHaveBeenCalled();
  });
});
