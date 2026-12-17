import "server-only";

import { asc, eq } from "drizzle-orm";
import { cache } from "react";

import type { ScheduleEntry } from "@/app/lib/festival_schedule/definitions";
import { db } from "@/db";
import { festivalScheduleItems } from "@/db/schema";

/**
 * A festival's schedule in order. Whether the festival itself may be shown
 * is the caller's to decide: the public page and the dashboard both read the
 * festival first. Once per request, since the guide and the section share it.
 */
export const fetchFestivalSchedule = cache(
  async (festivalId: number): Promise<ScheduleEntry[]> =>
    db
      .select({
        id: festivalScheduleItems.id,
        title: festivalScheduleItems.title,
        category: festivalScheduleItems.category,
        categoryLabel: festivalScheduleItems.categoryLabel,
        description: festivalScheduleItems.description,
        location: festivalScheduleItems.location,
        startsAt: festivalScheduleItems.startsAt,
        endsAt: festivalScheduleItems.endsAt,
      })
      .from(festivalScheduleItems)
      .where(eq(festivalScheduleItems.festivalId, festivalId))
      .orderBy(asc(festivalScheduleItems.startsAt), asc(festivalScheduleItems.id)),
);
