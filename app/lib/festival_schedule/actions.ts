"use server";

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import {
  SCHEDULE_COPY,
  festivalDayKeys,
  scheduleDayKey,
  type ScheduleResult,
} from "@/app/lib/festival_schedule/definitions";
import {
  createScheduleEntrySchema,
  scheduleEntryRefSchema,
  updateScheduleEntrySchema,
  type CreateScheduleEntryInput,
  type ScheduleEntryFields,
  type ScheduleEntryRefInput,
  type UpdateScheduleEntryInput,
} from "@/app/lib/festival_schedule/schema";
import { loggableError } from "@/app/lib/errors/loggable-error";
import { IMPERSONATION_READ_ONLY_RESULT } from "@/app/lib/impersonation/definitions";
import { requireAdminOrFestivalAdmin } from "@/app/lib/users/helpers";
import { db } from "@/db";
import { isImpersonationReadOnlyError } from "@/db/write-guard";
import { festivalDates, festivalScheduleItems, festivals } from "@/db/schema";

/**
 * The schedule page's writes. Admins and festival admins alike; every write
 * is scoped by the festival in the URL. Shaped like the credentials actions:
 * a refusal inside a transaction throws a `Refusal`, which rolls it back and
 * becomes the returned message.
 */

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

class Refusal extends Error {}

function refused(message: string): ScheduleResult {
  return { success: false, message };
}

function invalid(error: { issues: { message: string }[] }): ScheduleResult {
  return refused(error.issues[0]?.message ?? "Revisá los datos e intentá de nuevo.");
}

function failure(error: unknown, context: string, festivalId: number): ScheduleResult {
  if (error instanceof Refusal) return refused(error.message);
  if (isImpersonationReadOnlyError(error)) return IMPERSONATION_READ_ONLY_RESULT;
  console.error(context, { festivalId, ...loggableError(error) });
  return refused(SCHEDULE_COPY.genericError);
}

/** The dashboard list and the public festival page that shows it. */
function revalidateSchedule(festivalId: number) {
  revalidatePath(`/dashboard/festivals/${festivalId}/schedule`);
  revalidatePath(`/festivals/${festivalId}`);
}

/**
 * The festival's days, under a lock on the festival row so its dates cannot
 * change while an entry is placed on one of them.
 */
async function lockFestivalDays(tx: Tx, festivalId: number) {
  const [festival] = await tx
    .select({ id: festivals.id })
    .from(festivals)
    .where(eq(festivals.id, festivalId))
    .for("share")
    .limit(1);
  if (!festival) throw new Refusal(SCHEDULE_COPY.festivalNotFound);
  const dates = await tx
    .select({ startDate: festivalDates.startDate })
    .from(festivalDates)
    .where(eq(festivalDates.festivalId, festivalId));
  return festivalDayKeys(dates);
}

function values(entry: ScheduleEntryFields) {
  return {
    title: entry.title,
    category: entry.category,
    categoryLabel: entry.categoryLabel,
    description: entry.description,
    location: entry.location,
    startsAt: entry.startsAt,
    endsAt: entry.endsAt,
  };
}

export async function createScheduleEntry(
  input: CreateScheduleEntryInput,
): Promise<ScheduleResult> {
  if (!(await requireAdminOrFestivalAdmin())) {
    return refused(SCHEDULE_COPY.unauthorized);
  }
  const parsed = createScheduleEntrySchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { festivalId, entry } = parsed.data;

  try {
    await db.transaction(async (tx) => {
      const days = await lockFestivalDays(tx, festivalId);
      if (!days.includes(entry.day)) {
        throw new Refusal(SCHEDULE_COPY.dayNotInFestival);
      }
      await tx
        .insert(festivalScheduleItems)
        .values({ festivalId, ...values(entry) });
    });
  } catch (error) {
    return failure(error, "Error adding a schedule entry", festivalId);
  }

  revalidateSchedule(festivalId);
  return { success: true, message: SCHEDULE_COPY.created };
}

/**
 * An entry may stay on the day it already has even after the festival's
 * dates moved off it, so fixing a typo never forces a new day; moving it
 * takes one of the festival's current days.
 */
export async function updateScheduleEntry(
  input: UpdateScheduleEntryInput,
): Promise<ScheduleResult> {
  if (!(await requireAdminOrFestivalAdmin())) {
    return refused(SCHEDULE_COPY.unauthorized);
  }
  const parsed = updateScheduleEntrySchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { festivalId, entryId, entry } = parsed.data;

  try {
    await db.transaction(async (tx) => {
      const days = await lockFestivalDays(tx, festivalId);
      const [current] = await tx
        .select({ startsAt: festivalScheduleItems.startsAt })
        .from(festivalScheduleItems)
        .where(
          and(
            eq(festivalScheduleItems.id, entryId),
            eq(festivalScheduleItems.festivalId, festivalId),
          ),
        )
        .for("update")
        .limit(1);
      if (!current) throw new Refusal(SCHEDULE_COPY.entryNotFound);
      if (
        !days.includes(entry.day) &&
        scheduleDayKey(current.startsAt) !== entry.day
      ) {
        throw new Refusal(SCHEDULE_COPY.dayNotInFestival);
      }
      await tx
        .update(festivalScheduleItems)
        .set({ ...values(entry), updatedAt: sql`now()` })
        .where(eq(festivalScheduleItems.id, entryId));
    });
  } catch (error) {
    return failure(error, "Error updating a schedule entry", festivalId);
  }

  revalidateSchedule(festivalId);
  return { success: true, message: SCHEDULE_COPY.saved };
}

export async function deleteScheduleEntry(
  input: ScheduleEntryRefInput,
): Promise<ScheduleResult> {
  if (!(await requireAdminOrFestivalAdmin())) {
    return refused(SCHEDULE_COPY.unauthorized);
  }
  const parsed = scheduleEntryRefSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { festivalId, entryId } = parsed.data;

  try {
    const removed = await db
      .delete(festivalScheduleItems)
      .where(
        and(
          eq(festivalScheduleItems.id, entryId),
          eq(festivalScheduleItems.festivalId, festivalId),
        ),
      )
      .returning({ id: festivalScheduleItems.id });
    if (removed.length === 0) return refused(SCHEDULE_COPY.entryNotFound);
  } catch (error) {
    return failure(error, "Error removing a schedule entry", festivalId);
  }

  revalidateSchedule(festivalId);
  return { success: true, message: SCHEDULE_COPY.removed };
}
