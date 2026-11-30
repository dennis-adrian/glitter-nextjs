import "server-only";

import { eq, inArray } from "drizzle-orm";

import type { ReservationsOpenChannels } from "@/app/lib/festivals/reservations-open-definitions";
import type {
  OpenedStand,
  StandOpening,
  StandSnapshot,
} from "@/app/lib/stands/stand-openings";
import { signStandOpening } from "@/app/lib/stands/stand-opening-receipts";
import { db } from "@/db";
import { festivals, stands, standSubcategories } from "@/db/schema";

/**
 * The reads a stand save needs to report what it opened, kept apart from the
 * notice itself (`app/lib/festivals/stand-opened-notices.ts`) so the stand
 * actions load nothing of the notification stack.
 */

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type StandRowSnapshot = StandSnapshot & {
  festivalId: number | null;
  label: string | null;
  standNumber: number;
};

/** The stands' state, with their subcategory limits, as of `tx`'s view. */
export async function snapshotStands(
  tx: Tx | typeof db,
  standIds: readonly number[],
): Promise<Map<number, StandRowSnapshot>> {
  const ids = [...new Set(standIds)];
  if (ids.length === 0) return new Map();
  const rows = await tx
    .select({
      id: stands.id,
      status: stands.status,
      standCategory: stands.standCategory,
      festivalId: stands.festivalId,
      label: stands.label,
      standNumber: stands.standNumber,
    })
    .from(stands)
    .where(inArray(stands.id, ids));
  const links = await tx
    .select({
      standId: standSubcategories.standId,
      subcategoryId: standSubcategories.subcategoryId,
    })
    .from(standSubcategories)
    .where(inArray(standSubcategories.standId, ids));
  const byStand = new Map<number, number[]>();
  for (const link of links) {
    const list = byStand.get(link.standId) ?? [];
    list.push(link.subcategoryId);
    byStand.set(link.standId, list);
  }
  return new Map(
    rows.map((row) => [
      row.id,
      {
        ...row,
        subcategoryIds: (byStand.get(row.id) ?? []).sort((a, b) => a - b),
      },
    ]),
  );
}

export type FestivalOpenCheck =
  | { problem: "not_found" | "inactive" | "not_open" }
  | { problem: null; defaultChannels: ReservationsOpenChannels };

/** Whether the festival is one a stand-opened notice can go out for now. */
export async function checkFestivalOpen(
  festivalId: number,
  now: Date,
): Promise<FestivalOpenCheck> {
  const [festival] = await db
    .select({
      status: festivals.status,
      reservationsStartDate: festivals.reservationsStartDate,
      email: festivals.reservationsOpenNoticeEmail,
      inApp: festivals.reservationsOpenNoticeInApp,
      push: festivals.reservationsOpenNoticePush,
    })
    .from(festivals)
    .where(eq(festivals.id, festivalId));
  if (!festival) return { problem: "not_found" };
  if (festival.status !== "active") return { problem: "inactive" };
  if (festival.reservationsStartDate.getTime() > now.getTime()) {
    return { problem: "not_open" };
  }
  return {
    problem: null,
    // The festival's notice channels, as the manual reminder starts from.
    defaultChannels: {
      email: festival.email,
      inApp: festival.inApp,
      push: festival.push,
    },
  };
}

/**
 * What a committed stand save hands its dialog: the stands it opened, when
 * the festival is active and its reservations open; otherwise nothing, and
 * the dialog offers nothing. Never throws: the save already succeeded.
 */
export async function offerStandOpening(
  festivalId: number | null,
  opened: readonly OpenedStand[],
  /** The admin who saved: only they can use the receipt. */
  actorUserId: number,
  now: Date = new Date(),
): Promise<StandOpening | null> {
  if (festivalId == null || opened.length === 0) return null;
  try {
    if ((await checkFestivalOpen(festivalId, now)).problem) return null;
    return {
      festivalId,
      stands: [...opened],
      receipt: signStandOpening(
        {
          festivalId,
          actorUserId,
          stands: opened.map((stand) => ({
            id: stand.id,
            triggers: stand.triggers,
          })),
        },
        now.getTime(),
      ),
    };
  } catch (error) {
    console.error("[stand-opened] could not check the offer", {
      festivalId,
      errorType: error instanceof Error ? error.name : typeof error,
    });
    return null;
  }
}
