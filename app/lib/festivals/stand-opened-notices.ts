import "server-only";

import {
  availableStandsByCategory,
  countStandsAvailableAudiences,
  recentStandsAvailableSends,
  type RecentStandsAvailableSend,
  STANDS_AVAILABLE_REPEAT_WINDOW_MS,
  type StandsAvailableAudienceCounts,
} from "@/app/lib/festivals/stands-available-reminders";
import type { ReservationsOpenChannels } from "@/app/lib/festivals/reservations-open-definitions";
import {
  STANDS_AVAILABLE_CATEGORIES,
  type StandsAvailableCategory,
} from "@/app/lib/notifications/kinds/stands-available";
import {
  checkFestivalOpen,
  snapshotStands,
} from "@/app/lib/stands/stand-opening-service";
import { standDisplayLabel } from "@/app/lib/stands/stand-openings";
import { db } from "@/db";

/**
 * The opt-in notice an admin may send right after a stand save that opened
 * a reservable stand (see `app/lib/stands/stand-openings.ts` for what counts).
 * Never automatic: the save only says it can be offered; the admin ticks it,
 * sees who it reaches, and confirms.
 *
 * Order of events, so a notice never goes out for a change that did not
 * commit and a failed notice never undoes a change:
 * 1. The stand action commits its write, then (outside its transaction)
 *    asks `offerStandOpening` (`app/lib/stands/stand-opening-service.ts`)
 *    whether to offer the notice.
 * 2. The dialog asks `standOpenedNoticePreview` for counts and recent sends.
 * 3. On confirm, `createStandOpenedReminder` writes the campaign in its own
 *    transaction, re-checking the festival and the stands, and `after` the
 *    response delivers it (`deliverFestivalNoticeCampaign`).
 *
 * If an opened stand is reserved or disabled between the save and the
 * confirm, it no longer counts: the counts and the send only use stands still
 * `available`. With none left, nothing is sent and the admin is told.
 */

export type StandOpenedNoticePreview =
  | {
      kind: "ok";
      /** The opened stands still available, by category. */
      categories: {
        category: StandsAvailableCategory;
        stands: number;
        labels: string[];
      }[];
      audiences: StandsAvailableAudienceCounts;
      /** Sends for any of these categories within the repeat window. */
      recent: RecentStandsAvailableSend[];
      repeatWindowMinutes: number;
      /** The festival's saved notice channels, the dialog's starting point. */
      defaultChannels: ReservationsOpenChannels;
    }
  | { kind: "not_found" | "inactive" | "not_open" | "none_available" };

/** Who the notice would reach now, and whether it would repeat a recent one. */
export async function standOpenedNoticePreview(input: {
  festivalId: number;
  standIds: readonly number[];
  now: Date;
}): Promise<StandOpenedNoticePreview> {
  const festival = await checkFestivalOpen(input.festivalId, input.now);
  if (festival.problem) return { kind: festival.problem };
  const byCategory = await availableStandsByCategory(
    db,
    input.festivalId,
    input.standIds,
  );
  if (byCategory.size === 0) return { kind: "none_available" };

  const snapshots = await snapshotStands(db, input.standIds);
  const categories = STANDS_AVAILABLE_CATEGORIES.filter((category) =>
    byCategory.has(category),
  ).map((category) => ({
    category,
    stands: byCategory.get(category)!,
    labels: [...snapshots.values()]
      .filter(
        (stand) =>
          stand.festivalId === input.festivalId &&
          stand.status === "available" &&
          stand.standCategory === category,
      )
      .sort((a, b) => a.id - b.id)
      .map(standDisplayLabel),
  }));
  const [audiences, recent] = await Promise.all([
    countStandsAvailableAudiences(input.festivalId, {
      standIds: input.standIds,
    }),
    recentStandsAvailableSends(
      input.festivalId,
      categories.map((row) => row.category),
    ),
  ]);
  return {
    kind: "ok",
    categories,
    audiences,
    recent,
    repeatWindowMinutes: STANDS_AVAILABLE_REPEAT_WINDOW_MS / 60_000,
    defaultChannels: festival.defaultChannels,
  };
}
