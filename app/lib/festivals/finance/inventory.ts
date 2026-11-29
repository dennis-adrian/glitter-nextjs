import {
  keptTender,
  type FinanceFeatureSpend,
  type FinanceInvoice,
} from "@/app/lib/festivals/finance/summary";
import { roundMoney } from "@/app/lib/reservations/money";
import { formatStandLabel } from "@/app/lib/stands/helpers";

/**
 * The festival's stands as an inventory: every stand created, what became of
 * it, and the money each one brought in.
 *
 * Pure, like `summary.ts`, and fed the same cobro rows, so the per-stand
 * figures always add back up to the page's totals (docs §3.7). Money is
 * accumulated in integer cents and converted once on the way out.
 */

/**
 * Reservation statuses that occupy a stand. Mirrors
 * `OCCUPYING_RESERVATION_STATUSES` in `reservations/members.ts`, which is
 * server-only.
 */
const OCCUPYING_STATUSES = new Set(["pending", "verification_payment", "accepted"]);

export type StandSituation =
  | "reserved"
  | "given_away"
  | "not_enabled"
  | "unreserved";

/** In the order the bridge and every listing walk them. */
export const STAND_SITUATIONS: readonly StandSituation[] = [
  "reserved",
  "given_away",
  "not_enabled",
  "unreserved",
];

export const STAND_SITUATION_LABELS: Record<StandSituation, string> = {
  reserved: "Reservado",
  given_away: "Cedido (sin cobro)",
  not_enabled: "Sin habilitar",
  unreserved: "Sin reservar",
};

export type InventorySector = { id: number; name: string; order: number };

/** One row of `stands`, with its sector and full-table pairing. */
export type InventoryStand = {
  id: number;
  label: string | null;
  standNumber: number;
  sector: InventorySector | null;
  category: string;
  status: "available" | "held" | "reserved" | "confirmed" | "disabled";
  /** The listing value (D2). */
  individualPrice: number;
  /** Reference only; never summed. */
  sharedPrice: number | null;
  /** The other half and the table's price, when the stand is in a full table. */
  fullTable: { partnerStandId: number; partnerLabel: string; price: number } | null;
};

export type InventoryReservationMember = {
  standId: number;
  position: number;
  releasedAt: Date | null;
};

/** One row of `stand_reservations` for the festival, with its member rows. */
export type InventoryReservation = {
  id: number;
  status: string;
  /** `stand_reservations.stand_id`: the half originally picked. */
  standId: number;
  bookedParticipantCount: number;
  /** The owner, or the external participant when there is no owner. */
  holderName: string | null;
  /** Every `stand_reservation_stands` row, released ones included. */
  members: readonly InventoryReservationMember[];
};

export type InventoryFeatureSpend = FinanceFeatureSpend & {
  /** Null when the action is not tied to a reservation. */
  reservationId: number | null;
};

export type StandInventoryInput = {
  stands: readonly InventoryStand[];
  reservations: readonly InventoryReservation[];
  /** The same rows `summarizeFestivalFinance` is given. */
  invoices: readonly FinanceInvoice[];
  /** The same unreversed spends, carrying their reservation. */
  featureSpends: readonly InventoryFeatureSpend[];
};

/** The money fields of §3.5, for a stand, a group of stands or `unassigned`. */
export type StandMoney = {
  base: number;
  discount: number;
  writeOff: number;
  final: number;
  cash: number;
  credits: number;
  submitted: number;
  outstanding: number;
  extras: number;
  /** Kept on a reservation or cobro that no longer holds this stand. */
  inactiveCollected: number;
};

export type FinanceStand = {
  stand: InventoryStand;
  /** `A1`, via `formatStandLabel`. */
  label: string;
  situation: StandSituation;
  listValue: number;
  /** The occupying reservation, for `reserved` and `given_away`. */
  reservation: {
    id: number;
    status: string;
    holderName: string | null;
    bookedParticipantCount: number;
    /** Every stand it occupies, `A1 y A2`. */
    standLabel: string;
    standCount: number;
  } | null;
  money: StandMoney;
  /** `final − listValue`. */
  difference: number;
};

