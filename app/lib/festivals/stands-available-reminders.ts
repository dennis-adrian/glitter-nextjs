import "server-only";

import { and, eq, exists, inArray, sql, type SQL } from "drizzle-orm";

import {
  festivalCategories,
  invitableParticipant,
} from "@/app/lib/festivals/participant-audience";
import {
  type ReservationsOpenChannels,
  reservationsOpenChannelsProblem,
} from "@/app/lib/festivals/reservations-open-definitions";
import {
  queueEmailOnly,
  withoutLiveReservation,
} from "@/app/lib/festivals/reservations-open-notices";
import { standOpenedCopy } from "@/app/lib/notifications/kinds/stand-opened";
import {
  STANDS_AVAILABLE_CATEGORIES,
  type StandsAvailableCategory,
  standsAvailableCopy,
} from "@/app/lib/notifications/kinds/stands-available";
import { notifyMany, type NotifyTx } from "@/app/lib/notifications/notify";
import { db } from "@/db";
import {
  festivalStandsAvailableReminders,
  festivals,
  notificationCampaigns,
  pushSubscriptions,
  stands,
  users,
} from "@/db/schema";
import { serverEnv } from "@/env";

/**
 * "Stands still available": a reminder an admin sends from the festival's
 * page while its reservations are open. Never automatic.
 *
 * It reaches verified participants (role `user`) who
 * - accepted the festival's terms (`terms_accepted`), or, when the admin
 *   widens it, every participant who could reserve (`all_eligible`);
 * - still have at least one stand they could reserve: `available`, of their
 *   category and participation type, and open to one of their subcategories
 *   when the stand is limited to some (the reservation policy's rule);
 * - hold no live reservation in the festival, and were not turned down for it.
 *
 * Each person is told about their own category. Every send is its own
 * notification campaign, delivered as a reservations-open notice is
 * (`deliverFestivalNoticeCampaign`).
 *
 * Its one other way out is still by hand: an admin saving a stand change
 * that opened a reservable stand may tick "avisar" in the save dialog
 * (`stand-opened-notices.ts`). That send is this same audience narrowed to
 * the opened stands (`createStandOpenedReminder`), with its own copy, and is
 * recorded here with `trigger = 'stand_opened'`.
 */

export const STANDS_AVAILABLE_KIND = "festival_stands_available" as const;
export const STAND_OPENED_KIND = "festival_stand_opened" as const;

export type StandsAvailableAudience = "terms_accepted" | "all_eligible";

/** First key of the per-festival send lock; the notice's is 8155. */
const REMINDER_LOCK_NAMESPACE = 8156;

/** A profile's category as stands name it: the retired one is illustration. */
const standCategoryOfUser = sql`(CASE WHEN ${users.category} = 'new_artist'
  THEN 'illustration' ELSE ${users.category}::text END)`;

/**
 * Whether the person has a stand they could reserve now, by the rule the
 * reservation itself checks (`standMatchesParticipant`). With `standIds`,
 * only those stands count: the stand-opened notice's narrowing.
 */
function hasAvailableStand(festivalId: number, standIds?: readonly number[]) {
  const only = standIds
    ? sql`AND s.id = ANY(${sql.param([...standIds])}::int[])`
    : sql``;
  return sql`EXISTS (
    SELECT 1 FROM stands s
    WHERE s.festival_id = ${festivalId}::int
      AND s.status = 'available'
      ${only}
      AND s.stand_category::text = ${standCategoryOfUser}
      AND s.participation_type = ${users.participationType}
      AND (
        NOT EXISTS (SELECT 1 FROM stand_subcategories ss WHERE ss.stand_id = s.id)
        OR EXISTS (
          SELECT 1 FROM stand_subcategories ss
          JOIN profile_subcategories ps ON ps.subcategory_id = ss.subcategory_id
          WHERE ss.stand_id = s.id AND ps.profile_id = ${users.id}
        )
      )
  )`;
}

function acceptedTerms(festivalId: number) {
  return sql`EXISTS (
    SELECT 1 FROM user_requests ur
    WHERE ur.user_id = ${users.id}
      AND ur.festival_id = ${festivalId}::int
      AND ur.type = 'festival_participation'
      AND ur.terms_version_id IS NOT NULL
  )`;
}

function notTurnedDown(festivalId: number) {
  return sql`NOT EXISTS (
    SELECT 1 FROM user_requests ur
    WHERE ur.user_id = ${users.id}
      AND ur.festival_id = ${festivalId}::int
      AND ur.type = 'festival_participation'
      AND ur.status = 'rejected'
  )`;
}

