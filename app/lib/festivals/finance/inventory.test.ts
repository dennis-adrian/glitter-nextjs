import { describe, expect, it } from "vitest";

import {
  buildStandInventory,
  splitMoney,
  STAND_SITUATIONS,
  type InventoryFeatureSpend,
  type InventoryReservation,
  type InventoryStand,
  type StandInventory,
  type StandInventoryInput,
  type StandMoney,
} from "@/app/lib/festivals/finance/inventory";
import {
  summarizeFestivalFinance,
  type FinanceInvoice,
} from "@/app/lib/festivals/finance/summary";
import { computeInvoiceTender } from "@/app/lib/payments/tender";
import { roundMoney } from "@/app/lib/reservations/money";

const FESTIVAL = 7;
const now = new Date("2026-11-01T12:00:00Z");
const windowStart = new Date("2026-10-01T04:00:00Z");

const SECTOR_A = { id: 1, name: "Pabellón A", order: 1 };
const SECTOR_B = { id: 2, name: "Pabellón B", order: 2 };

function stand(partial: Partial<InventoryStand> & { id: number; price: number }): InventoryStand {
  return {
    label: "A",
    standNumber: partial.id,
    sector: SECTOR_A,
    category: "illustration",
    status: "available",
    individualPrice: partial.price,
    sharedPrice: null,
    fullTable: null,
    ...partial,
  };
}

function reservation(
  partial: Partial<InventoryReservation> & { id: number; standId: number },
): InventoryReservation {
  return {
    status: "accepted",
    bookedParticipantCount: 1,
    holderName: `Participante ${partial.id}`,
    members: [{ standId: partial.standId, position: 0, releasedAt: null }],
    ...partial,
  };
}

function invoice(
  partial: Partial<FinanceInvoice> & {
    id: number;
    reservationId: number;
    original: number;
    discount?: number;
    amount?: number;
    cash?: number;
    submittedCash?: number;
    credit?: number;
    refund?: number;
  },
): FinanceInvoice {
  const discount = partial.discount ?? 0;
  const amount = partial.amount ?? partial.original - discount;
  const payments = [];
  const submissions = [];
  if (partial.cash) {
    payments.push({ id: partial.id * 10, amount: partial.cash });
    submissions.push({ paymentId: partial.id * 10, status: "approved" as const });
  }
  if (partial.submittedCash) {
    payments.push({ id: partial.id * 10 + 1, amount: partial.submittedCash });
    submissions.push({ paymentId: partial.id * 10 + 1, status: "submitted" as const });
  }
  return {
    reservationStatus: "accepted",
    status: "pending",
    originalAmount: partial.original,
    discountAmount: discount,
    amount,
    dueAt: null,
    discountCode: null,
    creditSpendIds: [],
    ...partial,
    tender: computeInvoiceTender({
      amount,
      payments,
      submissions,
      allocations: partial.credit ? [{ amount: partial.credit, reversed: false }] : [],
      refundedAmount: partial.refund,
    }),
  };
}

function spend(
  ledgerEntryId: number,
  reservationId: number | null,
  amount: number,
  type: InventoryFeatureSpend["type"] = "late_partner",
): InventoryFeatureSpend {
  return { ledgerEntryId, reservationId, amount, type };
}

function build(input: Partial<StandInventoryInput>) {
  return buildStandInventory({
    stands: [],
    reservations: [],
    invoices: [],
    featureSpends: [],
    ...input,
  });
}

const byId = (inventory: StandInventory, id: number) =>
  inventory.stands.find((row) => row.stand.id === id)!;

const ZERO: StandMoney = {
  base: 0,
  discount: 0,
  writeOff: 0,
  final: 0,
  cash: 0,
  credits: 0,
  submitted: 0,
  outstanding: 0,
  extras: 0,
  inactiveCollected: 0,
};