export type SituationTotals = { count: number; listValue: number; final: number };

export type SectorInventory = {
  /** Null groups stands with no sector ("Sin sector"). */
  sector: InventorySector | null;
  name: string;
  stands: number;
  situations: Record<StandSituation, number>;
  listValue: number;
  money: StandMoney;
  difference: number;
};

export type InventoryBridge = {
  listValue: number;
  notEnabled: number;
  unreserved: number;
  givenAway: number;
  /** What is left: the listing value of the reserved stands. */
  reservedListValue: number;
  /** `base − reservedListValue`; closes the bridge by construction. */
  adjustment: number;
  /** Equals `summary.gross`. */
  base: number;
  discounts: number;
  writeOffs: number;
  /** Equals `summary.net`. */
  final: number;
};

export type StandInventory = {
  stands: FinanceStand[];
  sectors: SectorInventory[];
  situations: Record<StandSituation, SituationTotals>;
  /** Over every stand; `unassigned` is not included. */
  totals: StandMoney;
  bridge: InventoryBridge;
  /** Money that belongs to no stand of the festival. Zero on consistent data. */
  unassigned: StandMoney;
};

export const NO_SECTOR_NAME = "Sin sector";

const MONEY_FIELDS = [
  "base",
  "discount",
  "writeOff",
  "final",
  "cash",
  "credits",
  "submitted",
  "outstanding",
  "extras",
  "inactiveCollected",
] as const satisfies readonly (keyof StandMoney)[];

/** Integer cents, so sums and splits are exact. */
type Cents = Record<keyof StandMoney, number>;

const toCents = (amount: number) => Math.round(roundMoney(amount) * 100);
const fromCents = (cents: number) => roundMoney(cents / 100);