/** Narrows a reminder to stands one admin save opened. */
export type StandsAvailableScope = { standIds: readonly number[] };

async function audienceWhere(
  festivalId: number,
  audience: StandsAvailableAudience,
  scope?: StandsAvailableScope,
): Promise<SQL | null> {
  if (scope && scope.standIds.length === 0) return null;
  const categories = await festivalCategories(festivalId);
  if (categories.length === 0) return null;
  return and(
    eq(users.role, "user"),
    invitableParticipant(categories),
    sql`${standCategoryOfUser} IN ${sql.raw(
      `(${STANDS_AVAILABLE_CATEGORIES.map((c) => `'${c}'`).join(", ")})`,
    )}`,
    audience === "terms_accepted" ? acceptedTerms(festivalId) : undefined,
    notTurnedDown(festivalId),
    withoutLiveReservation(festivalId),
    hasAvailableStand(festivalId, scope?.standIds),
  )!;
}

const hasDevice = exists(
  db
    .select({ one: sql`1` })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, users.id)),
);

export type StandsAvailableAudienceCounts = Record<
  StandsAvailableAudience,
  { recipients: number; withPush: number }
>;

/** How many people each audience reaches now, and how many have a device. */
export async function countStandsAvailableAudiences(
  festivalId: number,
  scope?: StandsAvailableScope,
): Promise<StandsAvailableAudienceCounts> {
  const result: StandsAvailableAudienceCounts = {
    terms_accepted: { recipients: 0, withPush: 0 },
    all_eligible: { recipients: 0, withPush: 0 },
  };
  for (const audience of ["terms_accepted", "all_eligible"] as const) {
    const where = await audienceWhere(festivalId, audience, scope);
    if (!where) continue;
    const [row] = await db
      .select({
        recipients: sql<number>`count(*)`.mapWith(Number),
        withPush: sql<number>`count(*) filter (where ${hasDevice})`.mapWith(
          Number,
        ),
      })
      .from(users)
      .where(where);
    result[audience] = {
      recipients: row?.recipients ?? 0,
      withPush: row?.withPush ?? 0,
    };
  }
  return result;
}

/** Stands anyone could still reserve, by category. */
export async function countAvailableStands(
  festivalId: number,
): Promise<Partial<Record<StandsAvailableCategory, number>>> {
  const rows = await db
    .select({
      category: stands.standCategory,
      count: sql<number>`count(*)`.mapWith(Number),
    })
    .from(stands)
    .where(
      and(
        eq(stands.festivalId, festivalId),
        eq(stands.status, "available"),
        inArray(stands.standCategory, [...STANDS_AVAILABLE_CATEGORIES]),
      ),
    )
    .groupBy(stands.standCategory);
  return Object.fromEntries(
    rows.map((row) => [row.category, row.count]),
  ) as Partial<Record<StandsAvailableCategory, number>>;
}

export type CreateReminderResult =
  | {
      kind: "sent";
      campaignId: number;
      recipients: number;
      emails: number;
      pushes: number;
    }
  | { kind: "not_found" }
  | { kind: "inactive" }
  | { kind: "not_open" }
  | { kind: "invalid_channels"; message: string }
  /** Nobody to remind: no one in the audience has a stand left. */
  | { kind: "no_recipients" }
  /** Stand-opened only: none of its stands is available any more. */
  | { kind: "none_available" }
  /**
   * Stand-opened only: a reminder for one of its categories went out in the
   * repeat window that the admin's dialog did not show. Nothing is written;
   * the admin sees it and confirms again.
   */
  | { kind: "recent_send"; recent: RecentStandsAvailableSend[] }
  /** The same request id sent before (a double submit). */
  | { kind: "duplicate"; campaignId: number | null };

type ReminderInput = {
  festivalId: number;
  audience: StandsAvailableAudience;
  channels: ReservationsOpenChannels;
  /** Minted per confirm click, so a double submit is one send. */
  requestId: string;
  actorUserId: number;
  now: Date;
};

/**
 * Writes one reminder and everything it delivers, in one transaction. Nothing
 * is sent here: pass the campaign to `deliverFestivalNoticeCampaign` once
 * this returns.
 */
export async function createStandsAvailableReminder(
  input: ReminderInput,
): Promise<CreateReminderResult> {
  return writeReminder(input, { trigger: "manual" });
}