describe("splitMoney", () => {
  it("splits in proportion to the weights", () => {
    expect(splitMoney(600, [200, 400])).toEqual([200, 400]);
  });

  it("gives the cents remainder to the last share", () => {
    expect(splitMoney(100, [1, 1, 1])).toEqual([33.33, 33.33, 33.34]);
    expect(splitMoney(0.05, [1, 1])).toEqual([0.02, 0.03]);
  });

  it("splits equally when every weight is 0", () => {
    expect(splitMoney(301, [0, 0])).toEqual([150.5, 150.5]);
    expect(splitMoney(0.03, [0, 0])).toEqual([0.01, 0.02]);
  });

  it("always adds back up to the amount", () => {
    for (const [amount, weights] of [
      [999.99, [123.45, 678.9, 0.01]],
      [-250.01, [300, 200]],
      [0.01, [5, 5, 5]],
    ] as const) {
      const shares = splitMoney(amount, weights);
      expect(shares).toHaveLength(weights.length);
      expect(roundMoney(shares.reduce((sum, share) => sum + share, 0))).toBe(amount);
    }
  });

  it("returns no shares for no weights", () => {
    expect(splitMoney(100, [])).toEqual([]);
  });
});

describe("buildStandInventory — situations (§3.4)", () => {
  it("classifies reserved, given away, not enabled and unreserved", () => {
    const inventory = build({
      stands: [
        stand({ id: 1, price: 300 }),
        stand({ id: 2, price: 300 }),
        stand({ id: 3, price: 300, status: "disabled" }),
        stand({ id: 4, price: 300 }),
        // Reserved earlier, now cancelled: back to the pool.
        stand({ id: 5, price: 300, status: "reserved" }),
      ],
      reservations: [
        reservation({ id: 10, standId: 1 }),
        reservation({ id: 20, standId: 2 }),
        reservation({ id: 50, standId: 5, status: "cancelled" }),
      ],
      invoices: [
        invoice({ id: 1, reservationId: 10, original: 300 }),
        // A cancelled cobro does not make a stand reserved.
        invoice({ id: 2, reservationId: 20, original: 300, status: "cancelled" }),
      ],
    });

    expect(inventory.stands.map((row) => [row.stand.id, row.situation])).toEqual([
      [1, "reserved"],
      [2, "given_away"],
      [3, "not_enabled"],
      [4, "unreserved"],
      [5, "unreserved"],
    ]);
    expect(byId(inventory, 1).reservation).toMatchObject({
      id: 10,
      holderName: "Participante 10",
      standLabel: "A1",
      standCount: 1,
    });
    expect(byId(inventory, 2).reservation?.id).toBe(20);
    expect(byId(inventory, 4).reservation).toBeNull();
    expect(byId(inventory, 5).reservation).toBeNull();
  });

  it("does not let a disabled stand that is occupied read as not enabled", () => {
    const inventory = build({
      stands: [stand({ id: 1, price: 300, status: "disabled" })],
      reservations: [reservation({ id: 10, standId: 1 })],
      invoices: [invoice({ id: 1, reservationId: 10, original: 300 })],
    });
    expect(byId(inventory, 1).situation).toBe("reserved");
  });

  it("falls back to the reservation's stand when it has no member rows", () => {
    const inventory = build({
      stands: [stand({ id: 1, price: 300 }), stand({ id: 2, price: 300 })],
      reservations: [reservation({ id: 10, standId: 2, members: [] })],
      invoices: [invoice({ id: 1, reservationId: 10, original: 300, cash: 300 })],
    });
    expect(byId(inventory, 1).situation).toBe("unreserved");
    expect(byId(inventory, 2).situation).toBe("reserved");
    expect(byId(inventory, 2).money).toMatchObject({ base: 300, final: 300, cash: 300 });
  });
});