function zeroCents(): Cents {
  return {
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
}

function addCents(into: Cents, from: Cents) {
  for (const field of MONEY_FIELDS) into[field] += from[field];
}

function toMoney(cents: Cents): StandMoney {
  const out = {} as StandMoney;
  for (const field of MONEY_FIELDS) out[field] = fromCents(cents[field]);
  return out;
}

/** Shares of `cents` in proportion to `weights`, all in integer cents. */
function splitCents(cents: number, weights: readonly number[]): number[] {
  if (weights.length === 0) return [];
  const sign = cents < 0 ? -1 : 1;
  const total = Math.abs(cents);
  const clean = weights.map((weight) => Math.max(0, weight));
  const sum = clean.reduce((acc, weight) => acc + weight, 0);
  const shares = clean.map((weight) =>
    sum === 0
      ? Math.floor(total / clean.length)
      : Math.floor((total * weight) / sum),
  );
  const allocated = shares
    .slice(0, -1)
    .reduce((acc, share) => acc + share, 0);
  shares[shares.length - 1] = total - allocated;
  return shares.map((share) => (share === 0 ? 0 : sign * share));
}

/**
 * Splits `amount` into shares in proportion to `weights`.
 *
 * Computed in integer cents; every share but the last is rounded down and the
 * last takes the remainder, so the shares always add up to `amount`. When
 * every weight is 0 (or negative) the split is equal.
 */
export function splitMoney(amount: number, weights: readonly number[]): number[] {
  return splitCents(
    toCents(amount),
    weights.map((weight) => toCents(weight)),
  ).map(fromCents);
}

/** The stands a reservation's membership names, in selection order (§3.3). */
function memberStandIds(reservation: InventoryReservation): number[] {
  if (reservation.members.length === 0) return [reservation.standId];
  return reservation.members
    .filter((member) => member.releasedAt == null)
    .slice()
    .sort((a, b) => a.position - b.position)
    .map((member) => member.standId);
}

function compareSectors(a: InventorySector | null, b: InventorySector | null) {
  if (a == null || b == null) return a == null ? (b == null ? 0 : 1) : -1;
  return a.order - b.order || a.name.localeCompare(b.name, "es") || a.id - b.id;
}

function compareStands(a: InventoryStand, b: InventoryStand) {
  return (
    compareSectors(a.sector, b.sector) ||
    (a.label ?? "").localeCompare(b.label ?? "", "es") ||
    a.standNumber - b.standNumber ||
    a.id - b.id
  );
}

/** §3.3–§3.6: the festival's stands, their situation and their money. */
export function buildStandInventory(input: StandInventoryInput): StandInventory {
  const standById = new Map(input.stands.map((stand) => [stand.id, stand]));
  const reservationById = new Map(
    input.reservations.map((reservation) => [reservation.id, reservation]),
  );

  // Who occupies each stand. The unique index allows one reservation per
  // stand; should data disagree, the first reservation keeps it.
  const occupant = new Map<number, InventoryReservation>();
  const placed = new Map<number, number[]>();
  for (const reservation of input.reservations) {
    if (!OCCUPYING_STATUSES.has(reservation.status)) continue;
    const won: number[] = [];
    for (const standId of memberStandIds(reservation)) {
      if (!standById.has(standId) || occupant.has(standId)) continue;
      occupant.set(standId, reservation);
      won.push(standId);
    }
    if (won.length > 0) placed.set(reservation.id, won);
  }

  const byReservation = new Map<number, Cents>();
  const reservationCents = (id: number) => {
    let cents = byReservation.get(id);
    if (!cents) {
      cents = zeroCents();
      byReservation.set(id, cents);
    }
    return cents;
  };
  const inactiveByStand = new Map<number, number>();
  const unassigned = zeroCents();
  const withCobro = new Set<number>();

  /**
   * Kept money that no longer pays for a live stand: on the stand the
   * reservation points at, or unassigned when that is not a festival stand.
   */
  const addInactive = (reservationId: number | null, cents: number) => {
    const reservation =
      reservationId == null ? undefined : reservationById.get(reservationId);
    if (reservation && standById.has(reservation.standId)) {
      inactiveByStand.set(
        reservation.standId,
        (inactiveByStand.get(reservation.standId) ?? 0) + cents,
      );
    } else {
      unassigned.inactiveCollected += cents;
    }
  };

  for (const invoice of input.invoices) {
    // The same test `summarizeFestivalFinance` applies.
    const live =
      invoice.status !== "cancelled" &&
      OCCUPYING_STATUSES.has(invoice.reservationStatus);
    const kept = keptTender(invoice.tender);
    if (!live) {
      addInactive(invoice.reservationId, toCents(kept.cash) + toCents(kept.credits));
      continue;
    }

    const base = toCents(invoice.originalAmount);
    const discount = toCents(invoice.discountAmount);
    const final = toCents(invoice.amount);
    const target = placed.has(invoice.reservationId)
      ? reservationCents(invoice.reservationId)
      : unassigned;
    if (target !== unassigned) withCobro.add(invoice.reservationId);
    target.base += base;
    target.discount += discount;
    target.writeOff += Math.max(0, base - discount - final);
    target.final += final;
    target.cash += toCents(kept.cash);
    target.credits += toCents(kept.credits);
    target.submitted += toCents(invoice.tender.submittedCashAmount);
    target.outstanding += toCents(invoice.tender.outstandingAmount);
  }

  for (const spend of input.featureSpends) {
    const cents = toCents(spend.amount);
    const reservation =
      spend.reservationId == null
        ? undefined
        : reservationById.get(spend.reservationId);
    if (!reservation) {
      unassigned.extras += cents;
    } else if (placed.has(reservation.id)) {
      reservationCents(reservation.id).extras += cents;
    } else if (OCCUPYING_STATUSES.has(reservation.status)) {
      // Live, but holding no festival stand: inconsistent data.
      unassigned.extras += cents;
    } else {
      addInactive(reservation.id, cents);
    }
  }

  // Each reservation's money, split over the stands it occupies (D3).
  const standCents = new Map<number, Cents>();
  for (const [reservationId, standIds] of placed) {
    const whole = byReservation.get(reservationId);
    const shares = standIds.map(() => zeroCents());
    if (whole) {
      const weights = standIds.map((id) => toCents(standById.get(id)!.individualPrice));
      for (const field of MONEY_FIELDS) {
        splitCents(whole[field], weights).forEach((part, index) => {
          shares[index][field] = part;
        });
      }
    }
    standIds.forEach((id, index) => standCents.set(id, shares[index]));
  }

  const totals = zeroCents();
  const situations = Object.fromEntries(
    STAND_SITUATIONS.map((situation) => [situation, { count: 0, list: 0, final: 0 }]),
  ) as Record<StandSituation, { count: number; list: number; final: number }>;
  const sectors = new Map<
    number | null,
    {
      sector: InventorySector | null;
      situations: Record<StandSituation, number>;
      stands: number;
      list: number;
      cents: Cents;
    }
  >();

  const rows = [...input.stands].sort(compareStands).map((stand): FinanceStand => {
    const reservation = occupant.get(stand.id);
    const situation: StandSituation = reservation
      ? withCobro.has(reservation.id)
        ? "reserved"
        : "given_away"
      : stand.status === "disabled"
        ? "not_enabled"
        : "unreserved";

    const cents = { ...(standCents.get(stand.id) ?? zeroCents()) };
    cents.inactiveCollected += inactiveByStand.get(stand.id) ?? 0;
    const list = toCents(stand.individualPrice);

    addCents(totals, cents);
    situations[situation].count += 1;
    situations[situation].list += list;
    situations[situation].final += cents.final;

    const key = stand.sector?.id ?? null;
    const sector = sectors.get(key) ?? {
      sector: stand.sector,
      situations: { reserved: 0, given_away: 0, not_enabled: 0, unreserved: 0 },
      stands: 0,
      list: 0,
      cents: zeroCents(),
    };
    sector.stands += 1;
    sector.situations[situation] += 1;
    sector.list += list;
    addCents(sector.cents, cents);
    sectors.set(key, sector);

    const occupied = reservation ? placed.get(reservation.id)! : [];
    return {
      stand,
      label: formatStandLabel(stand),
      situation,
      listValue: fromCents(list),
      reservation: reservation
        ? {
            id: reservation.id,
            status: reservation.status,
            holderName: reservation.holderName,
            bookedParticipantCount: reservation.bookedParticipantCount,
            standLabel: occupied
              .map((id) => formatStandLabel(standById.get(id)!))
              .join(" y "),
            standCount: occupied.length,
          }
        : null,
      money: toMoney(cents),
      difference: fromCents(cents.final - list),
    };
  });

  const listOf = (situation: StandSituation) => situations[situation].list;
  const listValue = STAND_SITUATIONS.reduce((sum, s) => sum + listOf(s), 0);
  const base = totals.base + unassigned.base;

  return {
    stands: rows,
    sectors: [...sectors.values()]
      .sort((a, b) => compareSectors(a.sector, b.sector))
      .map((sector) => ({
        sector: sector.sector,
        name: sector.sector?.name ?? NO_SECTOR_NAME,
        stands: sector.stands,
        situations: sector.situations,
        listValue: fromCents(sector.list),
        money: toMoney(sector.cents),
        difference: fromCents(sector.cents.final - sector.list),
      })),
    situations: Object.fromEntries(
      STAND_SITUATIONS.map((situation) => [
        situation,
        {
          count: situations[situation].count,
          listValue: fromCents(situations[situation].list),
          final: fromCents(situations[situation].final),
        },
      ]),
    ) as Record<StandSituation, SituationTotals>,
    totals: toMoney(totals),
    bridge: {
      listValue: fromCents(listValue),
      notEnabled: fromCents(listOf("not_enabled")),
      unreserved: fromCents(listOf("unreserved")),
      givenAway: fromCents(listOf("given_away")),
      reservedListValue: fromCents(listOf("reserved")),
      adjustment: fromCents(base - listOf("reserved")),
      base: fromCents(base),
      discounts: fromCents(totals.discount + unassigned.discount),
      writeOffs: fromCents(totals.writeOff + unassigned.writeOff),
      final: fromCents(totals.final + unassigned.final),
    },
    unassigned: toMoney(unassigned),
  };
}