/**
 * The same reminder, narrowed to stands an admin save just opened and told
 * with its own copy (`festival_stand_opened`). Only stands still available
 * when it is written count: one reserved since the save tells nobody, and
 * if none is left nothing is written (`none_available`).
 */
export async function createStandOpenedReminder(
  input: ReminderInput & {
    standIds: readonly number[];
    /** What the save did, as the history shows it. */
    triggerDetail: string;
    /** The recent sends the admin's dialog showed when they confirmed. */
    acknowledgedCampaignIds: readonly number[];
  },
): Promise<CreateReminderResult> {
  return writeReminder(input, {
    trigger: "stand_opened",
    standIds: [...new Set(input.standIds)].sort((a, b) => a - b),
    triggerDetail: input.triggerDetail,
    acknowledgedCampaignIds: input.acknowledgedCampaignIds,
  });
}

type ReminderVariant =
  | { trigger: "manual" }
  | {
      trigger: "stand_opened";
      standIds: readonly number[];
      triggerDetail: string;
      acknowledgedCampaignIds: readonly number[];
    };

async function writeReminder(
  input: ReminderInput,
  variant: ReminderVariant,
): Promise<CreateReminderResult> {
  const problem = reservationsOpenChannelsProblem(input.channels);
  if (problem) return { kind: "invalid_channels", message: problem };
  const opened = variant.trigger === "stand_opened";
  const scope = opened ? { standIds: variant.standIds } : undefined;

  return db.transaction(async (tx) => {
    // Shared by both triggers: a manual reminder and a stand-opened notice
    // for one festival never pass their checks side by side.
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(${REMINDER_LOCK_NAMESPACE}, ${input.festivalId}::int)`,
    );
    // First: a confirm that already went through says so, whatever has
    // changed since (the festival, its stands).
    const idempotencyKey = `${opened ? "stand-opened" : "stands-available"}:${input.requestId}`;
    const [previous] = await tx
      .select({ id: notificationCampaigns.id })
      .from(notificationCampaigns)
      .where(eq(notificationCampaigns.idempotencyKey, idempotencyKey));
    if (previous) return { kind: "duplicate", campaignId: previous.id };

    const [festival] = await tx
      .select({
        id: festivals.id,
        name: festivals.name,
        status: festivals.status,
        reservationsStartDate: festivals.reservationsStartDate,
      })
      .from(festivals)
      .where(eq(festivals.id, input.festivalId));
    if (!festival) return { kind: "not_found" };
    if (festival.status !== "active") return { kind: "inactive" };
    if (festival.reservationsStartDate.getTime() > input.now.getTime()) {
      return { kind: "not_open" };
    }

    // How many of the opened stands each category still has, read now.
    const openedByCategory = scope
      ? await availableStandsByCategory(tx, festival.id, scope.standIds)
      : null;
    if (openedByCategory && openedByCategory.size === 0) {
      return { kind: "none_available" };
    }

    // The repeat warning again, under the lock: a send since the dialog's
    // preview (another admin's save, a manual reminder) is shown first.
    if (variant.trigger === "stand_opened" && openedByCategory) {
      const recent = await recentStandsAvailableSends(
        festival.id,
        [...openedByCategory.keys()],
        STANDS_AVAILABLE_REPEAT_WINDOW_MS,
        tx,
      );
      const seen = new Set(variant.acknowledgedCampaignIds);
      if (recent.some((send) => !seen.has(send.campaignId))) {
        return { kind: "recent_send", recent };
      }
    }

    const recipients = await audienceRecipients(
      tx,
      festival.id,
      input.audience,
      scope,
    );
    if (recipients.length === 0) return { kind: "no_recipients" };

    const sample = opened
      ? standOpenedCopy({
          festivalId: festival.id,
          festivalName: festival.name,
          category: recipients[0]!.category,
          stands: 1,
        })
      : standsAvailableCopy({
          festivalId: festival.id,
          festivalName: festival.name,
          category: "illustration",
        });
    const [campaign] = await tx
      .insert(notificationCampaigns)
      .values({
        type: "stands_available",
        // Everything is written below, in this transaction.
        status: "completed",
        completedAt: input.now,
        title: sample.title,
        message: opened
          ? "Aviso de espacio habilitado"
          : "Recordatorio de espacios disponibles",
        createdByUserId: input.actorUserId,
        idempotencyKey,
      })
      .returning({ id: notificationCampaigns.id });

    // One fan-out per category: each person is told about their own, and
    // only once, however many of the opened stands they could take.
    const kind = opened ? STAND_OPENED_KIND : STANDS_AVAILABLE_KIND;
    const counts = { recipients: 0, emails: 0, pushes: 0 };
    const told: StandsAvailableCategory[] = [];
    for (const category of STANDS_AVAILABLE_CATEGORIES) {
      const userIds = recipients
        .filter((row) => row.category === category)
        .map((row) => row.id);
      if (userIds.length === 0) continue;
      told.push(category);
      const data: Record<string, unknown> = {
        festivalId: festival.id,
        festivalName: festival.name,
        category,
        ...(openedByCategory
          ? { stands: openedByCategory.get(category) ?? 1 }
          : {}),
      };
      if (input.channels.inApp) {
        const result = await notifyMany(tx, {
          kind,
          data: data as never,
          userIds,
          dedupeKey: `${opened ? "festival-stand-opened" : "festival-stands-available"}:${campaign!.id}`,
          campaignId: campaign!.id,
          email: input.channels.email ? "bulk" : null,
          push: input.channels.push,
        });
        counts.recipients += result.createdUserIds.length;
        counts.emails += result.emailDeliveryIds.length;
        counts.pushes += result.pushDeliveryIds.length;
      } else {
        const emails = await queueEmailOnly(tx, {
          campaignId: campaign!.id,
          kind,
          payload: data,
          userIds,
        });
        counts.recipients += emails;
        counts.emails += emails;
      }
    }

    await tx.insert(festivalStandsAvailableReminders).values({
      campaignId: campaign!.id,
      festivalId: festival.id,
      audience: input.audience,
      trigger: variant.trigger,
      categories: told,
      triggerDetail: opened ? variant.triggerDetail : null,
      env: serverEnv.VERCEL_ENV,
      ...input.channels,
      createdByUserId: input.actorUserId,
      ...counts,
    });
    return { kind: "sent", campaignId: campaign!.id, ...counts };
  });
}

/** Of `standIds`, how many are available now in each category. */
export async function availableStandsByCategory(
  tx: NotifyTx | typeof db,
  festivalId: number,
  standIds: readonly number[],
): Promise<Map<StandsAvailableCategory, number>> {
  if (standIds.length === 0) return new Map();
  const rows = await tx
    .select({
      category: stands.standCategory,
      count: sql<number>`count(*)`.mapWith(Number),
    })
    .from(stands)
    .where(
      and(
        eq(stands.festivalId, festivalId),
        eq(stands.status, "available"),
        inArray(stands.id, [...standIds]),
        inArray(stands.standCategory, [...STANDS_AVAILABLE_CATEGORIES]),
      ),
    )
    .groupBy(stands.standCategory);
  return new Map(
    rows.map((row) => [row.category as StandsAvailableCategory, row.count]),
  );
}

async function audienceRecipients(
  tx: NotifyTx,
  festivalId: number,
  audience: StandsAvailableAudience,
  scope?: StandsAvailableScope,
) {
  const where = await audienceWhere(festivalId, audience, scope);
  if (!where) return [];
  // FOR KEY SHARE, as the reservations-open notice's: an account deleted
  // meanwhile waits for the send rather than failing it.
  const rows = await tx
    .select({ id: users.id, category: standCategoryOfUser })
    .from(users)
    .where(where)
    .orderBy(users.id)
    .for("key share");
  return rows.map((row) => ({
    id: row.id,
    category: row.category as StandsAvailableCategory,
  }));
}

export type StandsAvailableTrigger = "manual" | "stand_opened";

export type StandsAvailableReminderSummary = {
  campaignId: number;
  audience: StandsAvailableAudience;
  trigger: StandsAvailableTrigger;
  /** What the save did, for a stand-opened notice. */
  triggerDetail: string | null;
  /** The categories it told; null on reminders from before this was kept. */
  categories: StandsAvailableCategory[] | null;
  createdAt: Date;
  sentByName: string | null;
  channels: ReservationsOpenChannels;
  recipients: number;
  emails: number;
  emailsSent: number;
  pushes: number;
  pushesSent: number;
};

/** A festival's reminders, newest first, with how far their delivery got. */
export async function fetchStandsAvailableReminders(
  festivalId: number,
  limit = 10,
): Promise<StandsAvailableReminderSummary[]> {
  const { rows } = await db.execute<{
    campaign_id: number;
    audience: StandsAvailableAudience;
    trigger: StandsAvailableTrigger;
    trigger_detail: string | null;
    categories: StandsAvailableCategory[] | null;
    created_at: Date | string;
    sent_by: string | null;
    email: boolean;
    in_app: boolean;
    push: boolean;
    recipients: number;
    emails: number;
    pushes: number;
    emails_sent: number | string;
    pushes_sent: number | string;
  }>(sql`
    SELECT o.campaign_id, o.audience, o.trigger, o.trigger_detail,
      o.categories, o.created_at, o.recipients, o.emails,
      o.pushes, o.email, o.in_app, o.push,
      coalesce(nullif(btrim(u.display_name), ''),
        nullif(btrim(concat_ws(' ', u.first_name, u.last_name)), '')) AS sent_by,
      (SELECT count(*) FROM notification_deliveries d
        LEFT JOIN notifications n ON n.id = d.notification_id
        WHERE coalesce(d.campaign_id, n.campaign_id) = o.campaign_id
          AND d.channel = 'email' AND d.status = 'sent') AS emails_sent,
      (SELECT count(*) FROM notification_deliveries d
        JOIN notifications n ON n.id = d.notification_id
        WHERE n.campaign_id = o.campaign_id AND d.channel = 'push'
          AND d.status = 'sent') AS pushes_sent
    FROM festival_stands_available_reminders o
    LEFT JOIN users u ON u.id = o.created_by_user_id
    WHERE o.festival_id = ${festivalId}::int
    ORDER BY o.created_at DESC, o.campaign_id DESC
    LIMIT ${limit}::int
  `);
  return rows.map((row) => ({
    campaignId: Number(row.campaign_id),
    audience: row.audience,
    trigger: row.trigger,
    triggerDetail: row.trigger_detail,
    categories: row.categories,
    createdAt: new Date(row.created_at),
    sentByName: row.sent_by,
    channels: { email: row.email, inApp: row.in_app, push: row.push },
    recipients: Number(row.recipients),
    emails: Number(row.emails),
    emailsSent: Number(row.emails_sent),
    pushes: Number(row.pushes),
    pushesSent: Number(row.pushes_sent),
  }));
}

/** How far back a send for the same category is worth a warning. */
export const STANDS_AVAILABLE_REPEAT_WINDOW_MS = 60 * 60 * 1000;

export type RecentStandsAvailableSend = {
  campaignId: number;
  trigger: StandsAvailableTrigger;
  createdAt: Date;
  sentByName: string | null;
  /** Of the categories asked about, those this send told. */
  categories: StandsAvailableCategory[];
};

/**
 * Reminders of either trigger sent for the festival within the last
 * `windowMs` (by the database's clock, which wrote `created_at`) that told
 * any of `categories`, newest first. A reminder from before categories were
 * recorded has none: which it told is unknown, so it counts as overlapping
 * every category. `executor` lets a send run it under its own lock.
 */
export async function recentStandsAvailableSends(
  festivalId: number,
  categories: readonly StandsAvailableCategory[],
  windowMs: number = STANDS_AVAILABLE_REPEAT_WINDOW_MS,
  executor: NotifyTx | typeof db = db,
): Promise<RecentStandsAvailableSend[]> {
  if (categories.length === 0) return [];
  const { rows } = await executor.execute<{
    campaign_id: number;
    trigger: StandsAvailableTrigger;
    created_at: Date | string;
    categories: StandsAvailableCategory[] | null;
    sent_by: string | null;
  }>(sql`
    SELECT o.campaign_id, o.trigger, o.created_at, o.categories,
      coalesce(nullif(btrim(u.display_name), ''),
        nullif(btrim(concat_ws(' ', u.first_name, u.last_name)), '')) AS sent_by
    FROM festival_stands_available_reminders o
    LEFT JOIN users u ON u.id = o.created_by_user_id
    WHERE o.festival_id = ${festivalId}::int
      AND o.created_at >= now() - ${windowMs}::int * interval '1 millisecond'
      AND (o.categories IS NULL
        OR o.categories && ${sql.param([...categories])}::text[])
    ORDER BY o.created_at DESC, o.campaign_id DESC
    LIMIT 5
  `);
  return rows.map((row) => ({
    campaignId: Number(row.campaign_id),
    trigger: row.trigger,
    createdAt: new Date(row.created_at),
    sentByName: row.sent_by,
    categories: categories.filter(
      (category) => !row.categories || row.categories.includes(category),
    ),
  }));
}