describe("buildStandInventory — money per stand (§3.5)", () => {
  it("takes the cobro's fields onto its stand", () => {
    const inventory = build({
      stands: [stand({ id: 1, price: 300 })],
      reservations: [reservation({ id: 10, standId: 1 })],
      invoices: [
        invoice({
          id: 1,
          reservationId: 10,
          original: 300,
          discount: 30,
          amount: 250,
          cash: 100,
          credit: 50,
          submittedCash: 60,
        }),
      ],
      featureSpends: [spend(1, 10, 40)],
    });
    expect(byId(inventory, 1).money).toEqual({
      base: 300,
      discount: 30,
      writeOff: 20,
      final: 250,
      cash: 100,
      credits: 50,
      submitted: 60,
      outstanding: 100,
      extras: 40,
      inactiveCollected: 0,
    });
    expect(byId(inventory, 1).difference).toBe(-50);
    expect(inventory.unassigned).toEqual(ZERO);
  });

  it("splits a full table's cobro by listing value", () => {
    const inventory = build({
      stands: [
        stand({ id: 1, price: 200, fullTable: { partnerStandId: 2, partnerLabel: "A2", price: 550 } }),
        stand({ id: 2, price: 400, fullTable: { partnerStandId: 1, partnerLabel: "A1", price: 550 } }),
      ],
      reservations: [
        reservation({
          id: 10,
          standId: 1,
          members: [
            { standId: 1, position: 0, releasedAt: null },
            { standId: 2, position: 1, releasedAt: null },
          ],
        }),
      ],
      invoices: [invoice({ id: 1, reservationId: 10, original: 550, cash: 300 })],
      featureSpends: [spend(1, 10, 60, "full_table_access")],
    });

    expect(byId(inventory, 1).money).toMatchObject({ base: 183.33, final: 183.33, cash: 100, outstanding: 83.33, extras: 20 });
    expect(byId(inventory, 2).money).toMatchObject({ base: 366.67, final: 366.67, cash: 200, outstanding: 166.67, extras: 40 });
    expect(byId(inventory, 1).reservation).toMatchObject({ standLabel: "A1 y A2", standCount: 2 });
    expect(byId(inventory, 2).situation).toBe("reserved");
    // The parts add back up to the cobro.
    expect(inventory.totals).toMatchObject({ base: 550, final: 550, cash: 300, outstanding: 250, extras: 60 });
  });

  it("gives the cents remainder of a split to the last member", () => {
    const inventory = build({
      stands: [stand({ id: 1, price: 100 }), stand({ id: 2, price: 100 }), stand({ id: 3, price: 100 })],
      reservations: [
        reservation({
          id: 10,
          standId: 1,
          members: [
            // Out of order on purpose: position decides who is last.
            { standId: 3, position: 2, releasedAt: null },
            { standId: 1, position: 0, releasedAt: null },
            { standId: 2, position: 1, releasedAt: null },
          ],
        }),
      ],
      invoices: [invoice({ id: 1, reservationId: 10, original: 100 })],
    });
    expect([1, 2, 3].map((id) => byId(inventory, id).money.base)).toEqual([33.33, 33.33, 33.34]);
  });

  it("splits equally when both halves are listed at 0", () => {
    const inventory = build({
      stands: [stand({ id: 1, price: 0 }), stand({ id: 2, price: 0 })],
      reservations: [
        reservation({
          id: 10,
          standId: 1,
          members: [
            { standId: 1, position: 0, releasedAt: null },
            { standId: 2, position: 1, releasedAt: null },
          ],
        }),
      ],
      invoices: [invoice({ id: 1, reservationId: 10, original: 501, cash: 501 })],
    });
    expect(byId(inventory, 1).money).toMatchObject({ base: 250.5, cash: 250.5 });
    expect(byId(inventory, 2).money).toMatchObject({ base: 250.5, cash: 250.5 });
  });

  it("leaves a released half unreserved, with the whole cobro on the other", () => {
    const inventory = build({
      stands: [stand({ id: 1, price: 300 }), stand({ id: 2, price: 300 })],
      reservations: [
        reservation({
          id: 10,
          standId: 1,
          members: [
            { standId: 1, position: 0, releasedAt: null },
            { standId: 2, position: 1, releasedAt: new Date("2026-10-15") },
          ],
        }),
      ],
      invoices: [invoice({ id: 1, reservationId: 10, original: 300, cash: 300 })],
    });
    expect(byId(inventory, 1)).toMatchObject({ situation: "reserved", money: { base: 300, cash: 300 } });
    expect(byId(inventory, 1).reservation).toMatchObject({ standLabel: "A1", standCount: 1 });
    expect(byId(inventory, 2)).toMatchObject({ situation: "unreserved", money: ZERO });
  });

  it("keeps a cancelled reservation's payment on the stand it pointed at", () => {
    const inventory = build({
      stands: [stand({ id: 1, price: 300 })],
      reservations: [reservation({ id: 10, standId: 1, status: "cancelled" })],
      invoices: [
        invoice({ id: 1, reservationId: 10, original: 300, cash: 100, credit: 50, reservationStatus: "cancelled" }),
      ],
      featureSpends: [spend(1, 10, 25)],
    });
    expect(byId(inventory, 1)).toMatchObject({
      situation: "unreserved",
      reservation: null,
      money: { ...ZERO, inactiveCollected: 175 },
    });
    expect(inventory.bridge.base).toBe(0);
  });

  it("moves a cancelled cobro on a live reservation to inactive, on the reservation's stand", () => {
    const inventory = build({
      stands: [stand({ id: 1, price: 300 }), stand({ id: 2, price: 300 })],
      reservations: [
        reservation({
          id: 10,
          standId: 1,
          members: [
            { standId: 1, position: 0, releasedAt: null },
            { standId: 2, position: 1, releasedAt: null },
          ],
        }),
      ],
      invoices: [
        invoice({ id: 1, reservationId: 10, original: 600, cash: 80, status: "cancelled" }),
        invoice({ id: 2, reservationId: 10, original: 500, cash: 500 }),
      ],
    });
    expect(byId(inventory, 1).money).toMatchObject({ base: 250, cash: 250, inactiveCollected: 80 });
    expect(byId(inventory, 2).money).toMatchObject({ base: 250, cash: 250, inactiveCollected: 0 });
  });

  it("leaves a feature spend with no reservation unassigned", () => {
    const inventory = build({
      stands: [stand({ id: 1, price: 300 })],
      featureSpends: [spend(1, null, 45, "reservation_release")],
    });
    expect(inventory.unassigned).toEqual({ ...ZERO, extras: 45 });
    expect(inventory.totals).toEqual(ZERO);
  });

  it("leaves money on a stand outside the festival unassigned", () => {
    const inventory = build({
      stands: [stand({ id: 1, price: 300 })],
      reservations: [
        // Points at stand 99, which is not one of this festival's stands.
        reservation({ id: 10, standId: 99 }),
        reservation({ id: 20, standId: 98, status: "cancelled" }),
      ],
      invoices: [
        invoice({ id: 1, reservationId: 10, original: 300, cash: 120 }),
        invoice({ id: 2, reservationId: 20, original: 300, cash: 70, reservationStatus: "cancelled" }),
      ],
      featureSpends: [spend(1, 10, 15)],
    });
    expect(byId(inventory, 1).situation).toBe("unreserved");
    expect(inventory.unassigned).toEqual({
      ...ZERO,
      base: 300,
      final: 300,
      cash: 120,
      outstanding: 180,
      extras: 15,
      inactiveCollected: 70,
    });
    // Still in the bridge, so it closes against the summary.
    expect(inventory.bridge).toMatchObject({ reservedListValue: 0, adjustment: 300, base: 300 });
  });
});

describe("buildStandInventory — invariants (§3.7)", () => {
  const stands: InventoryStand[] = [
    // Sector A: a full table, a single, a released half.
    stand({ id: 1, price: 250, fullTable: { partnerStandId: 2, partnerLabel: "A2", price: 450 } }),
    stand({ id: 2, price: 250, fullTable: { partnerStandId: 1, partnerLabel: "A1", price: 450 } }),
    stand({ id: 3, price: 300, sharedPrice: 450 }),
    stand({ id: 4, price: 300 }),
    stand({ id: 5, price: 300 }),
    // Sector B: given away, disabled, unreserved, cancelled-but-kept.
    stand({ id: 6, label: "B", price: 200, sector: SECTOR_B }),
    stand({ id: 7, label: "B", price: 200, sector: SECTOR_B, status: "disabled" }),
    stand({ id: 8, label: "B", price: 200, sector: SECTOR_B }),
    stand({ id: 9, label: "B", price: 200, sector: SECTOR_B }),
    // No sector.
    stand({ id: 10, label: "C", price: 99.99, sector: null }),
  ];
  const reservations: InventoryReservation[] = [
    reservation({
      id: 100,
      standId: 1,
      members: [
        { standId: 1, position: 0, releasedAt: null },
        { standId: 2, position: 1, releasedAt: null },
      ],
    }),
    reservation({ id: 101, standId: 3, bookedParticipantCount: 2 }),
    reservation({
      id: 102,
      standId: 4,
      members: [
        { standId: 4, position: 0, releasedAt: null },
        { standId: 5, position: 1, releasedAt: new Date("2026-10-10") },
      ],
    }),
    reservation({ id: 103, standId: 6 }),
    reservation({ id: 104, standId: 9, status: "rejected" }),
    reservation({ id: 105, standId: 10, members: [] }),
    // Not a festival stand.
    reservation({ id: 106, standId: 999 }),
  ];
  const invoices: FinanceInvoice[] = [
    invoice({ id: 1, reservationId: 100, original: 450, discount: 45, cash: 200, credit: 100.01 }),
    invoice({ id: 2, reservationId: 101, original: 450, amount: 400, cash: 350, credit: 50 }),
    invoice({ id: 3, reservationId: 101, original: 450, cash: 90, status: "cancelled" }),
    invoice({ id: 4, reservationId: 102, original: 600, submittedCash: 600, status: "verification_payment" }),
    invoice({ id: 5, reservationId: 104, original: 200, cash: 60, reservationStatus: "rejected" }),
    invoice({ id: 6, reservationId: 105, original: 99.99, discount: 10, cash: 300, credit: 40, refund: 250.01 }),
    invoice({ id: 7, reservationId: 106, original: 120, cash: 20 }),
  ];
  const featureSpends: InventoryFeatureSpend[] = [
    spend(1, 100, 30, "full_table_access"),
    spend(2, 101, 75),
    spend(3, 103, 33.33),
    spend(4, 104, 12),
    spend(5, null, 5, "reservation_release"),
  ];

  const inventory = buildStandInventory({ stands, reservations, invoices, featureSpends });
  const summary = summarizeFestivalFinance({
    festivalId: FESTIVAL,
    invoices,
    featureSpends,
    freeReservations: [],
    attribution: new Map(),
    windowStart,
    now,
  });

  const sum = (pick: (money: StandMoney) => number) =>
    roundMoney(
      inventory.stands.reduce((acc, row) => acc + pick(row.money), 0) +
        pick(inventory.unassigned),
    );

  it("covers the fixture's situations", () => {
    expect(inventory.stands.map((row) => [row.label, row.situation])).toEqual([
      ["A1", "reserved"],
      ["A2", "reserved"],
      ["A3", "reserved"],
      ["A4", "reserved"],
      ["A5", "unreserved"],
      ["B6", "given_away"],
      ["B7", "not_enabled"],
      ["B8", "unreserved"],
      ["B9", "unreserved"],
      ["C10", "reserved"],
    ]);
  });

  it("1. the four situation counts sum to the number of stands", () => {
    const counts = STAND_SITUATIONS.map((situation) => inventory.situations[situation].count);
    expect(counts).toEqual([5, 1, 1, 3]);
    expect(counts.reduce((a, b) => a + b, 0)).toBe(stands.length);
    expect(inventory.sectors.reduce((acc, sector) => acc + sector.stands, 0)).toBe(stands.length);
  });

  it("2. base, discount, write-off, final and outstanding equal the summary", () => {
    expect(summary.gross).toBe(1719.99);
    expect(sum((m) => m.base)).toBe(summary.gross);
    expect(sum((m) => m.discount)).toBe(summary.discounts);
    expect(sum((m) => m.writeOff)).toBe(summary.writeOffs);
    expect(sum((m) => m.final)).toBe(summary.net);
    expect(sum((m) => m.outstanding)).toBe(summary.outstanding);
  });

  it("3. cash, credits, extras and inactive money equal what was collected", () => {
    expect(summary.collected).toBe(1115.33);
    expect(sum((m) => m.cash + m.credits + m.extras + m.inactiveCollected)).toBe(summary.collected);
  });

  it("4. the bridge closes", () => {
    const { bridge } = inventory;
    expect(bridge.listValue).toBe(2299.99);
    expect(
      roundMoney(
        bridge.listValue -
          bridge.notEnabled -
          bridge.unreserved -
          bridge.givenAway +
          bridge.adjustment,
      ),
    ).toBe(bridge.base);
    expect(bridge.base).toBe(summary.gross);
    expect(roundMoney(bridge.base - bridge.discounts - bridge.writeOffs)).toBe(bridge.final);
    expect(bridge.final).toBe(summary.net);
    expect(bridge).toMatchObject({
      notEnabled: 200,
      unreserved: 700,
      givenAway: 200,
      reservedListValue: 1199.99,
      adjustment: 520,
    });
  });

  it("adds sectors up to the stands, with no sector last", () => {
    expect(inventory.sectors.map((sector) => [sector.name, sector.stands, sector.listValue])).toEqual([
      ["Pabellón A", 5, 1400],
      ["Pabellón B", 4, 800],
      ["Sin sector", 1, 99.99],
    ]);
    expect(inventory.sectors[1].situations).toEqual({
      reserved: 0,
      given_away: 1,
      not_enabled: 1,
      unreserved: 2,
    });
    for (const field of ["base", "final", "cash", "extras", "inactiveCollected"] as const) {
      expect(
        roundMoney(inventory.sectors.reduce((acc, sector) => acc + sector.money[field], 0)),
      ).toBe(inventory.totals[field]);
    }
  });
});
