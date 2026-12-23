import { relations, type SQL, sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  serial,
  smallint,
  text,
  time,
  timestamp,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";

function money(columnName: string) {
  return numeric(columnName, { precision: 12, scale: 2, mode: "number" });
}

export const userRoleEnum = pgEnum("user_role", [
  "admin",
  "artist",
  "user",
  "festival_admin",
]);
export const userCategoryEnum = pgEnum("user_category", [
  "none",
  "illustration",
  "gastronomy",
  "entrepreneurship",
  "new_artist",
]);
export const userStatusEnum = pgEnum("user_status", [
  "verified",
  "pending",
  "rejected",
  "banned",
  "paused",
]);
export const genderEnum = pgEnum("gender", [
  "male",
  "female",
  "non_binary",
  "other",
  "undisclosed",
]);
export const participationTypeEnum = pgEnum("participation_type", [
  "standard",
  "live_activity",
]);
export const liveActCategoryEnum = pgEnum("live_act_category", [
  "music",
  "dance",
  "talk",
  "workshop",
  "other",
]);
export const liveActStatusEnum = pgEnum("live_act_status", [
  "pending",
  "backlog",
  "approved",
  "rejected",
]);
export const marketingBannerAudienceEnum = pgEnum("marketing_banner_audience", [
  "all",
  "public_only",
  "participants_only",
]);
export const storeStatusModeEnum = pgEnum("store_status_mode", [
  "auto",
  "open",
  "closed",
]);
export const storeSectionEnum = pgEnum("store_section", ["merch", "supplies"]);
export const categoryVisibilityEnum = pgEnum("category_visibility", [
  "hidden",
  "listed",
  "selectable",
]);

export const users = pgTable(
  "users",
  {
    id: serial("id").primaryKey(),
    bio: text("bio"),
    birthdate: timestamp("birthdate"),
    clerkId: text("clerk_id").unique().notNull(),
    displayName: text("display_name"),
    firstName: text("first_name"),
    email: text("email").unique().notNull(),
    imageUrl: text("image_url"),
    lastName: text("last_name"),
    phoneNumber: text("phone_number"),
    role: userRoleEnum("role").default("user").notNull(),
    category: userCategoryEnum("category").default("none").notNull(),
    status: userStatusEnum("status").default("pending").notNull(),
    gender: genderEnum("gender").default("undisclosed").notNull(),
    state: text("state"),
    country: text("country").default("BO").notNull(),
    verifiedAt: timestamp("verified_at"),
    shouldSubmitProducts: boolean("should_submit_products")
      .default(false)
      .notNull(),
    participationType: participationTypeEnum("participation_type")
      .default("standard")
      .notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (users) => [index("display_name_idx").on(users.displayName)],
);

/**
 * Durable outbox for profile deletions that cross Clerk + local DB.
 * If Clerk succeeds and the local delete fails, rows with
 * `clerkDeletedAt` set and `localDeletedAt` null can be reconciled.
 */
export const pendingUserDeletions = pgTable(
  "pending_user_deletions",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    clerkId: text("clerk_id").notNull(),
    clerkDeletedAt: timestamp("clerk_deleted_at"),
    /**
     * Set while a Clerk deletion was sent but its outcome is not known (a
     * timeout, or an error Clerk could not resolve). Cleared on a definite
     * answer. While set, the row is never released on a later "the login
     * still exists": the earlier request may still land.
     */
    clerkAttemptedAt: timestamp("clerk_attempted_at"),
    localDeletedAt: timestamp("local_deleted_at"),
    lastError: text("last_error"),
    attempts: integer("attempts").default(0).notNull(),
    nextAttemptAt: timestamp("next_attempt_at").defaultNow().notNull(),
    // Held only between the local delete and a confirmed send, then nulled;
    // the profile row is gone by then, so there is nowhere else to read it.
    recipientEmail: text("recipient_email"),
    emailSentAt: timestamp("email_sent_at"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("pending_user_deletions_clerk_id_idx").on(t.clerkId),
    index("pending_user_deletions_reconcile_idx").on(
      t.clerkDeletedAt,
      t.localDeletedAt,
    ),
    index("pending_user_deletions_retry_idx").on(
      t.localDeletedAt,
      t.nextAttemptAt,
      t.attempts,
    ),
    index("pending_user_deletions_email_outbox_idx").on(
      t.localDeletedAt,
      t.emailSentAt,
    ),
  ],
);

export const userStatusEvents = pgTable("user_status_events", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  fromStatus: userStatusEnum("from_status").notNull(),
  toStatus: userStatusEnum("to_status").notNull(),
  reason: text("reason"),
  createdByUserId: integer("created_by_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const userStatusEventsRelations = relations(
  userStatusEvents,
  ({ one }) => ({
    user: one(users, {
      fields: [userStatusEvents.userId],
      references: [users.id],
      relationName: "targetUserStatusEvents",
    }),
    createdBy: one(users, {
      fields: [userStatusEvents.createdByUserId],
      references: [users.id],
      relationName: "createdUserStatusEvents",
    }),
  }),
);

/**
 * One row per time an admin changed the address a person signs in with. It is
 * the audit of who moved whom from which address to which, and the durable
 * record of a change in flight. Clerk changes outside any transaction, so a
 * row with `clerk_changed_at` set and `completed_at` null is a run that
 * stopped before the database followed. Running the action again finishes
 * the change on a NEW row and leaves that one as history, so only the latest
 * row for a user says whether the database is still behind.
 * Deleting the profile blanks both addresses and keeps the rest.
 */
export const userEmailChanges = pgTable(
  "user_email_changes",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    /** Kept as text so the audit still names the account once a row is gone. */
    clerkId: text("clerk_id").notNull(),
    /** Equal to `newEmail`, case aside, on a resync. Blank once deleted. */
    oldEmail: text("old_email").notNull(),
    newEmail: text("new_email").notNull(),
    changedByUserId: integer("changed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    /** Connected accounts removed in Clerk, e.g. `oauth_google`. */
    unlinkedProviders: text("unlinked_providers")
      .array()
      .default(sql`'{}'::text[]`)
      .notNull(),
    clerkChangedAt: timestamp("clerk_changed_at"),
    completedAt: timestamp("completed_at"),
    /** A code, never a Clerk or driver message: those can quote an address. */
    lastError: text("last_error"),
    /** `sent`, or a log-safe failure type such as `resend:validation_error`. */
    oldNoticeStatus: text("old_notice_status"),
    newNoticeStatus: text("new_notice_status"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("user_email_changes_user_created_idx").on(t.userId, t.createdAt),
  ],
);
export const userEmailChangesRelations = relations(
  userEmailChanges,
  ({ one }) => ({
    user: one(users, {
      fields: [userEmailChanges.userId],
      references: [users.id],
      relationName: "emailChanges",
    }),
    changedBy: one(users, {
      fields: [userEmailChanges.changedByUserId],
      references: [users.id],
      relationName: "emailChangesMade",
    }),
  }),
);

export const usersRelations = relations(users, ({ many, one }) => ({
  userRequests: many(userRequests),
  userSocials: many(userSocials),
  participations: many(reservationParticipants),
  createdExternalParticipants: many(externalParticipants),
  scheduledTasks: many(scheduledTasks),
  invoices: many(invoices),
  profileTags: many(profileTags),
  profileSubcategories: many(profileSubcategories),
  userBadges: many(userBadges),
  // Named on both sides: `infractions` has four relations to `users` (the
  // person sanctioned, plus who created, resolved and voided it), and without
  // a name on this pair the relational query builder cannot tell which one
  // `users.infractions` inverts. It threw on every read, and the festival
  // participants page caught that and rendered an empty table.
  infractions: many(infractions, { relationName: "userInfractions" }),
  // Same pairing as `infractions` above: `sanctions` also carries created,
  // approved and revoked relations to `users`, so this one needs a name to be
  // resolvable. Nothing reads it yet; without this the first caller that does
  // would hit the same error.
  sanctions: many(sanctions, { relationName: "userSanctions" }),
  createdSanctions: many(sanctions, {
    relationName: "createdSanctions",
  }),
  approvedSanctions: many(sanctions, {
    relationName: "approvedSanctions",
  }),
  revokedSanctions: many(sanctions, {
    relationName: "revokedSanctions",
  }),
  participantProducts: many(participantProducts),
  festivalActivityVotes: many(festivalActivityVotes),
  standHolds: many(standHolds),
  postsAuthored: many(posts, { relationName: "postsAuthored" }),
  postsReviewed: many(posts, { relationName: "postsReviewed" }),
  statusEvents: many(userStatusEvents, {
    relationName: "targetUserStatusEvents",
  }),
  createdStatusEvents: many(userStatusEvents, {
    relationName: "createdUserStatusEvents",
  }),
  emailChanges: many(userEmailChanges, { relationName: "emailChanges" }),
  emailChangesMade: many(userEmailChanges, {
    relationName: "emailChangesMade",
  }),
  impersonationsAsAdmin: many(impersonationSessions, {
    relationName: "impersonationsAsAdmin",
  }),
  impersonationsAsSubject: many(impersonationSessions, {
    relationName: "impersonationsAsSubject",
  }),
  festivalTermsPublished: many(festivalTermsVersions, {
    relationName: "festivalTermsPublishedBy",
  }),
  festivalTermsCreated: many(festivalTermsVersions, {
    relationName: "festivalTermsCreatedBy",
  }),
  creditAccount: one(creditAccounts),
  creditTopUps: many(creditTopUps, { relationName: "creditTopUpUser" }),
  reviewedCreditTopUps: many(creditTopUps, {
    relationName: "creditTopUpReviewedBy",
  }),
  creditLedgerEntries: many(creditLedgerEntries, {
    relationName: "creditLedgerEntryUser",
  }),
  creditHolds: many(creditHolds),
  invoiceCreditAllocations: many(invoiceCreditAllocations),
  ownedReservationFeatureActions: many(reservationFeatureActions, {
    relationName: "reservationFeatureActionOwner",
  }),
  targetedReservationFeatureActions: many(reservationFeatureActions, {
    relationName: "reservationFeatureActionTargetPartner",
  }),
}));

export const tags = pgTable("tags", {
  id: serial("id").primaryKey(),
  label: text("name").notNull(),
  category: userCategoryEnum("category").default("none").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const tagsRelations = relations(tags, ({ many }) => ({
  profileTags: many(profileTags),
}));

export const profileTags = pgTable("profile_tags", {
  id: serial("id").primaryKey(),
  profileId: integer("profile_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  tagId: integer("tag_id")
    .notNull()
    .references(() => tags.id, { onDelete: "cascade" }),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const profileTagsRelations = relations(profileTags, ({ one }) => ({
  profile: one(users, {
    fields: [profileTags.profileId],
    references: [users.id],
  }),
  tag: one(tags, {
    fields: [profileTags.tagId],
    references: [tags.id],
  }),
}));

export const subcategories = pgTable(
  "subcategories",
  {
    id: serial("id").primaryKey(),
    label: text("name").notNull(),
    descriptionJson: jsonb("description_json"),
    descriptionHtml: text("description_html"),
    imageUrl: text("image_url"),
    imageFileKey: text("image_file_key"),
    sortOrder: integer("sort_order").default(0).notNull(),
    visibility: categoryVisibilityEnum("visibility")
      .default("selectable")
      .notNull(),
    isExclusive: boolean("is_exclusive").default(false).notNull(),
    isAdminAssignableOnly: boolean("is_admin_assignable_only")
      .default(false)
      .notNull(),
    category: userCategoryEnum("category").notNull().default("none"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("subcategories_category_lower_label_unique").on(
      table.category,
      sql`lower(${table.label})`,
    ),
    index("subcategories_visibility_category_sort_idx").on(
      table.visibility,
      table.category,
      table.sortOrder,
    ),
  ],
);
export const subcategoriesRelations = relations(subcategories, ({ many }) => ({
  profileSubcategories: many(profileSubcategories),
  standSubcategories: many(standSubcategories),
}));

export const profileSubcategories = pgTable("profile_subcategories", {
  id: serial("id").primaryKey(),
  profileId: integer("profile_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  subcategoryId: integer("subcategory_id")
    .notNull()
    .references(() => subcategories.id, { onDelete: "cascade" }),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const profileSubcategoriesRelations = relations(
  profileSubcategories,
  ({ one }) => ({
    profile: one(users, {
      fields: [profileSubcategories.profileId],
      references: [users.id],
    }),
    subcategory: one(subcategories, {
      fields: [profileSubcategories.subcategoryId],
      references: [subcategories.id],
    }),
  }),
);

export const festivalStatusEnum = pgEnum("festival_status", [
  "draft",
  "published",
  "active",
  "archived",
]);
export const festivalMapVersionEnum = pgEnum("festival_map_version", [
  "v1",
  "v2",
  "v3",
]);
export const festivalTypeEnum = pgEnum("festival_type", [
  "glitter",
  "twinkler",
  "festicker",
]);
export const festivals = pgTable(
  "festivals",
  {
    id: serial("id").primaryKey(),
    name: text("name").unique().notNull(),
    description: text("description"),
    address: text("address"),
    locationLabel: text("location_label"),
    locationUrl: text("location_url"),
    startDate: timestamp("start_date"),
    status: festivalStatusEnum("status").default("draft").notNull(),
    endDate: timestamp("end_date"),
    mapsVersion: festivalMapVersionEnum("maps_version").default("v1").notNull(),
    publicRegistration: boolean("public_registration").default(false).notNull(),
    participantTermsEnabled: boolean("participant_terms_enabled")
      .default(false)
      .notNull(),
    eventDayRegistration: boolean("event_day_registration")
      .default(false)
      .notNull(),
    keepStoreOpen: boolean("keep_store_open").default(false).notNull(),
    /**
     * The "reservations are open" notice: whether the cron sends it on its
     * own, and through which channels. A push needs the inbox item it opens,
     * so it is only on with `reservationsOpenNoticeInApp`.
     */
    reservationsOpenNoticeAuto: boolean("reservations_open_notice_auto")
      .default(true)
      .notNull(),
    reservationsOpenNoticeEmail: boolean("reservations_open_notice_email")
      .default(true)
      .notNull(),
    reservationsOpenNoticeInApp: boolean("reservations_open_notice_in_app")
      .default(true)
      .notNull(),
    reservationsOpenNoticePush: boolean("reservations_open_notice_push")
      .default(true)
      .notNull(),
    reservationsStartDate: timestamp("reservations_start_date")
      .defaultNow()
      .notNull(),
    reservationHoldMinutes: integer("reservation_hold_minutes")
      .default(5)
      .notNull(),
    generalMapUrl: text("general_map_url"),
    mascotUrl: text("mascot_url"),
    festivalType: festivalTypeEnum("festival_type")
      .default("glitter")
      .notNull(),
    illustrationPaymentQrCodeUrl: text("illustration_payment_qr_code_url"),
    gastronomyPaymentQrCodeUrl: text("gastronomy_payment_qr_code_url"),
    entrepreneurshipPaymentQrCodeUrl: text(
      "entrepreneurship_payment_qr_code_url",
    ),
    illustrationStandUrl: text("illustration_stand_url"),
    gastronomyStandUrl: text("gastronomy_stand_url"),
    entrepreneurshipStandUrl: text("entrepreneurship_stand_url"),
    festivalCode: text("festival_code"),
    festivalBannerUrl: text("festival_banner_url"),
    festivalBannerMobileUrl: text("festival_banner_mobile_url"),
    termsAndConditionsUrl: text("terms_and_conditions_url"),
    thumbnailUrl: text("thumbnail_url"),
    posterUrl: text("poster_url"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (festivals) => [
    index("name_idx").on(festivals.name),
    check(
      "festivals_reservation_hold_minutes_range",
      sql`${festivals.reservationHoldMinutes} >= 1 AND ${festivals.reservationHoldMinutes} <= 30`,
    ),
    check(
      "festivals_reservations_open_notice_channels",
      sql`(${festivals.reservationsOpenNoticeEmail} OR ${festivals.reservationsOpenNoticeInApp}) AND (NOT ${festivals.reservationsOpenNoticePush} OR ${festivals.reservationsOpenNoticeInApp})`,
    ),
  ],
);
export const festivalsRelations = relations(festivals, ({ many, one }) => ({
  userRequests: many(userRequests),
  standReservations: many(standReservations),
  stands: many(stands),
  tickets: many(tickets),
  festivalSectors: many(festivalSectors),
  festivalDates: many(festivalDates),
  festivalActivities: many(festivalActivities),
  badge: one(badges),
  infractions: many(infractions),
  statusEvents: many(festivalStatusEvents),
  sanctionFestivals: many(sanctionFestivals),
  creditHolds: many(creditHolds),
  reservationFeatureActions: many(reservationFeatureActions),
  credentialRules: many(festivalCredentialRules),
  externalCredentialOverrides: many(festivalExternalCredentialOverrides),
  staffMembers: many(festivalStaffMembers),
  extraCredentials: many(festivalExtraCredentials),
  credentialPrintBatches: many(credentialPrintBatches),
}));

export const festivalStatusEvents = pgTable(
  "festival_status_events",
  {
    id: serial("id").primaryKey(),
    festivalId: integer("festival_id")
      .notNull()
      .references(() => festivals.id, { onDelete: "restrict" }),
    fromStatus: festivalStatusEnum("from_status"),
    toStatus: festivalStatusEnum("to_status").notNull(),
    actorUserId: integer("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("festival_status_events_festival_id_created_at_idx").on(
      table.festivalId,
      table.createdAt,
    ),
  ],
);
export const festivalStatusEventsRelations = relations(
  festivalStatusEvents,
  ({ one }) => ({
    festival: one(festivals, {
      fields: [festivalStatusEvents.festivalId],
      references: [festivals.id],
    }),
    actor: one(users, {
      fields: [festivalStatusEvents.actorUserId],
      references: [users.id],
    }),
  }),
);

export const marketingBanners = pgTable(
  "marketing_banners",
  {
    id: serial("id").primaryKey(),
    /** Desktop / large screens (required) — 4:1 style art */
    imageUrl: text("image_url").notNull(),
    imageUrlTablet: text("image_url_tablet"),
    imageUrlMobile: text("image_url_mobile"),
    href: text("href").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    isVisible: boolean("is_visible").default(true).notNull(),
    audience: marketingBannerAudienceEnum("audience").default("all").notNull(),
    openInNewTab: boolean("open_in_new_tab").default(false).notNull(),
    label: text("label"),
    altText: text("alt_text"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("marketing_banners_sort_order_idx").on(t.sortOrder),
    index("marketing_banners_is_visible_idx").on(t.isVisible),
  ],
);

/** The links on `/links`, the page Glitter's social profiles point to. */
export const siteLinks = pgTable(
  "site_links",
  {
    id: serial("id").primaryKey(),
    /**
     * `link` is a card in the list; `social` is an icon in the row of social
     * profiles, one per network. Each kind is ordered on its own.
     */
    kind: text("kind").notNull().default("link"),
    label: text("label").notNull(),
    /** A path on this site, or an `https:` or `mailto:` address. */
    href: text("href").notNull(),
    /**
     * A featured icon (`SITE_LINK_ICONS`, app/lib/links/definitions.ts), one of
     * the library's (`lucide:camera`, `si:spotify`) or `none`. For a social
     * icon it is the network itself.
     */
    icon: text("icon").notNull().default("link"),
    /**
     * The drawing of an icon picked from the whole library (`lucide:…`,
     * `si:…`), kept as it was when picked so the page neither loads the
     * library nor loses the icon when the library drops it. Null for the
     * featured icons, which the app draws itself.
     */
    iconSvg: text("icon_svg"),
    /** A thumbnail shown in place of the icon: a file of ours on UploadThing. */
    imageUrl: text("image_url"),
    /**
     * How a link's card is drawn: `classic` (thumbnail beside the title) or
     * `featured` (its image large, the title under it).
     */
    layout: text("layout").notNull().default("classic"),
    /**
     * The link's schedule: shown from `visibleFrom` (if set) until
     * `visibleUntil` (if set), and only while `isVisible`. Both are instants;
     * the dashboard reads and writes them as Bolivia's time.
     */
    visibleFrom: timestamp("visible_from"),
    visibleUntil: timestamp("visible_until"),
    sortOrder: integer("sort_order").notNull().default(0),
    isVisible: boolean("is_visible").default(true).notNull(),
    /** Taps on the public page, counted by `/api/links/[id]/click`. */
    clickCount: integer("click_count").notNull().default(0),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("site_links_kind_sort_order_idx").on(t.kind, t.sortOrder),
    // Two admins adding the same network at once still leave one icon.
    uniqueIndex("site_links_one_social_per_network")
      .on(t.icon)
      .where(sql`${t.kind} = 'social'`),
  ],
);

/**
 * Settings of the `/links` page as a whole. One row at most (`id` 1); none
 * means the defaults.
 */
export const siteLinksSettings = pgTable("site_links_settings", {
  id: integer("id").primaryKey().default(1),
  /** Where the row of social icons goes: `top` (under the description) or `bottom`. */
  socialPosition: text("social_position").notNull().default("top"),
  /**
   * The page's header. Null is the stock one (Glitter's logo, name and
   * line); an empty description is a header with no line under the name.
   */
  title: text("title"),
  description: text("description"),
  /** A picture in place of the logo: a file of ours on UploadThing. */
  avatarUrl: text("avatar_url"),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

/*
 * Daily numbers of `/links`, one row per Bolivian day (`LINKS_TIME_ZONE`) and
 * source, never one per visit: what is kept is a count, with no address, no
 * browser and nothing else of the visitor's. `source` is one of
 * `LINKS_SOURCES` (app/lib/links/statistics.ts), read from the referrer.
 */

/** Times `/links` was shown, per day and source. */
export const siteLinksDailyViews = pgTable(
  "site_links_daily_views",
  {
    day: date("day", { mode: "string" }).notNull(),
    source: text("source").notNull(),
    views: integer("views").notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.day, t.source] }),
    check(
      "site_links_daily_views_source_check",
      sql`${t.source} in ('instagram', 'tiktok', 'facebook', 'direct', 'other')`,
    ),
    check("site_links_daily_views_views_check", sql`${t.views} >= 0`),
  ],
);

/**
 * Taps on a link or social icon, per day and source. When a link is deleted
 * its rows stay, with `link_id` emptied: the period's totals and sources do
 * not change after the fact, and the dashboard shows them together as
 * deleted links. Only the link's lifetime count (`click_count`) goes with it.
 */
export const siteLinksDailyClicks = pgTable(
  "site_links_daily_clicks",
  {
    id: serial("id").primaryKey(),
    linkId: integer("link_id").references(() => siteLinks.id, {
      onDelete: "set null",
    }),
    day: date("day", { mode: "string" }).notNull(),
    source: text("source").notNull(),
    clicks: integer("clicks").notNull().default(0),
  },
  (t) => [
    // A deleted link's rows (null `link_id`) may repeat a day and source.
    uniqueIndex("site_links_daily_clicks_link_day_source").on(
      t.linkId,
      t.day,
      t.source,
    ),
    index("site_links_daily_clicks_day_idx").on(t.day),
    check(
      "site_links_daily_clicks_source_check",
      sql`${t.source} in ('instagram', 'tiktok', 'facebook', 'direct', 'other')`,
    ),
    check("site_links_daily_clicks_clicks_check", sql`${t.clicks} >= 0`),
  ],
);

/**
 * Where each `/survey/{slug}` link leads (docs/IMPLEMENTATION-comunicados.md
 * §L8): an outside form an admin registers at `/dashboard/surveys`. A row
 * here wins over an entry of the same slug in the code's own list.
 */
export const surveyLinks = pgTable(
  "survey_links",
  {
    id: serial("id").primaryKey(),
    /** What the address names. Never changed: sent emails carry it. */
    slug: text("slug").notNull(),
    /** The form: https, on a host the app allows (`SURVEY_HOSTS`). */
    url: text("url").notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("survey_links_slug_unique").on(t.slug),
    // Lowercase words joined by hyphens, as `SURVEY_SLUG_PATTERN`.
    check(
      "survey_links_slug_check",
      sql`${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(${t.slug}) <= 80`,
    ),
    // The host allowlist lives in code; this only keeps anything but https out.
    check(
      "survey_links_url_check",
      sql`${t.url} ~ '^https://[^[:space:][:cntrl:]]+$' AND char_length(${t.url}) <= 2000`,
    ),
  ],
);

/** Mutable working copy for the public home page. */
export const landingPageDrafts = pgTable("landing_page_drafts", {
  pageKey: text("page_key").primaryKey(),
  content: jsonb("content")
    .$type<
      import("@/app/lib/landing_content/definitions").LandingPageContentV1
    >()
    .notNull(),
  version: integer("version").notNull(),
  updatedByUserId: integer("updated_by_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

/** Immutable snapshots; restoring always copies one back to the draft. */
export const landingPagePublications = pgTable(
  "landing_page_publications",
  {
    id: serial("id").primaryKey(),
    pageKey: text("page_key").notNull(),
    content: jsonb("content")
      .$type<
        import("@/app/lib/landing_content/definitions").LandingPageContentV1
      >()
      .notNull(),
    sourceDraftVersion: integer("source_draft_version").notNull(),
    publishedByUserId: integer("published_by_user_id").references(
      () => users.id,
      {
        onDelete: "set null",
      },
    ),
    publishedAt: timestamp("published_at").defaultNow().notNull(),
  },
  (table) => [
    index("landing_page_publications_page_key_id_idx").on(
      table.pageKey,
      table.id,
    ),
    index("landing_page_publications_published_by_user_id_idx").on(
      table.publishedByUserId,
    ),
  ],
);

/**
 * Per-section store configuration (one row per `section`: merch / supplies).
 * The storefront reads `mode` to decide whether to override the festival-based
 * auto-close for that section (see store-gate.ts): `auto` keeps the festival
 * behavior, `open` forces the section open, `closed` forces it closed and shows
 * the optional custom title/message to visitors.
 */
export const storeSettings = pgTable("store_settings", {
  id: serial("id").primaryKey(),
  section: storeSectionEnum("section").notNull().unique(),
  mode: storeStatusModeEnum("mode").default("auto").notNull(),
  closedTitle: text("closed_title"),
  closedMessage: text("closed_message"),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const festivalSectors = pgTable(
  "festival_sectors",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    description: text("description"),
    mapUrl: text("map_url"),
    festivalId: integer("festival_id")
      .notNull()
      .references(() => festivals.id, { onDelete: "cascade" }),
    orderInFestival: smallint("order_in_festival").notNull().default(1),
    mascotUrl: text("mascot_url"),
    mapOriginX: real("map_origin_x"),
    mapOriginY: real("map_origin_y"),
    mapWidth: real("map_width"),
    mapHeight: real("map_height"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (festivalSectors) => ({
    festivalSectorNameIdx: index("festival_sector_name_idx").on(
      festivalSectors.name,
    ),
  }),
);
export const festivalSectorsRelations = relations(
  festivalSectors,
  ({ many, one }) => ({
    festival: one(festivals, {
      fields: [festivalSectors.festivalId],
      references: [festivals.id],
    }),
    stands: many(stands),
    mapElements: many(mapElements),
  }),
);

export const festivalDates = pgTable(
  "festival_dates",
  {
    id: serial("id").primaryKey(),
    festivalId: integer("festival_id")
      .notNull()
      .references(() => festivals.id, { onDelete: "cascade" }),
    startDate: timestamp("start_date").notNull(),
    endDate: timestamp("end_date").notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (festivalDates) => ({
    festivalDatesFestivalIdIdx: index("festival_dates_festival_id_idx").on(
      festivalDates.festivalId,
    ),
  }),
);
export const festivalDatesRelations = relations(
  festivalDates,
  ({ one, many }) => ({
    festival: one(festivals, {
      fields: [festivalDates.festivalId],
      references: [festivals.id],
    }),
    collaboratorsAttendanceLogs: many(collaboratorsAttendanceLogs),
  }),
);

export const requestStatusEnum = pgEnum("participation_request_status", [
  "pending",
  "accepted",
  "rejected",
]);
export const reservationStatusEnum = pgEnum("reservation_status", [
  "pending",
  "verification_payment",
  "accepted",
  "rejected",
  "cancelled",
  "released",
]);
export const reservationSourceEnum = pgEnum("reservation_source", [
  "user_reservation",
  "admin_assignment",
  "legacy_unknown",
]);
export const standReservationEventTypeEnum = pgEnum(
  "stand_reservation_event_type",
  [
    "created",
    "confirmed",
    "rejected",
    "status_changed",
    "payment_submitted",
    "deadline_extended",
    "settlement_submitted",
    "settlement_approved",
    "settlement_rejected",
    "accepted",
    "deleted",
  ],
);
export const settlementSubmissionKindEnum = pgEnum(
  "settlement_submission_kind",
  ["payment_proof", "zero_value_entitlement"],
);
export const settlementSubmissionStatusEnum = pgEnum(
  "settlement_submission_status",
  ["submitted", "approved", "rejected"],
);
export const reservationNotificationJobStatusEnum = pgEnum(
  "reservation_notification_job_status",
  ["pending", "processing", "completed", "failed"],
);
export const reservationRequestStatusEnum = pgEnum(
  "reservation_request_status",
  ["in_progress", "completed"],
);
export const creditLedgerEntryTypeEnum = pgEnum("credit_ledger_entry_type", [
  "top_up",
  "spend",
  "reversal",
  "admin_grant",
  "admin_adjustment",
]);
export const creditHoldPurposeEnum = pgEnum("credit_hold_purpose", [
  "full_table_access",
]);
export const creditHoldStatusEnum = pgEnum("credit_hold_status", [
  "active",
  "captured",
  "released",
  "expired",
]);
export const creditTopUpStatusEnum = pgEnum("credit_top_up_status", [
  "awaiting_voucher",
  "under_review",
  "approved",
  "rejected",
  "expired",
]);
export const creditTopUpIntendedUseTypeEnum = pgEnum(
  "credit_top_up_intended_use_type",
  ["feature", "invoice", "debt"],
);
export const standGroupTypeEnum = pgEnum("stand_group_type", [
  "visual_group",
  "full_table",
]);
export const festivalReservationFeatureTypeEnum = pgEnum(
  "festival_reservation_feature_type",
  ["full_table", "late_partner", "reservation_release"],
);
export const reservationFeatureActionItemKindEnum = pgEnum(
  "reservation_feature_action_item_kind",
  ["feature_access", "shared_price_difference"],
);
export const reservationFeatureActionTypeEnum = pgEnum(
  "reservation_feature_action_type",
  ["full_table_access", "late_partner", "reservation_release"],
);
export const reservationFeatureActionStatusEnum = pgEnum(
  "reservation_feature_action_status",
  ["active", "fulfilled", "cancelled", "failed"],
);
export const externalParticipantTypeEnum = pgEnum("external_participant_type", [
  "institution",
  "social_organization",
  "sponsor",
  "partner",
  "public_entity",
  "invited_brand",
  "other",
]);

export const festivalTermsVersionStatusEnum = pgEnum(
  "festival_terms_version_status",
  ["draft", "published", "archived"],
);
export const festivalTermsSectionKindEnum = pgEnum(
  "festival_terms_section_kind",
  ["rich_text", "schedule"],
);
export const festivalTermsSectionLayoutEnum = pgEnum(
  "festival_terms_section_layout",
  ["plain", "accordion", "card"],
);

/**
 * Global participant terms document. One row (`festival-participant-terms`).
 * At most one version is `published` per document (older ones are `archived`);
 * `fetchPublishedFestivalTermsVersion` returns that row. Drafts are cloned
 * from the published snapshot and become immutable once published.
 */
export const festivalTermsDocuments = pgTable("festival_terms_documents", {
  id: serial("id").primaryKey(),
  slug: text("slug").unique().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const festivalTermsDocumentsRelations = relations(
  festivalTermsDocuments,
  ({ many }) => ({
    versions: many(festivalTermsVersions),
  }),
);

export const festivalTermsVersions = pgTable(
  "festival_terms_versions",
  {
    id: serial("id").primaryKey(),
    documentId: integer("document_id")
      .notNull()
      .references(() => festivalTermsDocuments.id, { onDelete: "restrict" }),
    versionNumber: integer("version_number").notNull(),
    status: festivalTermsVersionStatusEnum("status").default("draft").notNull(),
    changelog: text("changelog"),
    publishedAt: timestamp("published_at"),
    publishedByUserId: integer("published_by_user_id").references(
      () => users.id,
      { onDelete: "set null" },
    ),
    createdByUserId: integer("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("festival_terms_versions_document_number_unique").on(
      table.documentId,
      table.versionNumber,
    ),
    uniqueIndex("festival_terms_versions_one_draft_per_document")
      .on(table.documentId)
      .where(sql`${table.status} = 'draft'`),
    uniqueIndex("festival_terms_versions_one_published_per_document")
      .on(table.documentId)
      .where(sql`${table.status} = 'published'`),
    index("festival_terms_versions_document_status_idx").on(
      table.documentId,
      table.status,
    ),
  ],
);
export const festivalTermsVersionsRelations = relations(
  festivalTermsVersions,
  ({ one, many }) => ({
    document: one(festivalTermsDocuments, {
      fields: [festivalTermsVersions.documentId],
      references: [festivalTermsDocuments.id],
    }),
    publishedBy: one(users, {
      fields: [festivalTermsVersions.publishedByUserId],
      references: [users.id],
      relationName: "festivalTermsPublishedBy",
    }),
    createdBy: one(users, {
      fields: [festivalTermsVersions.createdByUserId],
      references: [users.id],
      relationName: "festivalTermsCreatedBy",
    }),
    sections: many(festivalTermsSections),
    acceptances: many(userRequests),
  }),
);

export const festivalTermsSections = pgTable(
  "festival_terms_sections",
  {
    id: serial("id").primaryKey(),
    versionId: integer("version_id")
      .notNull()
      .references(() => festivalTermsVersions.id, { onDelete: "cascade" }),
    sortOrder: integer("sort_order").notNull().default(0),
    kind: festivalTermsSectionKindEnum("kind").default("rich_text").notNull(),
    layout: festivalTermsSectionLayoutEnum("layout").default("plain").notNull(),
    title: text("title"),
    bodyJson: jsonb("body_json"),
    bodyHtml: text("body_html"),
    /** Empty array means every participant category. */
    audienceCategories: jsonb("audience_categories")
      .$type<string[]>()
      .default([])
      .notNull(),
    /** Empty array means every festival type. */
    audienceFestivalTypes: jsonb("audience_festival_types")
      .$type<string[]>()
      .default([])
      .notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("festival_terms_sections_version_sort_idx").on(
      table.versionId,
      table.sortOrder,
    ),
  ],
);
export const festivalTermsSectionsRelations = relations(
  festivalTermsSections,
  ({ one }) => ({
    version: one(festivalTermsVersions, {
      fields: [festivalTermsSections.versionId],
      references: [festivalTermsVersions.id],
    }),
  }),
);

export const requestTypeEnum = pgEnum("user_request_type", [
  "festival_participation",
  "become_artist",
]);
export const userRequests = pgTable(
  "user_requests",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    festivalId: integer("festival_id").references(() => festivals.id),
    type: requestTypeEnum("type").notNull().default("become_artist"),
    status: requestStatusEnum("status").default("pending").notNull(),
    termsVersionId: integer("terms_version_id").references(
      () => festivalTermsVersions.id,
      { onDelete: "restrict" },
    ),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("user_requests_terms_version_id_idx").on(table.termsVersionId),
    unique("user_requests_user_festival_type_unique").on(
      table.userId,
      table.festivalId,
      table.type,
    ),
  ],
);
export const userRequestsRelations = relations(userRequests, ({ one }) => ({
  user: one(users, {
    fields: [userRequests.userId],
    references: [users.id],
  }),
  festival: one(festivals, {
    fields: [userRequests.festivalId],
    references: [festivals.id],
  }),
  termsVersion: one(festivalTermsVersions, {
    fields: [userRequests.termsVersionId],
    references: [festivalTermsVersions.id],
  }),
}));

export const userSocialTypeEnum = pgEnum("user_social_type", [
  "instagram",
  "facebook",
  "tiktok",
  "twitter",
  "youtube",
]);
export const userSocials = pgTable("user_socials", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  type: userSocialTypeEnum("type").notNull(),
  username: text("username").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const userSocialsRelations = relations(userSocials, ({ one }) => ({
  user: one(users, {
    fields: [userSocials.userId],
    references: [users.id],
  }),
}));

export const standStatusEnum = pgEnum("stand_status", [
  "available",
  "held",
  "reserved",
  "confirmed",
  "disabled",
]);
export const standOrientationEnum = pgEnum("stand_orientation", [
  "portrait",
  "landscape",
]);
export const standZoneEnum = pgEnum("stand_zone", ["main", "secondary"]);
// An admin-declared set of physically adjoining stands. Grouping is never
// inferred from coordinates: map positions are placed freehand, so the gap
// between a joined pair and two unrelated neighbours is indistinguishable.
// Today a group only changes how the map draws and selects its members; the
// stands stay independently reservable.
export const standGroups = pgTable(
  "stand_groups",
  {
    id: serial("id").primaryKey(),
    festivalSectorId: integer("festival_sector_id")
      .notNull()
      .references(() => festivalSectors.id, { onDelete: "cascade" }),
    /**
     * `full_table` pairs exactly two stands into one physical table. The
     * exactly-two rule is a cross-row invariant the admin service and the
     * health report enforce; a column cannot express it.
     */
    type: standGroupTypeEnum("type").default("visual_group").notNull(),
    /**
     * What booking this whole table costs, replacing its halves' individual
     * price on the invoice.
     *
     * Priced per table rather than per category because stand prices already
     * vary by sector, and a table is worth what its own two halves are worth.
     * Null until an admin sets one, which withholds the table from
     * participants — it is not inventory until it has a price. Meaningless
     * outside `type = 'full_table'`, so returning a group to `visual_group`
     * clears it: re-enabling the feature asks the admin for a price again.
     */
    fullTablePrice: money("full_table_price"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (standGroups) => [
    index("stand_groups_festival_sector_id_idx").on(
      standGroups.festivalSectorId,
    ),
    index("stand_groups_type_idx").on(standGroups.type),
  ],
);
export const standGroupsRelations = relations(standGroups, ({ many, one }) => ({
  stands: many(stands),
  festivalSector: one(festivalSectors, {
    fields: [standGroups.festivalSectorId],
    references: [festivalSectors.id],
  }),
}));
export const stands = pgTable(
  "stands",
  {
    id: serial("id").primaryKey(),
    label: text("label"),
    status: standStatusEnum("status").default("available").notNull(),
    orientation: standOrientationEnum("orientation")
      .default("landscape")
      .notNull(),
    standNumber: integer("stand_number").notNull(),
    standCategory: userCategoryEnum("stand_category")
      .default("illustration")
      .notNull(),
    zone: standZoneEnum("zone").default("main").notNull(),
    width: real("width"),
    height: real("height"),
    positionLeft: real("position_left"),
    positionTop: real("position_top"),
    /**
     * Migration adapter, kept equal to `individual_price` by every writer.
     * Remove once no consumer reads it.
     */
    price: money("price").notNull().default(0),
    /** Total for one registered participant. */
    individualPrice: money("individual_price").notNull().default(0),
    /**
     * Total for owner plus one illustration partner — the whole reservation,
     * not a per-person price. Null where the category has no shared option.
     */
    sharedPrice: money("shared_price"),
    participationType: participationTypeEnum("participation_type")
      .default("standard")
      .notNull(),
    festivalId: integer("festival_id"),
    festivalSectorId: integer("festival_sector_id").references(
      () => festivalSectors.id,
      { onDelete: "cascade" },
    ),
    qrCodeId: integer("qr_code_id").references(() => qrCodes.id),
    standGroupId: integer("stand_group_id").references(() => standGroups.id, {
      onDelete: "set null",
    }),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (stands) => [
    index("stand_label_idx").on(stands.label),
    index("stands_festival_sector_id_idx").on(stands.festivalSectorId),
    index("stands_stand_group_id_idx").on(stands.standGroupId),
    check(
      "stands_individual_price_nonnegative",
      sql`${stands.individualPrice} >= 0`,
    ),
    check(
      "stands_shared_price_not_below_individual",
      sql`${stands.sharedPrice} IS NULL OR ${stands.sharedPrice} >= ${stands.individualPrice}`,
    ),
  ],
);
export const standRelations = relations(stands, ({ many, one }) => ({
  reservations: many(standReservations),
  festival: one(festivals, {
    fields: [stands.festivalId],
    references: [festivals.id],
  }),
  festivalSector: one(festivalSectors, {
    fields: [stands.festivalSectorId],
    references: [festivalSectors.id],
  }),
  qrCode: one(qrCodes, {
    fields: [stands.qrCodeId],
    references: [qrCodes.id],
  }),
  standGroup: one(standGroups, {
    fields: [stands.standGroupId],
    references: [standGroups.id],
  }),
  festivalActivityVotes: many(festivalActivityVotes),
  holds: many(standHolds),
  holdMembers: many(standHoldMembers),
  reservationMembers: many(standReservationStands),
  standSubcategories: many(standSubcategories),
}));

export const standSubcategories = pgTable("stand_subcategories", {
  id: serial("id").primaryKey(),
  standId: integer("stand_id")
    .notNull()
    .references(() => stands.id, { onDelete: "cascade" }),
  subcategoryId: integer("subcategory_id")
    .notNull()
    .references(() => subcategories.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const standSubcategoriesRelations = relations(
  standSubcategories,
  ({ one }) => ({
    stand: one(stands, {
      fields: [standSubcategories.standId],
      references: [stands.id],
    }),
    subcategory: one(subcategories, {
      fields: [standSubcategories.subcategoryId],
      references: [subcategories.id],
    }),
  }),
);

export const standHolds = pgTable(
  "stand_holds",
  {
    id: serial("id").primaryKey(),
    standId: integer("stand_id")
      .notNull()
      .references(() => stands.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    festivalId: integer("festival_id")
      .notNull()
      .references(() => festivals.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at").notNull(),
    // Transitional single-member adapter. A database trigger persists the
    // matching stand_hold_members row; Phase 3 removes this column once every
    // reader resolves members through the aggregate.
    priceAmountSnapshot: money("price_amount_snapshot"),
    individualPriceSnapshot: money("individual_price_snapshot"),
    sharedPriceSnapshot: money("shared_price_snapshot"),
    /** Set only when the hold covers both halves of a declared full table. */
    fullTablePriceSnapshot: money("full_table_price_snapshot"),
    idempotencyKey: text("idempotency_key"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (standHolds) => [
    uniqueIndex("stand_holds_stand_idx").on(standHolds.standId),
    uniqueIndex("stand_holds_user_festival_idx").on(
      standHolds.userId,
      standHolds.festivalId,
    ),
    uniqueIndex("stand_holds_idempotency_key_unique")
      .on(standHolds.idempotencyKey)
      .where(sql`${standHolds.idempotencyKey} IS NOT NULL`),
    index("stand_holds_expires_at_idx").on(standHolds.expiresAt),
    check(
      "stand_holds_expires_after_created",
      sql`${standHolds.expiresAt} > ${standHolds.createdAt}`,
    ),
  ],
);
export const standHoldsRelations = relations(standHolds, ({ one, many }) => ({
  stand: one(stands, {
    fields: [standHolds.standId],
    references: [stands.id],
  }),
  user: one(users, {
    fields: [standHolds.userId],
    references: [users.id],
  }),
  festival: one(festivals, {
    fields: [standHolds.festivalId],
    references: [festivals.id],
  }),
  members: many(standHoldMembers),
}));

/**
 * Aggregate members for stand capacity holds. The Phase 0B one-member cap is
 * gone: a hold may now carry the two halves of a full table. `stand_holds`
 * still keeps a `stand_id` adapter in step with member position 0 while the
 * remaining single-stand readers migrate.
 */
export const standHoldMembers = pgTable(
  "stand_hold_members",
  {
    id: serial("id").primaryKey(),
    holdId: integer("hold_id")
      .notNull()
      .references(() => standHolds.id, { onDelete: "cascade" }),
    standId: integer("stand_id")
      .notNull()
      .references(() => stands.id, { onDelete: "cascade" }),
    position: smallint("position").default(0).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("stand_hold_members_hold_position_unique").on(
      t.holdId,
      t.position,
    ),
    // The active-capacity guarantee. Safe as a plain unique index only because
    // every hold path deletes the aggregate before a stand can be reused.
    uniqueIndex("stand_hold_members_stand_id_unique").on(t.standId),
    index("stand_hold_members_hold_id_idx").on(t.holdId),
    check("stand_hold_members_position_nonnegative", sql`${t.position} >= 0`),
  ],
);
export const standHoldMembersRelations = relations(
  standHoldMembers,
  ({ one }) => ({
    hold: one(standHolds, {
      fields: [standHoldMembers.holdId],
      references: [standHolds.id],
    }),
    stand: one(stands, {
      fields: [standHoldMembers.standId],
      references: [stands.id],
    }),
  }),
);

export const standReservations = pgTable(
  "stand_reservations",
  {
    id: serial("id").primaryKey(),
    standId: integer("stand_id")
      .notNull()
      .references(() => stands.id),
    festivalId: integer("festival_id").notNull(),
    status: reservationStatusEnum("status").default("pending").notNull(),
    source: reservationSourceEnum("source")
      .default("user_reservation")
      .notNull(),
    ownerUserId: integer("owner_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    priceAmountSnapshot: money("price_amount_snapshot"),
    individualPriceSnapshot: money("individual_price_snapshot"),
    sharedPriceSnapshot: money("shared_price_snapshot"),
    /** Set only when the reservation covers both halves of a full table. */
    fullTablePriceSnapshot: money("full_table_price_snapshot"),
    bookedParticipantCount: smallint("booked_participant_count")
      .default(1)
      .notNull(),
    idempotencyKey: text("idempotency_key"),
    // When set and in the future, the reservation is hidden from participants:
    // the stand appears "available" and participant identity is withheld until
    // this moment. null means the reservation is visible immediately.
    revealAt: timestamp("reveal_at"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("stand_reservations_id_festival_id_unique").on(
      t.id,
      t.festivalId,
    ),
    // The parent capacity index is deliberately gone. Occupancy is guaranteed
    // at member level by `stand_reservation_stands_active_stand_unique`, which
    // PRD §11 always intended to replace it once verified in production. It had
    // to go for a stand exchange to be possible at all: both indexes are
    // partial, Postgres checks a unique index per row as the statement runs,
    // and a partial unique constraint cannot be declared DEFERRABLE — so a
    // swap has no legal intermediate value on this column, while the member
    // table can park a row on `released_at`.
    index("stand_reservations_owner_user_id_idx").on(t.ownerUserId),
    index("stand_reservations_stand_id_idx").on(t.standId),
    uniqueIndex("stand_reservations_idempotency_key_unique")
      .on(t.idempotencyKey)
      .where(sql`${t.idempotencyKey} IS NOT NULL`),
  ],
);
export const standReservationsRelations = relations(
  standReservations,
  ({ one, many }) => ({
    stand: one(stands, {
      fields: [standReservations.standId],
      references: [stands.id],
    }),
    festival: one(festivals, {
      fields: [standReservations.festivalId],
      references: [festivals.id],
    }),
    owner: one(users, {
      fields: [standReservations.ownerUserId],
      references: [users.id],
    }),
    participants: many(reservationParticipants),
    externalParticipants: many(reservationExternalParticipants),
    invoices: many(invoices),
    scheduledTasks: many(scheduledTasks),
    collaborators: many(reservationCollaborators),
    participantProducts: many(participantProducts),
    events: many(standReservationEvents),
    members: many(standReservationStands),
    featureActions: many(reservationFeatureActions),
  }),
);

/**
 * The stand membership of a reservation aggregate. A normal reservation has one
 * member; a full table has two halves of one declared pair.
 *
 * Unlike `stand_hold_members` this table is membership *history*: a member is
 * retired by stamping `released_at`, never deleted, so an admin downgrade of a
 * full table stays auditable.
 */
export const standReservationStands = pgTable(
  "stand_reservation_stands",
  {
    id: serial("id").primaryKey(),
    reservationId: integer("reservation_id")
      .notNull()
      .references(() => standReservations.id, { onDelete: "cascade" }),
    standId: integer("stand_id")
      .notNull()
      .references(() => stands.id, { onDelete: "restrict" }),
    position: smallint("position").default(0).notNull(),
    /** Set when this half stops occupying its stand; the row itself stays. */
    releasedAt: timestamp("released_at"),
    /**
     * Denormalised from the parent and maintained by database trigger. Occupancy
     * needs an index-backed guarantee, and a partial unique index cannot reach
     * into another table, so the predicate needs the status on this row.
     * Never write it from application code.
     */
    reservationStatus: reservationStatusEnum("reservation_status")
      .default("pending")
      .notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("stand_reservation_stands_reservation_position_unique").on(
      t.reservationId,
      t.position,
    ),
    uniqueIndex("stand_reservation_stands_reservation_stand_unique").on(
      t.reservationId,
      t.standId,
    ),
    // Member-level occupancy: one live, unreleased member per stand.
    uniqueIndex("stand_reservation_stands_active_stand_unique")
      .on(t.standId)
      .where(
        sql`${t.releasedAt} IS NULL AND ${t.reservationStatus} IN ('pending', 'verification_payment', 'accepted')`,
      ),
    index("stand_reservation_stands_stand_id_idx").on(t.standId),
    check(
      "stand_reservation_stands_position_nonnegative",
      sql`${t.position} >= 0`,
    ),
  ],
);
export const standReservationStandsRelations = relations(
  standReservationStands,
  ({ one }) => ({
    reservation: one(standReservations, {
      fields: [standReservationStands.reservationId],
      references: [standReservations.id],
    }),
    stand: one(stands, {
      fields: [standReservationStands.standId],
      references: [stands.id],
    }),
  }),
);

export const standReservationEvents = pgTable(
  "stand_reservation_events",
  {
    id: serial("id").primaryKey(),
    reservationId: integer("reservation_id")
      .notNull()
      .references(() => standReservations.id, { onDelete: "cascade" }),
    actorUserId: integer("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    eventType: standReservationEventTypeEnum("event_type").notNull(),
    fromStatus: reservationStatusEnum("from_status"),
    toStatus: reservationStatusEnum("to_status"),
    payload: jsonb("payload"),
    idempotencyKey: text("idempotency_key"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("stand_reservation_events_reservation_id_created_at_idx").on(
      table.reservationId,
      table.createdAt,
    ),
    uniqueIndex(
      "stand_reservation_events_reservation_id_idempotency_key_unique",
    )
      .on(table.reservationId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
  ],
);
export const standReservationEventsRelations = relations(
  standReservationEvents,
  ({ one }) => ({
    reservation: one(standReservations, {
      fields: [standReservationEvents.reservationId],
      references: [standReservations.id],
    }),
    actor: one(users, {
      fields: [standReservationEvents.actorUserId],
      references: [users.id],
    }),
  }),
);

export const reservationParticipants = pgTable(
  "participations",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    reservationId: integer("reservation_id")
      .notNull()
      .references(() => standReservations.id, { onDelete: "cascade" }),
    hasStamp: boolean("has_stamp").default(false).notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    unique("participations_user_reservation_unique").on(
      table.userId,
      table.reservationId,
    ),
  ],
);
export const participationsRelations = relations(
  reservationParticipants,
  ({ one }) => ({
    user: one(users, {
      fields: [reservationParticipants.userId],
      references: [users.id],
    }),
    reservation: one(standReservations, {
      fields: [reservationParticipants.reservationId],
      references: [standReservations.id],
    }),
  }),
);

export const externalParticipants = pgTable(
  "external_participants",
  {
    id: serial("id").primaryKey(),
    displayName: text("display_name").notNull(),
    type: externalParticipantTypeEnum("type").notNull(),
    customCategoryLabel: text("custom_category_label"),
    description: text("description"),
    imageUrl: text("image_url"),
    websiteUrl: text("website_url"),
    instagramUrl: text("instagram_url"),
    contactEmail: text("contact_email"),
    contactPhone: text("contact_phone"),
    createdByUserId: integer("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (externalParticipants) => [
    index("external_participants_display_name_idx").on(
      externalParticipants.displayName,
    ),
  ],
);
export const externalParticipantsRelations = relations(
  externalParticipants,
  ({ one, many }) => ({
    createdByUser: one(users, {
      fields: [externalParticipants.createdByUserId],
      references: [users.id],
    }),
    reservations: many(reservationExternalParticipants),
  }),
);

export const reservationExternalParticipants = pgTable(
  "reservation_external_participants",
  {
    id: serial("id").primaryKey(),
    externalParticipantId: integer("external_participant_id")
      .notNull()
      .references(() => externalParticipants.id, { onDelete: "cascade" }),
    reservationId: integer("reservation_id")
      .notNull()
      .references(() => standReservations.id, { onDelete: "cascade" }),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (reservationExternalParticipants) => [
    index("reservation_external_participants_reservation_id_idx").on(
      reservationExternalParticipants.reservationId,
    ),
    unique("reservation_external_participants_unique").on(
      reservationExternalParticipants.externalParticipantId,
      reservationExternalParticipants.reservationId,
    ),
  ],
);
export const reservationExternalParticipantsRelations = relations(
  reservationExternalParticipants,
  ({ one }) => ({
    externalParticipant: one(externalParticipants, {
      fields: [reservationExternalParticipants.externalParticipantId],
      references: [externalParticipants.id],
    }),
    reservation: one(standReservations, {
      fields: [reservationExternalParticipants.reservationId],
      references: [standReservations.id],
    }),
  }),
);

export const eventDiscoveryEnum = pgEnum("event_discovery", [
  "facebook",
  "instagram",
  "tiktok",
  "cba",
  "friends",
  "participant_invitation",
  "casual",
  "la_rota",
  "other",
]);
export const visitors = pgTable("visitors", {
  id: serial("id").primaryKey(),
  firstName: text("first_name"),
  lastName: text("last_name"),
  email: text("email").unique().notNull(),
  phoneNumber: text("phone_number").notNull(),
  eventDiscovery: eventDiscoveryEnum("event_discovery")
    .notNull()
    .default("other"),
  gender: genderEnum("gender").notNull().default("undisclosed"),
  birthdate: timestamp("birthdate").notNull(),
  /**
   * "Quiero recibir novedades" at registration. Null on visitors who
   * registered before the question existed: they are assumed to have
   * agreed. A tick records consent; leaving it unticked later never
   * withdraws it (unsubscribing does).
   */
  newsOptIn: boolean("news_opt_in"),
  /** When they last ticked it. */
  newsOptInAt: timestamp("news_opt_in_at"),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const visitorsRelations = relations(visitors, ({ many }) => ({
  tickets: many(tickets),
}));

export const ticketStatusEnum = pgEnum("ticket_status", [
  "pending",
  "checked_in",
]);
export const tickets = pgTable("tickets", {
  id: serial("id").primaryKey(),
  date: timestamp("date").notNull(),
  status: ticketStatusEnum("status").default("pending").notNull(),
  visitorId: integer("visitor_id").notNull(),
  isEventDayCreation: boolean("is_event_day_creation").default(false).notNull(),
  festivalId: integer("festival_id").notNull(),
  numberOfVisitors: integer("number_of_visitors").default(1).notNull(),
  ticketNumber: integer("ticket_number"),
  checkedInAt: timestamp("checked_in_at"),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const ticketRelations = relations(tickets, ({ one }) => ({
  visitor: one(visitors, {
    fields: [tickets.visitorId],
    references: [visitors.id],
  }),
  festival: one(festivals, {
    fields: [tickets.festivalId],
    references: [festivals.id],
  }),
}));

export const scheduledTaskTypeEnum = pgEnum("scheduled_task_type", [
  "profile_creation",
  "stand_reservation",
]);
export const scheduledTasks = pgTable("scheduled_tasks", {
  id: serial("id").primaryKey(),
  taskType: scheduledTaskTypeEnum("task_type")
    .default("profile_creation")
    .notNull(),
  dueDate: timestamp("due_date").notNull(),
  completedAt: timestamp("completed_at"),
  reminderTime: timestamp("reminder_time").notNull(),
  reminderSentAt: timestamp("reminder_sent_at"),
  profileId: integer("profile_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  reservationId: integer("reservation_id").references(
    () => standReservations.id,
    { onDelete: "cascade" },
  ),
  ranAfterDueDate: boolean("ran_after_due_date").default(false).notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const scheduledTasksRelations = relations(scheduledTasks, ({ one }) => ({
  profile: one(users, {
    fields: [scheduledTasks.profileId],
    references: [users.id],
  }),
  reservation: one(standReservations, {
    fields: [scheduledTasks.reservationId],
    references: [standReservations.id],
  }),
}));

export const invoiceStatusEnum = pgEnum("invoice_status", [
  "pending",
  "verification_payment",
  "paid",
  "cancelled",
]);
export const invoices = pgTable("invoices", {
  id: serial("id").primaryKey(),
  originalAmount: money("original_amount").default(0).notNull(),
  discountAmount: money("discount_amount").default(0).notNull(),
  amount: money("amount").notNull(),
  date: timestamp("date").notNull(),
  dueAt: timestamp("due_at"),
  status: invoiceStatusEnum("status").default("pending").notNull(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  reservationId: integer("reservation_id")
    .notNull()
    .references(() => standReservations.id, { onDelete: "cascade" }),
  discountCodeId: integer("discount_code_id").references(
    () => discountCodes.id,
    { onDelete: "set null" },
  ),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const invoicesRelations = relations(invoices, ({ one, many }) => ({
  user: one(users, {
    fields: [invoices.userId],
    references: [users.id],
  }),
  reservation: one(standReservations, {
    fields: [invoices.reservationId],
    references: [standReservations.id],
  }),
  discountCode: one(discountCodes, {
    fields: [invoices.discountCodeId],
    references: [discountCodes.id],
  }),
  payments: many(payments),
  settlementSubmissions: many(invoiceSettlementSubmissions),
  creditAllocations: many(invoiceCreditAllocations),
}));

export const payments = pgTable(
  "payments",
  {
    id: serial("id").primaryKey(),
    amount: money("amount").notNull(),
    date: timestamp("date").notNull(),
    invoiceId: integer("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "cascade" }),
    voucherUrl: text("voucher_url").notNull(),
    fileKey: text("file_key"),
    uploadedByUserId: integer("uploaded_by_user_id").references(
      () => users.id,
      {
        onDelete: "set null",
      },
    ),
    idempotencyKey: text("idempotency_key"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("payments_invoice_id_idx").on(t.invoiceId),
    uniqueIndex("payments_invoice_id_idempotency_key_unique")
      .on(t.invoiceId, t.idempotencyKey)
      .where(sql`${t.idempotencyKey} IS NOT NULL`),
    uniqueIndex("payments_file_key_unique")
      .on(t.fileKey)
      .where(sql`${t.fileKey} IS NOT NULL`),
  ],
);
export const paymentsRelations = relations(payments, ({ one }) => ({
  invoice: one(invoices, {
    fields: [payments.invoiceId],
    references: [invoices.id],
  }),
  uploadedBy: one(users, {
    fields: [payments.uploadedByUserId],
    references: [users.id],
  }),
}));

export const invoiceSettlementSubmissions = pgTable(
  "invoice_settlement_submissions",
  {
    id: serial("id").primaryKey(),
    invoiceId: integer("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "cascade" }),
    paymentId: integer("payment_id").references(() => payments.id, {
      onDelete: "set null",
    }),
    voucherUrl: text("voucher_url"),
    fileKey: text("file_key"),
    uploadedByUserId: integer("uploaded_by_user_id").references(
      () => users.id,
      {
        onDelete: "set null",
      },
    ),
    kind: settlementSubmissionKindEnum("kind")
      .default("payment_proof")
      .notNull(),
    status: settlementSubmissionStatusEnum("status")
      .default("submitted")
      .notNull(),
    reviewedByUserId: integer("reviewed_by_user_id").references(
      () => users.id,
      {
        onDelete: "set null",
      },
    ),
    reviewedAt: timestamp("reviewed_at"),
    rejectionReason: text("rejection_reason"),
    evidenceSnapshot: jsonb("evidence_snapshot"),
    idempotencyKey: text("idempotency_key"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    index("invoice_settlement_submissions_invoice_id_idx").on(t.invoiceId),
    uniqueIndex(
      "invoice_settlement_submissions_invoice_id_idempotency_key_unique",
    )
      .on(t.invoiceId, t.idempotencyKey)
      .where(sql`${t.idempotencyKey} IS NOT NULL`),
    uniqueIndex("invoice_settlement_submissions_one_submitted")
      .on(t.invoiceId)
      .where(sql`${t.status} = 'submitted'`),
    check(
      "invoice_settlement_submissions_kind_payment_id",
      sql`(${t.kind} = 'payment_proof' AND ${t.paymentId} IS NOT NULL) OR (${t.kind} = 'zero_value_entitlement' AND ${t.paymentId} IS NULL)`,
    ),
  ],
);
export const invoiceSettlementSubmissionsRelations = relations(
  invoiceSettlementSubmissions,
  ({ one }) => ({
    invoice: one(invoices, {
      fields: [invoiceSettlementSubmissions.invoiceId],
      references: [invoices.id],
    }),
    payment: one(payments, {
      fields: [invoiceSettlementSubmissions.paymentId],
      references: [payments.id],
    }),
    uploadedBy: one(users, {
      fields: [invoiceSettlementSubmissions.uploadedByUserId],
      references: [users.id],
    }),
    reviewedBy: one(users, {
      fields: [invoiceSettlementSubmissions.reviewedByUserId],
      references: [users.id],
    }),
  }),
);

/**
 * These rows are created by the later feature flows. Defining the aggregate
 * now lets a credit hold have one durable owner from its first use.
 */
/**
 * Per-festival availability and price for an optional reservation feature.
 *
 * `category` is only meaningful for `full_table`, which is priced separately
 * for illustration and entrepreneurship; the other types are festival-wide and
 * store null. `deadline_override_at` only applies to `late_partner`, whose
 * default is the earliest festival start minus 21 days.
 */
export const festivalReservationFeatures = pgTable(
  "festival_reservation_features",
  {
    id: serial("id").primaryKey(),
    festivalId: integer("festival_id")
      .notNull()
      .references(() => festivals.id, { onDelete: "cascade" }),
    type: festivalReservationFeatureTypeEnum("type").notNull(),
    category: userCategoryEnum("category"),
    enabled: boolean("enabled").default(false).notNull(),
    creditPrice: money("credit_price").notNull(),
    deadlineOverrideAt: timestamp("deadline_override_at"),
    updatedByUserId: integer("updated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    // The PRD's "(festival_id, type, category) with nulls treated as equal"
    // split into two partial uniques: Postgres treats nulls as distinct, so a
    // single index would let duplicate festival-wide rows through.
    uniqueIndex("festival_reservation_features_scoped_unique")
      .on(t.festivalId, t.type, t.category)
      .where(sql`${t.category} IS NOT NULL`),
    uniqueIndex("festival_reservation_features_festival_wide_unique")
      .on(t.festivalId, t.type)
      .where(sql`${t.category} IS NULL`),
    index("festival_reservation_features_festival_id_idx").on(t.festivalId),
    check(
      "festival_reservation_features_credit_price_nonnegative",
      sql`${t.creditPrice} >= 0`,
    ),
    // The IS NOT NULL guard is load-bearing: `category IN (...)` yields NULL
    // for a null category, and a CHECK passes on NULL, so without it a
    // full_table row with no category would slip through.
    check(
      "festival_reservation_features_category_by_type",
      sql`(${t.type} = 'full_table' AND ${t.category} IS NOT NULL
           AND ${t.category} IN ('illustration', 'entrepreneurship'))
          OR (${t.type} <> 'full_table' AND ${t.category} IS NULL)`,
    ),
    check(
      "festival_reservation_features_deadline_by_type",
      sql`${t.deadlineOverrideAt} IS NULL OR ${t.type} = 'late_partner'`,
    ),
  ],
);
export const festivalReservationFeaturesRelations = relations(
  festivalReservationFeatures,
  ({ one, many }) => ({
    festival: one(festivals, {
      fields: [festivalReservationFeatures.festivalId],
      references: [festivals.id],
    }),
    updatedByUser: one(users, {
      fields: [festivalReservationFeatures.updatedByUserId],
      references: [users.id],
    }),
    actions: many(reservationFeatureActions),
  }),
);

export const reservationFeatureActions = pgTable(
  "reservation_feature_actions",
  {
    id: serial("id").primaryKey(),
    festivalId: integer("festival_id")
      .notNull()
      .references(() => festivals.id, { onDelete: "cascade" }),
    reservationId: integer("reservation_id").references(
      () => standReservations.id,
      { onDelete: "set null" },
    ),
    ownerUserId: integer("owner_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    type: reservationFeatureActionTypeEnum("type").notNull(),
    status: reservationFeatureActionStatusEnum("status")
      .default("active")
      .notNull(),
    /**
     * The configuration this action was priced from. Nullable because the
     * column arrives after Phase 1A actions already exist; new actions set it.
     * Restricted on delete so a priced action always keeps its provenance.
     */
    featureConfigId: integer("feature_config_id").references(
      () => festivalReservationFeatures.id,
      { onDelete: "restrict" },
    ),
    featurePriceSnapshot: money("feature_price_snapshot").notNull(),
    targetPartnerUserId: integer("target_partner_user_id").references(
      () => users.id,
      { onDelete: "set null" },
    ),
    individualPriceSnapshot: money("individual_price_snapshot"),
    sharedPriceSnapshot: money("shared_price_snapshot"),
    idempotencyKey: text("idempotency_key"),
    failureCode: text("failure_code"),
    fulfilledAt: timestamp("fulfilled_at"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("reservation_feature_actions_owner_festival_idx").on(
      t.ownerUserId,
      t.festivalId,
    ),
    index("reservation_feature_actions_reservation_id_idx").on(t.reservationId),
    uniqueIndex("reservation_feature_actions_idempotency_key_unique")
      .on(t.idempotencyKey)
      .where(sql`${t.idempotencyKey} IS NOT NULL`),
    index("reservation_feature_actions_feature_config_id_idx").on(
      t.featureConfigId,
    ),
    check(
      "reservation_feature_actions_feature_price_nonnegative",
      sql`${t.featurePriceSnapshot} >= 0`,
    ),
  ],
);

/**
 * Explicit amount breakdown for accounting. A late partner charges a shared
 * price difference plus the feature price; both are stored separately even
 * when one credit spend covers the total.
 */
export const reservationFeatureActionItems = pgTable(
  "reservation_feature_action_items",
  {
    id: serial("id").primaryKey(),
    featureActionId: integer("feature_action_id")
      .notNull()
      .references(() => reservationFeatureActions.id, { onDelete: "cascade" }),
    kind: reservationFeatureActionItemKindEnum("kind").notNull(),
    amount: money("amount").notNull(),
    descriptionSnapshot: text("description_snapshot"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("reservation_feature_action_items_action_kind_unique").on(
      t.featureActionId,
      t.kind,
    ),
    check(
      "reservation_feature_action_items_amount_nonnegative",
      sql`${t.amount} >= 0`,
    ),
  ],
);
export const reservationFeatureActionItemsRelations = relations(
  reservationFeatureActionItems,
  ({ one }) => ({
    featureAction: one(reservationFeatureActions, {
      fields: [reservationFeatureActionItems.featureActionId],
      references: [reservationFeatureActions.id],
    }),
  }),
);

/**
 * Per-edition finance parameters (docs/IMPLEMENTATION-finanzas.md §4.12). One
 * row per festival, written the first time an admin changes a value; no row
 * means every value is its default.
 */
export const financeFestivalSettings = pgTable(
  "finance_festival_settings",
  {
    festivalId: integer("festival_id")
      .primaryKey()
      .references(() => festivals.id, { onDelete: "cascade" }),
    /**
     * How many days before `festivals.reservations_start_date` a credit
     * purchase starts counting as this edition's money on the finance page.
     * Null is the default (`DEFAULT_CREDIT_LEAD_DAYS`). It only regroups
     * figures on that page: no balance, payment or reservation reads it.
     */
    creditLeadDays: smallint("credit_lead_days"),
    updatedByUserId: integer("updated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    check(
      "finance_festival_settings_credit_lead_days_range",
      sql`${t.creditLeadDays} IS NULL OR ${t.creditLeadDays} BETWEEN 0 AND 30`,
    ),
  ],
);

/** Locked projection; the append-only ledger remains the source of truth. */
export const creditAccounts = pgTable(
  "credit_accounts",
  {
    userId: integer("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    cachedBalance: money("cached_balance").default(0).notNull(),
    version: integer("version").default(0).notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [check("credit_accounts_version_nonnegative", sql`${t.version} >= 0`)],
);

export const creditTopUps = pgTable(
  "credit_top_ups",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    amount: money("amount").notNull(),
    status: creditTopUpStatusEnum("status")
      .default("awaiting_voucher")
      .notNull(),
    intendedUseType:
      creditTopUpIntendedUseTypeEnum("intended_use_type").notNull(),
    intendedUseId: integer("intended_use_id"),
    /**
     * Which feature a `feature` top-up was opened for.
     *
     * `intended_use_id` holds the festival, which was enough while full table
     * was the only purchasable feature. It is not enough now: the upload
     * callback activates full-table access off the back of a feature purchase,
     * and without this a participant buying credits to release a reservation
     * would have them earmarked for a table they never asked for.
     *
     * Null for invoice and debt top-ups, and for feature rows created before
     * this column existed — all of which were full table.
     */
    intendedFeatureType: festivalReservationFeatureTypeEnum(
      "intended_feature_type",
    ),
    uploadDeadlineAt: timestamp("upload_deadline_at").notNull(),
    voucherUrl: text("voucher_url"),
    fileKey: text("file_key"),
    submittedAt: timestamp("submitted_at"),
    reviewedByUserId: integer("reviewed_by_user_id").references(
      () => users.id,
      { onDelete: "set null" },
    ),
    reviewedAt: timestamp("reviewed_at"),
    rejectionReason: text("rejection_reason"),
    idempotencyKey: text("idempotency_key").notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("credit_top_ups_idempotency_key_unique").on(t.idempotencyKey),
    uniqueIndex("credit_top_ups_file_key_unique")
      .on(t.fileKey)
      .where(sql`${t.fileKey} IS NOT NULL`),
    index("credit_top_ups_user_status_idx").on(t.userId, t.status),
    check("credit_top_ups_amount_positive", sql`${t.amount} > 0`),
    check(
      "credit_top_ups_deadline_after_created",
      sql`${t.uploadDeadlineAt} > ${t.createdAt}`,
    ),
  ],
);

export const creditLedgerEntries = pgTable(
  "credit_ledger_entries",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    amount: money("amount").notNull(),
    type: creditLedgerEntryTypeEnum("type").notNull(),
    status: text("status").default("posted").notNull(),
    topUpId: integer("top_up_id").references(() => creditTopUps.id, {
      onDelete: "restrict",
    }),
    featureActionId: integer("feature_action_id").references(
      () => reservationFeatureActions.id,
      { onDelete: "restrict" },
    ),
    reversesEntryId: integer("reverses_entry_id"),
    idempotencyKey: text("idempotency_key").notNull(),
    metadata: jsonb("metadata")
      .$type<Record<string, string>>()
      .default({})
      .notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("credit_ledger_entries_idempotency_key_unique").on(
      t.idempotencyKey,
    ),
    uniqueIndex("credit_ledger_entries_top_up_issue_unique")
      .on(t.topUpId)
      .where(sql`${t.type} = 'top_up'`),
    uniqueIndex("credit_ledger_entries_top_up_reversal_unique")
      .on(t.topUpId)
      .where(sql`${t.type} = 'reversal'`),
    uniqueIndex("credit_ledger_entries_feature_spend_unique")
      .on(t.featureActionId)
      .where(sql`${t.type} = 'spend'`),
    index("credit_ledger_entries_user_created_idx").on(t.userId, t.createdAt),
    check("credit_ledger_entries_amount_nonzero", sql`${t.amount} <> 0`),
    check("credit_ledger_entries_posted_only", sql`${t.status} = 'posted'`),
    check(
      "credit_ledger_entries_type_amount_direction",
      sql`(${t.type} IN ('top_up', 'admin_grant') AND ${t.amount} > 0)
        OR (${t.type} IN ('spend', 'reversal') AND ${t.amount} < 0)
        OR ${t.type} = 'admin_adjustment'`,
    ),
    foreignKey({
      name: "credit_ledger_entries_reverses_entry_id_fk",
      columns: [t.reversesEntryId],
      foreignColumns: [t.id],
    }).onDelete("restrict"),
  ],
);

export const creditHolds = pgTable(
  "credit_holds",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    festivalId: integer("festival_id")
      .notNull()
      .references(() => festivals.id, { onDelete: "cascade" }),
    amount: money("amount").notNull(),
    purpose: creditHoldPurposeEnum("purpose").notNull(),
    status: creditHoldStatusEnum("status").default("active").notNull(),
    featureActionId: integer("feature_action_id")
      .notNull()
      .references(() => reservationFeatureActions.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at"),
    idempotencyKey: text("idempotency_key").notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("credit_holds_feature_action_id_unique").on(t.featureActionId),
    uniqueIndex("credit_holds_idempotency_key_unique").on(t.idempotencyKey),
    index("credit_holds_user_status_idx").on(t.userId, t.status),
    check("credit_holds_amount_positive", sql`${t.amount} > 0`),
  ],
);

/** Created in Phase 1A; applying allocations is deliberately deferred to 1B. */
export const invoiceCreditAllocations = pgTable(
  "invoice_credit_allocations",
  {
    id: serial("id").primaryKey(),
    invoiceId: integer("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    amount: money("amount").notNull(),
    ledgerEntryId: integer("ledger_entry_id")
      .notNull()
      .references(() => creditLedgerEntries.id, { onDelete: "restrict" }),
    idempotencyKey: text("idempotency_key").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("invoice_credit_allocations_ledger_entry_id_unique").on(
      t.ledgerEntryId,
    ),
    uniqueIndex("invoice_credit_allocations_idempotency_key_unique").on(
      t.idempotencyKey,
    ),
    index("invoice_credit_allocations_invoice_id_idx").on(t.invoiceId),
    check("invoice_credit_allocations_amount_positive", sql`${t.amount} > 0`),
  ],
);

export const reservationFeatureActionsRelations = relations(
  reservationFeatureActions,
  ({ one, many }) => ({
    festival: one(festivals, {
      fields: [reservationFeatureActions.festivalId],
      references: [festivals.id],
    }),
    reservation: one(standReservations, {
      fields: [reservationFeatureActions.reservationId],
      references: [standReservations.id],
    }),
    owner: one(users, {
      fields: [reservationFeatureActions.ownerUserId],
      references: [users.id],
      relationName: "reservationFeatureActionOwner",
    }),
    targetPartner: one(users, {
      fields: [reservationFeatureActions.targetPartnerUserId],
      references: [users.id],
      relationName: "reservationFeatureActionTargetPartner",
    }),
    ledgerEntries: many(creditLedgerEntries),
    holds: many(creditHolds),
    items: many(reservationFeatureActionItems),
    featureConfig: one(festivalReservationFeatures, {
      fields: [reservationFeatureActions.featureConfigId],
      references: [festivalReservationFeatures.id],
    }),
  }),
);
export const creditAccountsRelations = relations(creditAccounts, ({ one }) => ({
  user: one(users, {
    fields: [creditAccounts.userId],
    references: [users.id],
  }),
}));
export const creditTopUpsRelations = relations(
  creditTopUps,
  ({ one, many }) => ({
    user: one(users, {
      fields: [creditTopUps.userId],
      references: [users.id],
      relationName: "creditTopUpUser",
    }),
    reviewedBy: one(users, {
      fields: [creditTopUps.reviewedByUserId],
      references: [users.id],
      relationName: "creditTopUpReviewedBy",
    }),
    ledgerEntries: many(creditLedgerEntries),
  }),
);
export const creditLedgerEntriesRelations = relations(
  creditLedgerEntries,
  ({ one }) => ({
    user: one(users, {
      fields: [creditLedgerEntries.userId],
      references: [users.id],
      relationName: "creditLedgerEntryUser",
    }),
    topUp: one(creditTopUps, {
      fields: [creditLedgerEntries.topUpId],
      references: [creditTopUps.id],
    }),
    featureAction: one(reservationFeatureActions, {
      fields: [creditLedgerEntries.featureActionId],
      references: [reservationFeatureActions.id],
    }),
    reversedEntry: one(creditLedgerEntries, {
      fields: [creditLedgerEntries.reversesEntryId],
      references: [creditLedgerEntries.id],
      relationName: "creditLedgerReversal",
    }),
  }),
);
export const creditHoldsRelations = relations(creditHolds, ({ one }) => ({
  user: one(users, {
    fields: [creditHolds.userId],
    references: [users.id],
  }),
  festival: one(festivals, {
    fields: [creditHolds.festivalId],
    references: [festivals.id],
  }),
  featureAction: one(reservationFeatureActions, {
    fields: [creditHolds.featureActionId],
    references: [reservationFeatureActions.id],
  }),
}));
export const invoiceCreditAllocationsRelations = relations(
  invoiceCreditAllocations,
  ({ one }) => ({
    invoice: one(invoices, {
      fields: [invoiceCreditAllocations.invoiceId],
      references: [invoices.id],
    }),
    user: one(users, {
      fields: [invoiceCreditAllocations.userId],
      references: [users.id],
    }),
    ledgerEntry: one(creditLedgerEntries, {
      fields: [invoiceCreditAllocations.ledgerEntryId],
      references: [creditLedgerEntries.id],
    }),
  }),
);

export const reservationRequestRegistry = pgTable(
  "reservation_request_registry",
  {
    requestKey: text("request_key").primaryKey(),
    operation: text("operation").notNull(),
    actorUserId: integer("actor_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    scope: jsonb("scope").notNull(),
    status: reservationRequestStatusEnum("status")
      .default("in_progress")
      .notNull(),
    resultIds: jsonb("result_ids"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("reservation_request_registry_actor_operation_idx").on(
      table.actorUserId,
      table.operation,
    ),
    // Deliberately broader than `RESERVATION_REQUEST_OPERATIONS`: the check has
    // to keep accepting operations the application no longer issues, because
    // rows written by earlier versions are still here.
    // `createInvoiceCreditTopUp` is one such — invoice credit purchase was
    // removed, and narrowing the list would invalidate its history.
    check(
      "reservation_request_registry_operation_check",
      sql`${table.operation} IN (
        'createOrReplaceStandHold',
        'confirmStandHold',
        'submitPaymentProof',
        'applyInvoiceCredits',
        'createInvoiceCreditTopUp',
        'submitZeroValueInvoice',
        'createAdminReservation',
        'adminConfirmReservation',
        'extendReservationPaymentDeadline',
        'createExternalParticipantReservation',
        'correctSettlementProof',
        'activateFullTableAccess',
        'deactivateFullTableAccess',
        'downgradeFullTableReservation',
        'createFeatureCreditTopUp',
        'createDebtCreditTopUp',
        'releaseReservation',
        'addLatePartner',
        'changeReservationStand',
        'settleInvoiceShortfall',
        'upgradeFullTableReservation',
        'transferReservationParticipation'
      )`,
    ),
  ],
);

export const reservationNotificationJobs = pgTable(
  "reservation_notification_jobs",
  {
    id: serial("id").primaryKey(),
    deduplicationKey: text("deduplication_key").notNull(),
    userId: integer("user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    reservationId: integer("reservation_id").references(
      () => standReservations.id,
      { onDelete: "set null" },
    ),
    notificationKind: text("notification_kind").notNull(),
    recipientEmail: text("recipient_email").notNull(),
    payload: jsonb("payload").notNull(),
    status: reservationNotificationJobStatusEnum("status")
      .default("pending")
      .notNull(),
    lastError: text("last_error"),
    attempts: integer("attempts").default(0).notNull(),
    nextAttemptAt: timestamp("next_attempt_at").defaultNow().notNull(),
    leaseOwner: text("lease_owner"),
    leaseExpiresAt: timestamp("lease_expires_at"),
    completedAt: timestamp("completed_at"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("reservation_notification_jobs_deduplication_key_unique").on(
      table.deduplicationKey,
    ),
    index("reservation_notification_jobs_status_next_attempt_idx").on(
      table.status,
      table.nextAttemptAt,
    ),
  ],
);
export const reservationNotificationJobsRelations = relations(
  reservationNotificationJobs,
  ({ one }) => ({
    user: one(users, {
      fields: [reservationNotificationJobs.userId],
      references: [users.id],
    }),
    reservation: one(standReservations, {
      fields: [reservationNotificationJobs.reservationId],
      references: [standReservations.id],
    }),
  }),
);

export const storageCleanupJobStatusEnum = pgEnum(
  "storage_cleanup_job_status",
  ["pending", "processing", "completed", "failed"],
);
/**
 * Generic UploadThing cleanup outbox. Provenance is polymorphic
 * (`entityType` + `entityId`) so any file-owning domain can enqueue deletes
 * without per-entity foreign keys.
 *
 * Consumers claim jobs into `processing` with a lease before calling UploadThing;
 * only the claimant may complete/retry. Retries use `nextAttemptAt` backoff;
 * exhausted retries move to terminal `failed`.
 */
export const storageCleanupJobs = pgTable(
  "storage_cleanup_jobs",
  {
    id: serial("id").primaryKey(),
    entityType: text("entity_type").notNull(),
    entityId: integer("entity_id"),
    fileUrl: text("file_url").notNull(),
    status: storageCleanupJobStatusEnum("status").default("pending").notNull(),
    lastError: text("last_error"),
    attempts: integer("attempts").default(0).notNull(),
    nextAttemptAt: timestamp("next_attempt_at").defaultNow().notNull(),
    leaseOwner: text("lease_owner"),
    leaseExpiresAt: timestamp("lease_expires_at"),
    completedAt: timestamp("completed_at"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("storage_cleanup_jobs_status_next_attempt_idx").on(
      t.status,
      t.nextAttemptAt,
    ),
    index("storage_cleanup_jobs_entity_idx").on(t.entityType, t.entityId),
  ],
);

export const qrCodes = pgTable("qr_codes", {
  id: serial("id").primaryKey(),
  qrCodeUrl: text("qr_code_url").notNull(),
  amount: real("amount").notNull(),
  expirationDate: timestamp("expiration_date").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const qrCodesRelations = relations(qrCodes, ({ many }) => ({
  stands: many(stands),
}));

export const festivalActivityTypeEnum = pgEnum("festival_activity_type", [
  "stamp_passport",
  "sticker_print",
  "best_stand",
  "festival_sticker",
  "coupon_book",
  "sticker_hunt",
  "stamp_card",
]);

export const proofTypeEnum = pgEnum("proof_type", ["image", "text", "both"]);

export const proofStatusEnum = pgEnum("proof_status", [
  "pending_review",
  "approved",
  "rejected_resubmit",
  "rejected_removed",
]);

export const accessLevelEnum = pgEnum("access_level", [
  "public",
  "festival_participants_only",
]);

export const festivalActivities = pgTable(
  "festival_activities",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    description: text("description"),
    registrationStartDate: timestamp("registration_start_date").notNull(),
    registrationEndDate: timestamp("registration_end_date").notNull(),
    promotionalArtUrl: text("promotional_art_url"),
    festivalId: integer("festival_id")
      .references(() => festivals.id, { onDelete: "cascade" })
      .notNull(),
    visitorsDescription: text("visitors_description"),
    type: festivalActivityTypeEnum("type").default("stamp_passport").notNull(),
    activityPrizeUrl: text("activity_prize_url"),
    allowsVoting: boolean("allows_voting").default(false).notNull(),
    votingStartDate: timestamp("voting_start_date"),
    votingEndDate: timestamp("voting_end_date"),
    proofType: proofTypeEnum("proof_type"),
    proofUploadLimitDate: timestamp("proof_upload_limit_date"),
    accessLevel: accessLevelEnum("access_level").default("public").notNull(),
    waitlistWindowMinutes: integer("waitlist_window_minutes"),
    /**
     * False while the activity is a draft: only staff see it, and nobody can
     * enroll in it or join its waitlist. Staff publish it when it is ready.
     */
    isVisible: boolean("is_visible").default(true).notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    check(
      "proof_upload_limit_required",
      sql`(${t.proofType} IS NULL) OR (${t.proofUploadLimitDate} IS NOT NULL)`,
    ),
    check(
      "festival_activities_waitlist_window_minutes_positive",
      sql`${t.waitlistWindowMinutes} IS NULL OR ${t.waitlistWindowMinutes} > 0`,
    ),
  ],
);
export const festivalActivitiesRelations = relations(
  festivalActivities,
  ({ one, many }) => ({
    festival: one(festivals, {
      fields: [festivalActivities.festivalId],
      references: [festivals.id],
    }),
    details: many(festivalActivityDetails),
    waitlistEntries: many(festivalActivityWaitlist),
  }),
);

export const festivalActivityDetails = pgTable("festival_activity_details", {
  id: serial("id").primaryKey(),
  description: text("description"),
  imageUrl: text("image_url"),
  couponBookHeaderImageUrl: text("coupon_book_header_image_url"),
  participationLimit: integer("participation_limit"),
  activityId: integer("activity_id")
    .notNull()
    .references(() => festivalActivities.id, { onDelete: "cascade" }),
  category: userCategoryEnum("category"),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const festivalActivityDetailsRelations = relations(
  festivalActivityDetails,
  ({ one, many }) => ({
    festivalActivity: one(festivalActivities, {
      fields: [festivalActivityDetails.activityId],
      references: [festivalActivities.id],
    }),
    participants: many(festivalActivityParticipants),
    votes: many(festivalActivityVotes),
  }),
);

export const festivalActivityParticipants = pgTable(
  "festival_activity_participants",
  {
    id: serial("id").primaryKey(),
    detailsId: integer("details_id")
      .notNull()
      .references(() => festivalActivityDetails.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    removedAt: timestamp("removed_at"),
    removalReason: text("removal_reason"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [unique().on(table.detailsId, table.userId)],
);
export const festivalActivityParticipantsRelations = relations(
  festivalActivityParticipants,
  ({ one, many }) => ({
    activityDetail: one(festivalActivityDetails, {
      fields: [festivalActivityParticipants.detailsId],
      references: [festivalActivityDetails.id],
    }),
    user: one(users, {
      fields: [festivalActivityParticipants.userId],
      references: [users.id],
    }),
    proofs: many(festivalActivityParticipantProofs),
    // Note: Votes are now polymorphic. Query votes with:
    // votableType = 'participant' AND votableId = festivalActivityParticipants.id
  }),
);

export const festivalActivityParticipantProofs = pgTable(
  "festival_activity_participant_proofs",
  {
    id: serial("id").primaryKey(),
    imageUrl: text("image_url"),
    participationId: integer("participation_id")
      .notNull()
      .references(() => festivalActivityParticipants.id, {
        onDelete: "cascade",
      }),
    promoHighlight: text("promo_highlight"),
    promoDescription: text("promo_description"),
    promoConditions: text("promo_conditions"),
    proofStatus: proofStatusEnum("proof_status")
      .default("pending_review")
      .notNull(),
    adminFeedback: text("admin_feedback"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
);
export const festivalActivityParticipantProofsRelations = relations(
  festivalActivityParticipantProofs,
  ({ one }) => ({
    participation: one(festivalActivityParticipants, {
      fields: [festivalActivityParticipantProofs.participationId],
      references: [festivalActivityParticipants.id],
    }),
  }),
);

export const festivalActivityCouponBookConfigs = pgTable(
  "festival_activity_coupon_book_configs",
  {
    id: serial("id").primaryKey(),
    activityId: integer("activity_id")
      .notNull()
      .references(() => festivalActivities.id, { onDelete: "cascade" })
      .unique(),
    // Validated at write time via CouponBookDraftSchema (coupon-book-draft-schema.ts).
    payload: jsonb("payload").notNull(),
    revision: integer("revision").default(1).notNull(),
    createdByUserId: integer("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    updatedByUserId: integer("updated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    check(
      "festival_activity_coupon_book_configs_revision_positive",
      sql`${t.revision} >= 1`,
    ),
  ],
);

export const festivalActivityCouponBookConfigsRelations = relations(
  festivalActivityCouponBookConfigs,
  ({ one }) => ({
    activity: one(festivalActivities, {
      fields: [festivalActivityCouponBookConfigs.activityId],
      references: [festivalActivities.id],
    }),
    createdBy: one(users, {
      fields: [festivalActivityCouponBookConfigs.createdByUserId],
      references: [users.id],
    }),
    updatedBy: one(users, {
      fields: [festivalActivityCouponBookConfigs.updatedByUserId],
      references: [users.id],
    }),
  }),
);

export const couponBookPrintSessions = pgTable(
  "coupon_book_print_sessions",
  {
    id: text("id").primaryKey(),
    payload: jsonb("payload").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("coupon_book_print_sessions_expires_at_idx").on(t.expiresAt)],
);

export const votableTypeEnum = pgEnum("votable_type", ["participant", "stand"]);

export const festivalActivityVotes = pgTable(
  "festival_activity_votes",
  {
    id: serial("id").primaryKey(),
    voterId: integer("voter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    activityVariantId: integer("activity_variant_id")
      .notNull()
      .references(() => festivalActivityDetails.id, { onDelete: "cascade" }),
    votableType: votableTypeEnum("votable_type")
      .notNull()
      .default("participant"),
    standId: integer("stand_id").references(() => stands.id, {
      onDelete: "cascade",
    }),
    participantId: integer("participant_id").references(
      () => festivalActivityParticipants.id,
      { onDelete: "cascade" },
    ),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (festivalActivityVotes) => [
    // Constraint ensures exactly one of the FKs is present in PostgreSQL
    sql`CHECK (
			num_nonnulls(stand_id, participant_id) = 1
			)`,
    unique("unique_voter_activity").on(
      festivalActivityVotes.voterId,
      festivalActivityVotes.activityVariantId,
    ),
  ],
);
export const festivalActivityVotesRelations = relations(
  festivalActivityVotes,
  ({ one }) => ({
    voter: one(users, {
      fields: [festivalActivityVotes.voterId],
      references: [users.id],
    }),
    activityVariant: one(festivalActivityDetails, {
      fields: [festivalActivityVotes.activityVariantId],
      references: [festivalActivityDetails.id],
    }),
    stand: one(stands, {
      fields: [festivalActivityVotes.standId],
      references: [stands.id],
    }),
    participant: one(festivalActivityParticipants, {
      fields: [festivalActivityVotes.participantId],
      references: [festivalActivityParticipants.id],
    }),
  }),
);

export const festivalActivityWaitlist = pgTable(
  "festival_activity_waitlist",
  {
    id: serial("id").primaryKey(),
    activityId: integer("activity_id")
      .notNull()
      .references(() => festivalActivities.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    notifiedAt: timestamp("notified_at"),
    expiresAt: timestamp("expires_at"),
    notifiedForDetailId: integer("notified_for_detail_id").references(
      () => festivalActivityDetails.id,
    ),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    unique().on(table.activityId, table.userId),
    unique().on(table.activityId, table.position),
    check(
      "festival_activity_waitlist_position_check",
      sql`${table.position} > 0`,
    ),
  ],
);
export const festivalActivityWaitlistRelations = relations(
  festivalActivityWaitlist,
  ({ one }) => ({
    activity: one(festivalActivities, {
      fields: [festivalActivityWaitlist.activityId],
      references: [festivalActivities.id],
    }),
    user: one(users, {
      fields: [festivalActivityWaitlist.userId],
      references: [users.id],
    }),
    notifiedForDetail: one(festivalActivityDetails, {
      fields: [festivalActivityWaitlist.notifiedForDetailId],
      references: [festivalActivityDetails.id],
    }),
  }),
);

export const collaborators = pgTable("collaborators", {
  id: serial("id").primaryKey(),
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  identificationNumber: text("identification_number").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const collaboratorsRelations = relations(collaborators, ({ many }) => ({
  reservationCollaborators: many(reservationCollaborators),
}));

export const reservationCollaborators = pgTable("reservation_collaborators", {
  id: serial("id").primaryKey(),
  reservationId: integer("reservation_id")
    .notNull()
    .references(() => standReservations.id, { onDelete: "cascade" }),
  collaboratorId: integer("collaborator_id")
    .notNull()
    .references(() => collaborators.id, { onDelete: "cascade" }),
  arrivedAt: timestamp("arrived_at"),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const reservationCollaboratorsRelations = relations(
  reservationCollaborators,
  ({ one, many }) => ({
    reservation: one(standReservations, {
      fields: [reservationCollaborators.reservationId],
      references: [standReservations.id],
    }),
    collaborator: one(collaborators, {
      fields: [reservationCollaborators.collaboratorId],
      references: [collaborators.id],
    }),
    collaboratorsAttendanceLogs: many(collaboratorsAttendanceLogs),
  }),
);

export const collaboratorsAttendanceLogs = pgTable(
  "collaborators_attendance_logs",
  {
    id: serial("id").primaryKey(),
    reservationCollaboratorId: integer("reservation_collaborator_id")
      .notNull()
      .references(() => reservationCollaborators.id, {
        onDelete: "cascade",
      }),
    festivalDateId: integer("festival_date_id")
      .notNull()
      .references(() => festivalDates.id, { onDelete: "cascade" }),
    arrivedAt: timestamp("arrived_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
);
export const collaboratorsAttendanceLogsRelations = relations(
  collaboratorsAttendanceLogs,
  ({ one }) => ({
    reservationCollaborator: one(reservationCollaborators, {
      fields: [collaboratorsAttendanceLogs.reservationCollaboratorId],
      references: [reservationCollaborators.id],
    }),
    festivalDate: one(festivalDates, {
      fields: [collaboratorsAttendanceLogs.festivalDateId],
      references: [festivalDates.id],
    }),
  }),
);

export const badges = pgTable("badges", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  imageUrl: text("image_url"),
  festivalId: integer("festival_id").references(() => festivals.id, {
    onDelete: "cascade",
  }),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const badgesRelations = relations(badges, ({ one, many }) => ({
  festival: one(festivals, {
    fields: [badges.festivalId],
    references: [festivals.id],
  }),
  userBadges: many(userBadges),
}));

export const userBadges = pgTable("user_badges", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, {
      onDelete: "cascade",
    }),
  badgeId: integer("badge_id")
    .notNull()
    .references(() => badges.id, {
      onDelete: "cascade",
    }),
  awardedAt: timestamp("awarded_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const userBadgesRelations = relations(userBadges, ({ one }) => ({
  user: one(users, {
    fields: [userBadges.userId],
    references: [users.id],
  }),
  badge: one(badges, {
    fields: [userBadges.badgeId],
    references: [badges.id],
  }),
}));

export const discountUnitEnum = pgEnum("discount_unit", [
  "percentage",
  "amount",
]);

export const productStatusEnum = pgEnum("product_status", [
  "available",
  "presale",
  "sale",
]);

export const productOptionSelectorDisplayEnum = pgEnum(
  "product_option_selector_display",
  ["dropdown", "image", "button"],
);

export const productTransactionTypeEnum = pgEnum("product_transaction_type", [
  "purchase",
  "rental",
]);
export const productStoreCategoryEnum = pgEnum("product_store_category", [
  "merch",
  "supplies",
]);
export const productRentalStockModeEnum = pgEnum("product_rental_stock_mode", [
  "shared",
  "separate",
]);
export const productContentSectionFormatEnum = pgEnum(
  "product_content_section_format",
  ["free_text", "bullet_list"],
);
export const productContentSectionDisplayContextEnum = pgEnum(
  "product_content_section_display_context",
  ["all", "purchase", "rental"],
);
export const rentalReturnConditionEnum = pgEnum("rental_return_condition", [
  "good",
  "damaged",
  "missing_parts",
  "lost",
  "other",
]);

/**
 * What a product is (totebag, sticker, llavero). One per product: groupings
 * that cut across products belong in `merch_collections`. Each category lives
 * in one store section, and its slug is unique within that section.
 *
 * Not to be confused with `store_category` (the section itself) or with the
 * participant categories of `/dashboard/categories`.
 */
export const productCategories = pgTable(
  "product_categories",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    /** Public URL segment under the section's storefront. */
    slug: text("slug").notNull(),
    storeCategory: productStoreCategoryEnum("store_category")
      .default("merch")
      .notNull(),
    /** Tile image for the storefront's category grid. */
    imageUrl: text("image_url"),
    isVisible: boolean("is_visible").default(true).notNull(),
    /** Position in the storefront's category bar, ascending. */
    sortOrder: integer("sort_order").default(0).notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("product_categories_section_slug_unique").on(
      t.storeCategory,
      t.slug,
    ),
  ],
);

export const products = pgTable(
  "products",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    /** Public store URL segment; unique, hyphenated from name with -2,-3 suffixes on collision */
    slug: text("slug").notNull().unique(),
    /**
     * Plain text. For a product edited with the rich editor it is derived
     * from `descriptionJson` on save, so cards, search and imports keep
     * reading one column.
     */
    description: text("description"),
    /** BlockNote document (compact variant); null until edited with it. */
    descriptionJson: jsonb("description_json"),
    /** Sanitized HTML of `descriptionJson`, what the storefront renders. */
    descriptionHtml: text("description_html"),
    price: real("price").notNull(),
    unitCost: numeric("unit_cost", { precision: 10, scale: 2, mode: "number" }),
    stock: integer("stock").default(0),
    lowStockThreshold: integer("low_stock_threshold").default(5),
    imageUrl: text("image_url"),
    isNew: boolean("is_new").default(true).notNull(),
    isFeatured: boolean("is_featured").default(false).notNull(),
    isVisible: boolean("is_visible").default(true).notNull(),
    storeCategory: productStoreCategoryEnum("store_category")
      .default("merch")
      .notNull(),
    /**
     * Must belong to this product's `store_category`; enforced by the
     * product actions, which also clear it when the section changes.
     */
    productCategoryId: integer("product_category_id").references(
      () => productCategories.id,
      { onDelete: "set null" },
    ),
    /** Manual position within its category on the storefront, ascending. */
    sortOrder: integer("sort_order").default(0).notNull(),
    availableDate: timestamp("available_date"),
    discount: real("discount").default(0),
    discountUnit: discountUnitEnum("discount_unit")
      .default("percentage")
      .notNull(),
    /**
     * The window in which `discount` applies. Null on either side leaves that
     * side open, so a discount with no dates applies until it is removed.
     */
    discountStartsAt: timestamp("discount_starts_at"),
    discountEndsAt: timestamp("discount_ends_at"),
    status: productStatusEnum("status").default("available").notNull(),
    isPurchasable: boolean("is_purchasable").default(true).notNull(),
    isRentable: boolean("is_rentable").default(false).notNull(),
    rentalPrice: real("rental_price"),
    rentalStockMode: productRentalStockModeEnum("rental_stock_mode")
      .default("shared")
      .notNull(),
    rentalStock: integer("rental_stock"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    check(
      "products_unit_cost_nonnegative",
      sql`${t.unitCost} IS NULL OR ${t.unitCost} >= 0`,
    ),
    check(
      "products_low_stock_threshold_nonnegative",
      sql`${t.lowStockThreshold} IS NULL OR ${t.lowStockThreshold} >= 0`,
    ),
    check(
      "products_discount_window_ordered",
      sql`${t.discountStartsAt} IS NULL OR ${t.discountEndsAt} IS NULL OR ${t.discountEndsAt} > ${t.discountStartsAt}`,
    ),
    index("products_product_category_idx").on(t.productCategoryId),
  ],
);
export const productCategoriesRelations = relations(
  productCategories,
  ({ many }) => ({
    products: many(products),
  }),
);
export const productsRelations = relations(products, ({ one, many }) => ({
  productCategory: one(productCategories, {
    fields: [products.productCategoryId],
    references: [productCategories.id],
  }),
  options: many(productOptions),
  variants: many(productVariants),
  orderItems: many(orderItems),
  images: many(productImages),
  cartItems: many(cartItems),
  contentSections: many(productContentSections),
}));

export const merchCollections = pgTable("merch_collections", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  description: text("description"),
  imageUrl: text("image_url"),
  campaignImageUrl: text("campaign_image_url"),
  campaignTextTone: text("campaign_text_tone", {
    enum: ["dark", "light"],
  })
    .notNull()
    .default("dark"),
  showInHero: boolean("show_in_hero").notNull().default(false),
  festivalId: integer("festival_id").references(() => festivals.id, {
    onDelete: "set null",
  }),
  isVisible: boolean("is_visible").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(1),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

/**
 * A sale season on the Tiendita storefront (Cyber Week): a name, a window, an
 * announcement and banners. Presentation only: prices and discounts stay on
 * the products, which join a campaign by hand.
 */
export const storeCampaigns = pgTable(
  "store_campaigns",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    /** Public URL segment under /merch/campaign. */
    slug: text("slug").notNull().unique(),
    startsAt: timestamp("starts_at").notNull(),
    /** Exclusive, like a discount window's end. */
    endsAt: timestamp("ends_at").notNull(),
    /** Off keeps it a draft, whatever its dates. */
    isEnabled: boolean("is_enabled").default(false).notNull(),
    /** One line above the store header while the campaign runs. */
    announcementText: text("announcement_text"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    check("store_campaigns_window_ordered", sql`${t.endsAt} > ${t.startsAt}`),
  ],
);

export const storeCampaignProducts = pgTable(
  "store_campaign_products",
  {
    campaignId: integer("campaign_id")
      .notNull()
      .references(() => storeCampaigns.id, { onDelete: "cascade" }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.campaignId, t.productId] }),
    index("store_campaign_products_product_idx").on(t.productId),
  ],
);

export const storeCampaignBanners = pgTable(
  "store_campaign_banners",
  {
    id: serial("id").primaryKey(),
    campaignId: integer("campaign_id")
      .notNull()
      .references(() => storeCampaigns.id, { onDelete: "cascade" }),
    /** The category it promotes; null is the campaign's own banner. */
    productCategoryId: integer("product_category_id").references(
      () => productCategories.id,
      { onDelete: "cascade" },
    ),
    title: text("title").notNull(),
    subtitle: text("subtitle"),
    imageUrl: text("image_url"),
    /** Artwork drawn for a phone's 3:2 slot; without it the image is cropped. */
    mobileImageUrl: text("mobile_image_url"),
    textTone: text("text_tone", { enum: ["dark", "light"] })
      .notNull()
      .default("dark"),
    /** "#rrggbb", set together or not at all. They replace the text tone. */
    backgroundColor: text("background_color"),
    textColor: text("text_color"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    // One banner of its own and one per category.
    uniqueIndex("store_campaign_banners_main_unique")
      .on(t.campaignId)
      .where(sql`${t.productCategoryId} IS NULL`),
    uniqueIndex("store_campaign_banners_category_unique")
      .on(t.campaignId, t.productCategoryId)
      .where(sql`${t.productCategoryId} IS NOT NULL`),
    // Both unique indexes are partial, so neither serves "this campaign's
    // banners" or the cascade from a deleted campaign.
    index("store_campaign_banners_campaign_idx").on(t.campaignId),
    index("store_campaign_banners_category_idx").on(t.productCategoryId),
  ],
);

// Products can appear in multiple independently managed collections.
export const merchCollectionProducts = pgTable(
  "merch_collection_products",
  {
    collectionId: integer("collection_id")
      .notNull()
      .references(() => merchCollections.id, { onDelete: "cascade" }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    /** Manual position within the collection page, ascending. */
    sortOrder: integer("sort_order").default(0).notNull(),
  },
  (t) => [
    uniqueIndex("merch_collection_products_unique").on(
      t.collectionId,
      t.productId,
    ),
    index("merch_collection_products_product_idx").on(t.productId),
  ],
);

export const productOptions = pgTable(
  "product_options",
  {
    id: serial("id").primaryKey(),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    selectorDisplay: productOptionSelectorDisplayEnum("selector_display")
      .default("dropdown")
      .notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("product_options_product_id_idx").on(t.productId),
    uniqueIndex("product_options_id_product_id_unique").on(t.id, t.productId),
    unique("product_options_product_name_unique").on(t.productId, t.name),
  ],
);

export const productOptionsRelations = relations(
  productOptions,
  ({ one, many }) => ({
    product: one(products, {
      fields: [productOptions.productId],
      references: [products.id],
    }),
    values: many(productOptionValues),
    variantSelections: many(productVariantOptionValues),
  }),
);

export const productOptionValues = pgTable(
  "product_option_values",
  {
    id: serial("id").primaryKey(),
    optionId: integer("option_id")
      .notNull()
      .references(() => productOptions.id, { onDelete: "cascade" }),
    value: text("value").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("product_option_values_option_id_idx").on(t.optionId),
    uniqueIndex("product_option_values_option_id_id_unique").on(
      t.optionId,
      t.id,
    ),
    unique("product_option_values_option_value_unique").on(t.optionId, t.value),
  ],
);

export const productOptionValuesRelations = relations(
  productOptionValues,
  ({ one, many }) => ({
    option: one(productOptions, {
      fields: [productOptionValues.optionId],
      references: [productOptions.id],
    }),
    variantSelections: many(productVariantOptionValues),
  }),
);

export const productVariants = pgTable(
  "product_variants",
  {
    id: serial("id").primaryKey(),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    price: real("price"),
    unitCost: numeric("unit_cost", { precision: 10, scale: 2, mode: "number" }),
    stock: integer("stock").notNull().default(0),
    lowStockThreshold: integer("low_stock_threshold").default(5),
    rentalStock: integer("rental_stock"),
    imageUrl: text("image_url"),
    isVisible: boolean("is_visible").default(true).notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("product_variants_product_id_idx").on(t.productId),
    index("product_variants_visible_idx").on(t.isVisible),
    uniqueIndex("product_variants_id_product_id_unique").on(t.id, t.productId),
    check(
      "product_variants_unit_cost_nonnegative",
      sql`${t.unitCost} IS NULL OR ${t.unitCost} >= 0`,
    ),
    check(
      "product_variants_low_stock_threshold_nonnegative",
      sql`${t.lowStockThreshold} IS NULL OR ${t.lowStockThreshold} >= 0`,
    ),
  ],
);

export const productVariantsRelations = relations(
  productVariants,
  ({ one, many }) => ({
    product: one(products, {
      fields: [productVariants.productId],
      references: [products.id],
    }),
    selections: many(productVariantOptionValues),
    orderItems: many(orderItems),
    cartItems: many(cartItems),
  }),
);

export const productVariantOptionValues = pgTable(
  "product_variant_option_values",
  {
    id: serial("id").primaryKey(),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    variantId: integer("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "cascade" }),
    optionId: integer("option_id")
      .notNull()
      .references(() => productOptions.id, { onDelete: "cascade" }),
    optionValueId: integer("option_value_id")
      .notNull()
      .references(() => productOptionValues.id, { onDelete: "cascade" }),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("product_variant_option_values_product_id_idx").on(t.productId),
    index("product_variant_option_values_variant_id_idx").on(t.variantId),
    index("product_variant_option_values_option_id_idx").on(t.optionId),
    index("product_variant_option_values_option_value_id_idx").on(
      t.optionValueId,
    ),
    unique("product_variant_option_unique").on(t.variantId, t.optionId),
    unique("product_variant_option_value_unique").on(
      t.variantId,
      t.optionValueId,
    ),
    foreignKey({
      name: "product_variant_option_values_option_value_pair_fk",
      columns: [t.optionId, t.optionValueId],
      foreignColumns: [productOptionValues.optionId, productOptionValues.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "product_variant_option_values_variant_product_fk",
      columns: [t.variantId, t.productId],
      foreignColumns: [productVariants.id, productVariants.productId],
    }).onDelete("cascade"),
    foreignKey({
      name: "product_variant_option_values_option_product_fk",
      columns: [t.optionId, t.productId],
      foreignColumns: [productOptions.id, productOptions.productId],
    }).onDelete("cascade"),
  ],
);

export const productVariantOptionValuesRelations = relations(
  productVariantOptionValues,
  ({ one }) => ({
    variant: one(productVariants, {
      fields: [productVariantOptionValues.variantId],
      references: [productVariants.id],
    }),
    product: one(products, {
      fields: [productVariantOptionValues.productId],
      references: [products.id],
    }),
    option: one(productOptions, {
      fields: [productVariantOptionValues.optionId],
      references: [productOptions.id],
    }),
    optionValue: one(productOptionValues, {
      fields: [productVariantOptionValues.optionValueId],
      references: [productOptionValues.id],
    }),
  }),
);

export const orderStatusEnum = pgEnum("order_status", [
  /** Initial state when an order is first created but not yet processed/accepted */
  "pending",
  /** User has uploaded payment voucher; waiting for admin confirmation */
  "payment_verification",
  /** Order is currently being processed (legacy value, kept for backwards compat) */
  "processing",
  /** Order has been successfully paid for */
  "paid",
  /** Paid order is being put together for the customer */
  "preparing",
  /** Paid order is put together and waiting to be handed over */
  "ready",
  /** Customer has received the order */
  "delivered",
  /** Order was cancelled either by the user or system */
  "cancelled",
]);
export const orderEventTypeEnum = pgEnum("order_event_type", [
  "created",
  "items_changed",
  "adjusted",
  "status_changed",
  "voucher_submitted",
  "voucher_reviewed",
  "note_added",
  "rental_returned",
  "cancelled",
  "category_corrected",
]);
export const orderAdjustmentActorRoleEnum = pgEnum(
  "order_adjustment_actor_role",
  ["admin", "customer", "system"],
);
export const orderReturnStatusEnum = pgEnum("order_return_status", [
  "received",
  "refunded",
  "rejected",
]);
export const orders = pgTable(
  "orders",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id").references(() => users.id, {
      onDelete: "cascade",
    }),
    // Guest order fields (populated when userId is null)
    guestName: text("guest_name"),
    guestEmail: text("guest_email"),
    guestPhone: text("guest_phone"),
    guestOrderToken: text("guest_order_token").unique(),
    /**
     * A guest's "Quiero recibir novedades" at checkout. Null on orders placed
     * before the question existed (assumed to have agreed) and on account
     * orders.
     */
    guestNewsOptIn: boolean("guest_news_opt_in"),
    orderDate: timestamp("order_date").defaultNow(),
    status: orderStatusEnum("status").default("pending").notNull(),
    totalAmount: numeric("total_amount", {
      precision: 10,
      scale: 2,
      mode: "number",
    }).notNull(),
    revision: integer("revision").notNull().default(1),
    paymentVoucherUrl: text("payment_voucher_url"),
    voucherSubmittedAt: timestamp("voucher_submitted_at"),
    paymentDueDate: timestamp("payment_due_date")
      .notNull()
      .default(sql`now() + interval '2 days'`),
    paymentReminder1SentAt: timestamp("payment_reminder1_sent_at"),
    paymentReminder2SentAt: timestamp("payment_reminder2_sent_at"),
    paymentReminder3SentAt: timestamp("payment_reminder3_sent_at"),
    paymentReminder1ClaimedAt: timestamp("payment_reminder1_claimed_at"),
    paymentReminder2ClaimedAt: timestamp("payment_reminder2_claimed_at"),
    paymentReminder3ClaimedAt: timestamp("payment_reminder3_claimed_at"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    check(
      "orders_identity_check",
      sql`(
				(${t.userId} IS NOT NULL AND ${t.guestName} IS NULL AND ${t.guestEmail} IS NULL AND ${t.guestPhone} IS NULL AND ${t.guestOrderToken} IS NULL)
				OR
				(${t.userId} IS NULL AND length(trim(${t.guestName})) > 0 AND length(trim(${t.guestEmail})) > 0 AND length(trim(${t.guestPhone})) > 0 AND length(trim(${t.guestOrderToken})) > 0)
			)`,
    ),
  ],
);
export const ordersRelations = relations(orders, ({ many, one }) => ({
  orderItems: many(orderItems),
  bundles: many(orderBundles),
  events: many(orderEvents),
  adjustments: many(orderAdjustments),
  returns: many(orderReturns),
  customer: one(users, {
    fields: [orders.userId],
    references: [users.id],
  }),
}));

export const orderEvents = pgTable("order_events", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id")
    .notNull()
    .references(() => orders.id, { onDelete: "cascade" }),
  type: orderEventTypeEnum("type").notNull(),
  revision: integer("revision").notNull(),
  actorId: integer("actor_id").references(() => users.id, {
    onDelete: "set null",
  }),
  adjustmentId: integer("adjustment_id").references(() => orderAdjustments.id, {
    onDelete: "restrict",
  }),
  payload: jsonb("payload"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const orderEventsRelations = relations(orderEvents, ({ one }) => ({
  order: one(orders, {
    fields: [orderEvents.orderId],
    references: [orders.id],
  }),
  actor: one(users, { fields: [orderEvents.actorId], references: [users.id] }),
  adjustment: one(orderAdjustments, {
    fields: [orderEvents.adjustmentId],
    references: [orderAdjustments.id],
  }),
}));

export const orderAdjustments = pgTable(
  "order_adjustments",
  {
    id: serial("id").primaryKey(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "restrict" }),
    actorUserId: integer("actor_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    actorRole: orderAdjustmentActorRoleEnum("actor_role").notNull(),
    reason: text("reason").notNull(),
    customerNote: text("customer_note"),
    previousTotal: numeric("previous_total", {
      precision: 10,
      scale: 2,
      mode: "number",
    }).notNull(),
    totalDelta: numeric("total_delta", {
      precision: 10,
      scale: 2,
      mode: "number",
    }).notNull(),
    newTotal: numeric("new_total", {
      precision: 10,
      scale: 2,
      mode: "number",
    }).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("order_adjustments_order_created_at_idx").on(t.orderId, t.createdAt),
    index("order_adjustments_actor_created_at_idx").on(
      t.actorUserId,
      t.createdAt,
    ),
  ],
);

export const orderAdjustmentsRelations = relations(
  orderAdjustments,
  ({ many, one }) => ({
    order: one(orders, {
      fields: [orderAdjustments.orderId],
      references: [orders.id],
    }),
    actor: one(users, {
      fields: [orderAdjustments.actorUserId],
      references: [users.id],
    }),
    items: many(orderAdjustmentItems),
    events: many(orderEvents),
    returns: many(orderReturns),
  }),
);

export const orderAdjustmentItems = pgTable(
  "order_adjustment_items",
  {
    id: serial("id").primaryKey(),
    adjustmentId: integer("adjustment_id")
      .notNull()
      .references(() => orderAdjustments.id, { onDelete: "cascade" }),
    baseOrderItemId: integer("base_order_item_id").references(
      () => orderItems.id,
      { onDelete: "restrict" },
    ),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    productVariantId: integer("product_variant_id"),
    productNameSnapshot: text("product_name_snapshot").notNull(),
    variantLabelSnapshot: text("variant_label_snapshot"),
    transactionType: productTransactionTypeEnum("transaction_type")
      .default("purchase")
      .notNull(),
    /** Category of the delta at write time; never the product's current one. */
    storeCategorySnapshot: productStoreCategoryEnum("store_category_snapshot")
      .default("merch")
      .notNull(),
    quantityDelta: integer("quantity_delta").notNull(),
    unitPriceSnapshot: numeric("unit_price_snapshot", {
      precision: 10,
      scale: 2,
      mode: "number",
    }).notNull(),
    unitCostSnapshot: numeric("unit_cost_snapshot", {
      precision: 10,
      scale: 2,
      mode: "number",
    }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("order_adjustment_items_adjustment_id_idx").on(t.adjustmentId),
    index("order_adjustment_items_base_order_item_id_idx").on(
      t.baseOrderItemId,
    ),
    index("order_adjustment_items_product_variant_idx").on(
      t.productId,
      t.productVariantId,
    ),
    index("order_adjustment_items_store_category_adjustment_id_idx").on(
      t.storeCategorySnapshot,
      t.adjustmentId,
    ),
    check(
      "order_adjustment_items_quantity_delta_nonzero",
      sql`${t.quantityDelta} <> 0`,
    ),
    check(
      "order_adjustment_items_price_nonnegative",
      sql`${t.unitPriceSnapshot} >= 0`,
    ),
    check(
      "order_adjustment_items_cost_nonnegative",
      sql`${t.unitCostSnapshot} IS NULL OR ${t.unitCostSnapshot} >= 0`,
    ),
    foreignKey({
      name: "order_adjustment_items_product_variant_product_fk",
      columns: [t.productVariantId, t.productId],
      foreignColumns: [productVariants.id, productVariants.productId],
    }).onDelete("restrict"),
  ],
);

export const orderAdjustmentItemsRelations = relations(
  orderAdjustmentItems,
  ({ one }) => ({
    adjustment: one(orderAdjustments, {
      fields: [orderAdjustmentItems.adjustmentId],
      references: [orderAdjustments.id],
    }),
    baseOrderItem: one(orderItems, {
      fields: [orderAdjustmentItems.baseOrderItemId],
      references: [orderItems.id],
    }),
    product: one(products, {
      fields: [orderAdjustmentItems.productId],
      references: [products.id],
    }),
    variant: one(productVariants, {
      fields: [orderAdjustmentItems.productVariantId],
      references: [productVariants.id],
    }),
  }),
);

export const orderReturns = pgTable(
  "order_returns",
  {
    id: serial("id").primaryKey(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "restrict" }),
    adjustmentId: integer("adjustment_id")
      .notNull()
      .references(() => orderAdjustments.id, { onDelete: "restrict" }),
    actorUserId: integer("actor_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    status: orderReturnStatusEnum("status").notNull().default("received"),
    reason: text("reason").notNull(),
    refundAmount: numeric("refund_amount", {
      precision: 10,
      scale: 2,
      mode: "number",
    }).notNull(),
    receivedAt: timestamp("received_at").defaultNow().notNull(),
    refundedAt: timestamp("refunded_at"),
    refundReference: text("refund_reference"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    unique("order_returns_id_order_id_unique").on(t.id, t.orderId),
    index("order_returns_order_created_at_idx").on(t.orderId, t.createdAt),
    index("order_returns_received_at_idx").on(t.receivedAt),
    check(
      "order_returns_refund_amount_nonnegative",
      sql`${t.refundAmount} >= 0`,
    ),
    check(
      "order_returns_refunded_at_required",
      sql`(
        ${t.status} = 'refunded' AND ${t.refundedAt} IS NOT NULL
      ) OR (
        ${t.status} <> 'refunded' AND ${t.refundedAt} IS NULL
      )`,
    ),
  ],
);

export const orderReturnItems = pgTable(
  "order_return_items",
  {
    id: serial("id").primaryKey(),
    returnId: integer("return_id")
      .notNull()
      .references(() => orderReturns.id, { onDelete: "cascade" }),
    orderId: integer("order_id").notNull(),
    orderItemId: integer("order_item_id").references(() => orderItems.id, {
      onDelete: "restrict",
    }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id),
    productVariantId: integer("product_variant_id"),
    productNameSnapshot: text("product_name_snapshot").notNull(),
    variantLabelSnapshot: text("variant_label_snapshot"),
    quantity: integer("quantity").notNull(),
    unitPriceSnapshot: numeric("unit_price_snapshot", {
      precision: 10,
      scale: 2,
      mode: "number",
    }).notNull(),
    unitCostSnapshot: numeric("unit_cost_snapshot", {
      precision: 10,
      scale: 2,
      mode: "number",
    }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    check("order_return_items_quantity_positive", sql`${t.quantity} > 0`),
    check(
      "order_return_items_price_nonnegative",
      sql`${t.unitPriceSnapshot} >= 0`,
    ),
    check(
      "order_return_items_cost_nonnegative",
      sql`${t.unitCostSnapshot} IS NULL OR ${t.unitCostSnapshot} >= 0`,
    ),
    foreignKey({
      name: "order_return_items_return_order_fk",
      columns: [t.returnId, t.orderId],
      foreignColumns: [orderReturns.id, orderReturns.orderId],
    }).onDelete("cascade"),
    foreignKey({
      name: "order_return_items_order_item_order_fk",
      columns: [t.orderItemId, t.orderId],
      foreignColumns: [orderItems.id, orderItems.orderId],
    }).onDelete("restrict"),
    foreignKey({
      name: "order_return_items_product_variant_product_fk",
      columns: [t.productVariantId, t.productId],
      foreignColumns: [productVariants.id, productVariants.productId],
    }).onDelete("restrict"),
    index("order_return_items_return_id_idx").on(t.returnId),
  ],
);

export const orderReturnsRelations = relations(
  orderReturns,
  ({ one, many }) => ({
    order: one(orders, {
      fields: [orderReturns.orderId],
      references: [orders.id],
    }),
    adjustment: one(orderAdjustments, {
      fields: [orderReturns.adjustmentId],
      references: [orderAdjustments.id],
    }),
    actor: one(users, {
      fields: [orderReturns.actorUserId],
      references: [users.id],
    }),
    items: many(orderReturnItems),
  }),
);

export const orderReturnItemsRelations = relations(
  orderReturnItems,
  ({ one }) => ({
    return: one(orderReturns, {
      fields: [orderReturnItems.returnId],
      references: [orderReturns.id],
    }),
    product: one(products, {
      fields: [orderReturnItems.productId],
      references: [products.id],
    }),
    variant: one(productVariants, {
      fields: [orderReturnItems.productVariantId],
      references: [productVariants.id],
    }),
    orderItem: one(orderItems, {
      fields: [orderReturnItems.orderItemId],
      references: [orderItems.id],
    }),
  }),
);

export const orderItems = pgTable(
  "order_items",
  {
    id: serial("id").primaryKey(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    productVariantId: integer("product_variant_id"),
    productVariantLabel: text("product_variant_label"),
    quantity: integer("quantity").notNull(),
    priceAtPurchase: real("price_at_purchase").notNull(),
    unitCostAtPurchase: numeric("unit_cost_at_purchase", {
      precision: 10,
      scale: 2,
      mode: "number",
    }),
    productNameAtPurchase: text("product_name_at_purchase"),
    transactionType: productTransactionTypeEnum("transaction_type")
      .default("purchase")
      .notNull(),
    /** Category at purchase time; historical reports never re-read products. */
    storeCategoryAtPurchase: productStoreCategoryEnum(
      "store_category_at_purchase",
    )
      .default("merch")
      .notNull(),
    rentalContentSectionsSnapshot: jsonb("rental_content_sections_snapshot"),
    rentalStockModeSnapshot: productRentalStockModeEnum(
      "rental_stock_mode_snapshot",
    ),
    rentalFestivalId: integer("rental_festival_id"),
    rentalReservationId: integer("rental_reservation_id"),
    rentalReturnedQuantity: integer("rental_returned_quantity")
      .default(0)
      .notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    unique("order_items_id_order_id_unique").on(t.id, t.orderId),
    index("order_items_order_id_idx").on(t.orderId),
    index("order_items_product_id_idx").on(t.productId),
    index("order_items_store_category_order_id_idx").on(
      t.storeCategoryAtPurchase,
      t.orderId,
    ),
    foreignKey({
      name: "order_items_product_variant_product_fk",
      columns: [t.productVariantId, t.productId],
      foreignColumns: [productVariants.id, productVariants.productId],
    }).onDelete("restrict"),
    foreignKey({
      name: "order_items_rental_reservation_festival_fk",
      columns: [t.rentalReservationId, t.rentalFestivalId],
      foreignColumns: [standReservations.id, standReservations.festivalId],
    }).onDelete("restrict"),
    check(
      "order_items_rental_context_required",
      sql`(
        ${t.transactionType} != 'rental'
        AND ${t.rentalContentSectionsSnapshot} IS NULL
        AND ${t.rentalStockModeSnapshot} IS NULL
        AND ${t.rentalFestivalId} IS NULL
        AND ${t.rentalReservationId} IS NULL
        AND ${t.rentalReturnedQuantity} = 0
      ) OR (
        ${t.transactionType} = 'rental'
        AND ${t.rentalFestivalId} IS NOT NULL
        AND ${t.rentalReservationId} IS NOT NULL
        AND ${t.rentalStockModeSnapshot} IS NOT NULL
      )`,
    ),
    check(
      "order_items_rental_returned_quantity_valid",
      sql`${t.rentalReturnedQuantity} >= 0 AND ${t.rentalReturnedQuantity} <= ${t.quantity}`,
    ),
    check(
      "order_items_unit_cost_at_purchase_nonnegative",
      sql`${t.unitCostAtPurchase} IS NULL OR ${t.unitCostAtPurchase} >= 0`,
    ),
  ],
);
export const orderItemsRelations = relations(orderItems, ({ one, many }) => ({
  order: one(orders, {
    fields: [orderItems.orderId],
    references: [orders.id],
  }),
  product: one(products, {
    fields: [orderItems.productId],
    references: [products.id],
  }),
  variant: one(productVariants, {
    fields: [orderItems.productVariantId],
    references: [productVariants.id],
  }),
  rentalFestival: one(festivals, {
    fields: [orderItems.rentalFestivalId],
    references: [festivals.id],
  }),
  rentalReservation: one(standReservations, {
    fields: [orderItems.rentalReservationId],
    references: [standReservations.id],
  }),
  rentalReturnLogs: many(rentalReturnLogs),
  bundleAllocation: one(orderBundleItems),
}));

export const carts = pgTable("carts", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
export const cartsRelations = relations(carts, ({ one, many }) => ({
  user: one(users, { fields: [carts.userId], references: [users.id] }),
  items: many(cartItems),
  bundles: many(cartBundles),
}));

export const cartItems = pgTable(
  "cart_items",
  {
    id: serial("id").primaryKey(),
    cartId: integer("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    productVariantId: integer("product_variant_id"),
    quantity: integer("quantity").notNull().default(1),
    transactionType: productTransactionTypeEnum("transaction_type")
      .default("purchase")
      .notNull(),
    rentalFestivalId: integer("rental_festival_id"),
    rentalReservationId: integer("rental_reservation_id"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    index("cart_items_cart_id_idx").on(t.cartId),
    index("cart_items_product_id_idx").on(t.productId),
    index("cart_items_product_variant_id_idx").on(t.productVariantId),
    index("cart_items_rental_festival_id_idx").on(t.rentalFestivalId),
    index("cart_items_rental_reservation_id_idx").on(t.rentalReservationId),
    uniqueIndex("cart_items_cart_product_base_unique")
      .on(
        t.cartId,
        t.productId,
        t.transactionType,
        t.rentalFestivalId,
        t.rentalReservationId,
      )
      .where(
        sql`${t.productVariantId} IS NULL AND ${t.rentalFestivalId} IS NOT NULL AND ${t.rentalReservationId} IS NOT NULL`,
      ),
    uniqueIndex("cart_items_cart_product_base_purchase_unique")
      .on(t.cartId, t.productId, t.transactionType)
      .where(
        sql`${t.productVariantId} IS NULL AND ${t.rentalFestivalId} IS NULL AND ${t.rentalReservationId} IS NULL`,
      ),
    uniqueIndex("cart_items_cart_product_variant_unique")
      .on(
        t.cartId,
        t.productId,
        t.productVariantId,
        t.transactionType,
        t.rentalFestivalId,
        t.rentalReservationId,
      )
      .where(
        sql`${t.productVariantId} IS NOT NULL AND ${t.rentalFestivalId} IS NOT NULL AND ${t.rentalReservationId} IS NOT NULL`,
      ),
    uniqueIndex("cart_items_cart_product_variant_purchase_unique")
      .on(t.cartId, t.productId, t.productVariantId, t.transactionType)
      .where(
        sql`${t.productVariantId} IS NOT NULL AND ${t.rentalFestivalId} IS NULL AND ${t.rentalReservationId} IS NULL`,
      ),
    foreignKey({
      name: "cart_items_product_variant_product_fk",
      columns: [t.productVariantId, t.productId],
      foreignColumns: [productVariants.id, productVariants.productId],
    }).onDelete("cascade"),
    foreignKey({
      name: "cart_items_rental_reservation_festival_fk",
      columns: [t.rentalReservationId, t.rentalFestivalId],
      foreignColumns: [standReservations.id, standReservations.festivalId],
    }).onDelete("restrict"),
    check("cart_items_quantity_positive", sql`${t.quantity} > 0`),
    check(
      "cart_items_rental_context_required",
      sql`(
        ${t.transactionType} != 'rental'
        AND ${t.rentalFestivalId} IS NULL
        AND ${t.rentalReservationId} IS NULL
      ) OR (
        ${t.transactionType} = 'rental'
        AND ${t.rentalFestivalId} IS NOT NULL
        AND ${t.rentalReservationId} IS NOT NULL
      )`,
    ),
  ],
);
export const cartItemsRelations = relations(cartItems, ({ one }) => ({
  cart: one(carts, { fields: [cartItems.cartId], references: [carts.id] }),
  product: one(products, {
    fields: [cartItems.productId],
    references: [products.id],
  }),
  variant: one(productVariants, {
    fields: [cartItems.productVariantId],
    references: [productVariants.id],
  }),
  rentalFestival: one(festivals, {
    fields: [cartItems.rentalFestivalId],
    references: [festivals.id],
  }),
  rentalReservation: one(standReservations, {
    fields: [cartItems.rentalReservationId],
    references: [standReservations.id],
  }),
}));

/**
 * A fixed-price offer made of existing merch products. It owns no stock: every
 * checkout deducts the component products/variants. `version` changes whenever
 * the price or contents change so carts and orders can detect stale offers.
 */
export const merchBundles = pgTable(
  "merch_bundles",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    description: text("description"),
    imageUrl: text("image_url"),
    price: numeric("price", {
      precision: 10,
      scale: 2,
      mode: "number",
    }).notNull(),
    isVisible: boolean("is_visible").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(1),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check("merch_bundles_price_positive", sql`${t.price} > 0`),
    check("merch_bundles_version_positive", sql`${t.version} >= 1`),
  ],
);

export const merchBundleComponents = pgTable(
  "merch_bundle_components",
  {
    id: serial("id").primaryKey(),
    bundleId: integer("bundle_id")
      .notNull()
      .references(() => merchBundles.id, { onDelete: "cascade" }),
    // Products in a bundle cannot be deleted until they leave the bundle.
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    quantity: integer("quantity").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("merch_bundle_components_bundle_idx").on(t.bundleId),
    index("merch_bundle_components_product_idx").on(t.productId),
    unique("merch_bundle_components_id_product_unique").on(t.id, t.productId),
    check(
      "merch_bundle_components_quantity_positive",
      sql`${t.quantity} > 0 AND ${t.quantity} <= 99`,
    ),
  ],
);

/**
 * Eligible variants of a component. One row fixes the variant; several let the
 * customer choose. Components of products without variants have no rows.
 */
export const merchBundleComponentVariants = pgTable(
  "merch_bundle_component_variants",
  {
    componentId: integer("component_id").notNull(),
    productId: integer("product_id").notNull(),
    variantId: integer("variant_id").notNull(),
  },
  (t) => [
    uniqueIndex("merch_bundle_component_variants_unique").on(
      t.componentId,
      t.variantId,
    ),
    index("merch_bundle_component_variants_variant_idx").on(t.variantId),
    foreignKey({
      name: "merch_bundle_component_variants_component_fk",
      columns: [t.componentId, t.productId],
      foreignColumns: [
        merchBundleComponents.id,
        merchBundleComponents.productId,
      ],
    }).onDelete("cascade"),
    foreignKey({
      name: "merch_bundle_component_variants_variant_fk",
      columns: [t.variantId, t.productId],
      foreignColumns: [productVariants.id, productVariants.productId],
    }).onDelete("restrict"),
  ],
);

// Bundle membership is independent of the components' own collections.
export const merchBundleCollections = pgTable(
  "merch_bundle_collections",
  {
    bundleId: integer("bundle_id")
      .notNull()
      .references(() => merchBundles.id, { onDelete: "cascade" }),
    collectionId: integer("collection_id")
      .notNull()
      .references(() => merchCollections.id, { onDelete: "cascade" }),
  },
  (t) => [
    uniqueIndex("merch_bundle_collections_unique").on(
      t.bundleId,
      t.collectionId,
    ),
    index("merch_bundle_collections_collection_idx").on(t.collectionId),
  ],
);

export const merchBundlesRelations = relations(merchBundles, ({ many }) => ({
  components: many(merchBundleComponents),
  collections: many(merchBundleCollections),
}));

export const merchBundleComponentsRelations = relations(
  merchBundleComponents,
  ({ one, many }) => ({
    bundle: one(merchBundles, {
      fields: [merchBundleComponents.bundleId],
      references: [merchBundles.id],
    }),
    product: one(products, {
      fields: [merchBundleComponents.productId],
      references: [products.id],
    }),
    variants: many(merchBundleComponentVariants),
  }),
);

export const merchBundleComponentVariantsRelations = relations(
  merchBundleComponentVariants,
  ({ one }) => ({
    component: one(merchBundleComponents, {
      fields: [merchBundleComponentVariants.componentId],
      references: [merchBundleComponents.id],
    }),
    variant: one(productVariants, {
      fields: [merchBundleComponentVariants.variantId],
      references: [productVariants.id],
    }),
  }),
);

export const merchBundleCollectionsRelations = relations(
  merchBundleCollections,
  ({ one }) => ({
    bundle: one(merchBundles, {
      fields: [merchBundleCollections.bundleId],
      references: [merchBundles.id],
    }),
    collection: one(merchCollections, {
      fields: [merchBundleCollections.collectionId],
      references: [merchCollections.id],
    }),
  }),
);

/**
 * A bundle offer in an authenticated cart. Only its identity is stored; price,
 * contents and stock are resolved again whenever the cart is read or checked
 * out. `selectionKey` is the canonical component→variant choice so repeated
 * adds of the same configuration merge into one line.
 */
export const cartBundles = pgTable(
  "cart_bundles",
  {
    id: serial("id").primaryKey(),
    cartId: integer("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    bundleId: integer("bundle_id")
      .notNull()
      .references(() => merchBundles.id, { onDelete: "cascade" }),
    bundleVersion: integer("bundle_version").notNull(),
    selectionKey: text("selection_key").notNull(),
    quantity: integer("quantity").notNull().default(1),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("cart_bundles_cart_bundle_selection_unique").on(
      t.cartId,
      t.bundleId,
      t.selectionKey,
    ),
    index("cart_bundles_bundle_idx").on(t.bundleId),
    check("cart_bundles_quantity_positive", sql`${t.quantity} > 0`),
  ],
);

export const cartBundleSelections = pgTable(
  "cart_bundle_selections",
  {
    cartBundleId: integer("cart_bundle_id")
      .notNull()
      .references(() => cartBundles.id, { onDelete: "cascade" }),
    componentId: integer("component_id")
      .notNull()
      .references(() => merchBundleComponents.id, { onDelete: "cascade" }),
    productVariantId: integer("product_variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "cascade" }),
  },
  (t) => [
    uniqueIndex("cart_bundle_selections_unique").on(
      t.cartBundleId,
      t.componentId,
    ),
    index("cart_bundle_selections_variant_idx").on(t.productVariantId),
    // The unique index leads with the cart line, so without this every
    // component a bundle save drops would cascade through a sequential scan.
    index("cart_bundle_selections_component_idx").on(t.componentId),
  ],
);

export const cartBundlesRelations = relations(cartBundles, ({ one, many }) => ({
  cart: one(carts, { fields: [cartBundles.cartId], references: [carts.id] }),
  bundle: one(merchBundles, {
    fields: [cartBundles.bundleId],
    references: [merchBundles.id],
  }),
  selections: many(cartBundleSelections),
}));

export const cartBundleSelectionsRelations = relations(
  cartBundleSelections,
  ({ one }) => ({
    cartBundle: one(cartBundles, {
      fields: [cartBundleSelections.cartBundleId],
      references: [cartBundles.id],
    }),
  }),
);

/**
 * Immutable snapshot of a bundle bought in an order. Amounts are integer
 * cents: `totalCents` is exactly what the customer paid for the group and the
 * linked `order_bundle_items` allocations add up to it.
 */
export const orderBundles = pgTable(
  "order_bundles",
  {
    id: serial("id").primaryKey(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    bundleId: integer("bundle_id").references(() => merchBundles.id, {
      onDelete: "set null",
    }),
    bundleVersion: integer("bundle_version").notNull(),
    nameSnapshot: text("name_snapshot").notNull(),
    slugSnapshot: text("slug_snapshot").notNull(),
    imageUrlSnapshot: text("image_url_snapshot"),
    quantity: integer("quantity").notNull(),
    unitPriceCents: integer("unit_price_cents").notNull(),
    separateUnitPriceCents: integer("separate_unit_price_cents").notNull(),
    totalCents: integer("total_cents").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    unique("order_bundles_id_order_id_unique").on(t.id, t.orderId),
    index("order_bundles_order_idx").on(t.orderId),
    index("order_bundles_bundle_idx").on(t.bundleId),
    check("order_bundles_quantity_positive", sql`${t.quantity} > 0`),
    check(
      "order_bundles_price_discounted",
      sql`${t.unitPriceCents} > 0 AND ${t.unitPriceCents} < ${t.separateUnitPriceCents}`,
    ),
    check(
      "order_bundles_total_matches",
      sql`${t.totalCents} = ${t.unitPriceCents} * ${t.quantity}`,
    ),
  ],
);

/**
 * Links a component order line to its bundle. `paidUnitPriceCents` is the
 * exact allocation of the bundle price to one unit of that line (the line's
 * `price_at_purchase` mirrors it); `listUnitPriceCents` is the individual
 * selling price the allocation was proportional to.
 */
export const orderBundleItems = pgTable(
  "order_bundle_items",
  {
    id: serial("id").primaryKey(),
    orderBundleId: integer("order_bundle_id").notNull(),
    orderId: integer("order_id").notNull(),
    orderItemId: integer("order_item_id").notNull().unique(),
    unitsPerBundle: integer("units_per_bundle").notNull(),
    listUnitPriceCents: integer("list_unit_price_cents").notNull(),
    paidUnitPriceCents: integer("paid_unit_price_cents").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("order_bundle_items_order_bundle_idx").on(t.orderBundleId),
    foreignKey({
      name: "order_bundle_items_order_bundle_fk",
      columns: [t.orderBundleId, t.orderId],
      foreignColumns: [orderBundles.id, orderBundles.orderId],
    }).onDelete("cascade"),
    foreignKey({
      name: "order_bundle_items_order_item_fk",
      columns: [t.orderItemId, t.orderId],
      foreignColumns: [orderItems.id, orderItems.orderId],
    }).onDelete("cascade"),
    check("order_bundle_items_units_positive", sql`${t.unitsPerBundle} > 0`),
    check(
      "order_bundle_items_paid_within_list",
      sql`${t.paidUnitPriceCents} >= 0 AND ${t.paidUnitPriceCents} <= ${t.listUnitPriceCents}`,
    ),
  ],
);

export const orderBundlesRelations = relations(
  orderBundles,
  ({ one, many }) => ({
    order: one(orders, {
      fields: [orderBundles.orderId],
      references: [orders.id],
    }),
    bundle: one(merchBundles, {
      fields: [orderBundles.bundleId],
      references: [merchBundles.id],
    }),
    items: many(orderBundleItems),
  }),
);

export const orderBundleItemsRelations = relations(
  orderBundleItems,
  ({ one }) => ({
    orderBundle: one(orderBundles, {
      fields: [orderBundleItems.orderBundleId],
      references: [orderBundles.id],
    }),
    orderItem: one(orderItems, {
      fields: [orderBundleItems.orderItemId],
      references: [orderItems.id],
    }),
  }),
);

export const infractionSeverityEnum = pgEnum("infraction_severity", [
  "low", // Minor issue, may result in a warning or soft sanction
  "medium", // Moderate issue, typically requires a follow-up
  "high", // Serious violation, likely leads to a strict sanction
  "critical", // Severe breach, usually results in a ban or multiple sanctions
]);

export const infractionStatusEnum = pgEnum("infraction_status", [
  "pending",
  "under_review",
  "resolved",
  "voided",
]);

export const infractionEventTypeEnum = pgEnum("infraction_event_type", [
  "created",
  "edited",
  "review_started",
  "resolved",
  "voided",
  "reopened",
  "sanction_linked",
  "duplicate_confirmed",
]);

export const infractionTypes = pgTable(
  "infraction_types",
  {
    id: serial("id").primaryKey(),
    code: text("code").unique().notNull(), // e.g. 'no_show'
    label: text("label").notNull(), // e.g. 'No Show'
    description: text("description"), // e.g. Full explanation of the infraction
    severity: infractionSeverityEnum("severity").default("low").notNull(),
    active: boolean("active").default(true).notNull(),
    archivedAt: timestamp("archived_at"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("infraction_types_label_unique").on(sql`lower(${table.label})`),
    index("infraction_types_active_label_idx").on(table.active, table.label),
    check(
      "infraction_types_archive_state_check",
      sql`
        (
          ${table.active} = true
          AND ${table.archivedAt} IS NULL
        )
        OR
        (
          ${table.active} = false
          AND ${table.archivedAt} IS NOT NULL
        )
      `,
    ),
  ],
);
export const infractionTypesRelations = relations(
  infractionTypes,
  ({ many }) => ({
    infractions: many(infractions),
  }),
);

export const infractions = pgTable(
  "infractions",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    typeId: integer("type_id")
      .notNull()
      .references(() => infractionTypes.id, { onDelete: "restrict" }),
    festivalId: integer("festival_id").references(() => festivals.id, {
      onDelete: "restrict",
    }),
    description: text("description"), // e.g. Full explanation of the infraction
    /** @deprecated Prefer `status`. Kept for backward-compatible migration. */
    handled: boolean("handled").default(false).notNull(),
    status: infractionStatusEnum("status").default("pending").notNull(),
    userGaveNotice: boolean("user_gave_notice").default(false).notNull(),
    gaveNoticeAt: timestamp("gave_notice_at"),
    createdByUserId: integer("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    resolvedAt: timestamp("resolved_at"),
    resolvedByUserId: integer("resolved_by_user_id").references(
      () => users.id,
      {
        onDelete: "set null",
      },
    ),
    resolutionNotes: text("resolution_notes"),
    voidedAt: timestamp("voided_at"),
    voidedByUserId: integer("voided_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    voidReason: text("void_reason"),
    idempotencyKey: text("idempotency_key").unique(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("infractions_user_id_created_at_idx").on(
      table.userId,
      table.createdAt,
    ),
    index("infractions_festival_id_created_at_idx").on(
      table.festivalId,
      table.createdAt,
    ),
    index("infractions_type_id_created_at_idx").on(
      table.typeId,
      table.createdAt,
    ),
    index("infractions_status_created_at_idx").on(
      table.status,
      table.createdAt,
    ),
    index("infractions_user_gave_notice_created_at_idx").on(
      table.userGaveNotice,
      table.createdAt,
    ),
  ],
);
export const infractionsRelations = relations(infractions, ({ one, many }) => ({
  user: one(users, {
    fields: [infractions.userId],
    references: [users.id],
    relationName: "userInfractions",
  }),
  type: one(infractionTypes, {
    fields: [infractions.typeId],
    references: [infractionTypes.id],
  }),
  festival: one(festivals, {
    fields: [infractions.festivalId],
    references: [festivals.id],
  }),
  createdBy: one(users, {
    fields: [infractions.createdByUserId],
    references: [users.id],
    relationName: "createdInfractions",
  }),
  resolvedBy: one(users, {
    fields: [infractions.resolvedByUserId],
    references: [users.id],
    relationName: "resolvedInfractions",
  }),
  voidedBy: one(users, {
    fields: [infractions.voidedByUserId],
    references: [users.id],
    relationName: "voidedInfractions",
  }),
  /** @deprecated Prefer `sanctionLinks` (Phase 3 junction). */
  sanctions: many(sanctions),
  sanctionLinks: many(sanctionInfractions),
  events: many(infractionEvents),
  notes: many(infractionNotes),
  evidence: many(infractionEvidence),
}));

export const infractionEvents = pgTable(
  "infraction_events",
  {
    id: serial("id").primaryKey(),
    infractionId: integer("infraction_id")
      .notNull()
      .references(() => infractions.id, { onDelete: "cascade" }),
    actorUserId: integer("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    eventType: infractionEventTypeEnum("event_type").notNull(),
    fromStatus: infractionStatusEnum("from_status"),
    toStatus: infractionStatusEnum("to_status"),
    changes: jsonb("changes"),
    note: text("note"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("infraction_events_infraction_id_created_at_idx").on(
      table.infractionId,
      table.createdAt,
    ),
  ],
);
export const infractionEventsRelations = relations(
  infractionEvents,
  ({ one }) => ({
    infraction: one(infractions, {
      fields: [infractionEvents.infractionId],
      references: [infractions.id],
    }),
    actor: one(users, {
      fields: [infractionEvents.actorUserId],
      references: [users.id],
    }),
  }),
);

export const infractionNotes = pgTable(
  "infraction_notes",
  {
    id: serial("id").primaryKey(),
    infractionId: integer("infraction_id")
      .notNull()
      .references(() => infractions.id, { onDelete: "cascade" }),
    authorUserId: integer("author_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    content: text("content").notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("infraction_notes_infraction_id_created_at_idx").on(
      table.infractionId,
      table.createdAt,
    ),
  ],
);
export const infractionNotesRelations = relations(
  infractionNotes,
  ({ one }) => ({
    infraction: one(infractions, {
      fields: [infractionNotes.infractionId],
      references: [infractions.id],
    }),
    author: one(users, {
      fields: [infractionNotes.authorUserId],
      references: [users.id],
    }),
  }),
);

export const infractionEvidence = pgTable(
  "infraction_evidence",
  {
    id: serial("id").primaryKey(),
    infractionId: integer("infraction_id")
      .notNull()
      .references(() => infractions.id, { onDelete: "cascade" }),
    addedByUserId: integer("added_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    label: text("label"),
    url: text("url").notNull(),
    mimeType: text("mime_type"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("infraction_evidence_infraction_id_created_at_idx").on(
      table.infractionId,
      table.createdAt,
    ),
  ],
);
export const infractionEvidenceRelations = relations(
  infractionEvidence,
  ({ one }) => ({
    infraction: one(infractions, {
      fields: [infractionEvidence.infractionId],
      references: [infractions.id],
    }),
    addedBy: one(users, {
      fields: [infractionEvidence.addedByUserId],
      references: [users.id],
    }),
  }),
);

export const sanctionTypeEnum = pgEnum("sanction_type", [
  "ban",
  "warning",
  "reservation_delay",
]);

export const durationUnitEnum = pgEnum("duration_unit", [
  "minutes",
  "hours",
  "days",
  "months",
  "years",
  "festivals",
  "indefinitely",
]);

export const sanctionStatusEnum = pgEnum("sanction_status", [
  "scheduled",
  "active",
  "expired",
  "revoked",
]);

export const sanctionFestivalScopeEnum = pgEnum("sanction_festival_scope", [
  "global",
  "glitter",
  "festicker",
  "twinkler",
]);

export const sanctionEventTypeEnum = pgEnum("sanction_event_type", [
  "created",
  "approved",
  "activated",
  "edited",
  "extended",
  "scope_changed",
  "infractions_changed",
  "festival_excluded",
  "festival_restored",
  "reservation_eligibility_changed",
  "expired",
  "revoked",
]);

export const sanctions = pgTable(
  "sanctions",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    /**
     * @deprecated Prefer `sanction_infractions`. Kept nullable for Phase 7 cleanup.
     * New writes still set this to the first linked infraction for backward compatibility.
     */
    infractionId: integer("infraction_id").references(() => infractions.id, {
      onDelete: "restrict",
    }),
    type: sanctionTypeEnum("type").notNull(),
    status: sanctionStatusEnum("status").default("active").notNull(),
    description: text("description"),
    festivalScope: sanctionFestivalScopeEnum("festival_scope")
      .default("global")
      .notNull(),
    validityDuration: integer("validity_duration"),
    validityUnit: durationUnitEnum("validity_unit")
      .default("indefinitely")
      .notNull(),
    startsAt: timestamp("starts_at").defaultNow().notNull(),
    endsAt: timestamp("ends_at"),
    reservationDelayMinutes: integer("reservation_delay_minutes"),
    createdByUserId: integer("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    approvedByUserId: integer("approved_by_user_id").references(
      () => users.id,
      {
        onDelete: "set null",
      },
    ),
    approvedAt: timestamp("approved_at").defaultNow().notNull(),
    revokedByUserId: integer("revoked_by_user_id").references(() => users.id, {
      onDelete: "restrict",
    }),
    revokedAt: timestamp("revoked_at"),
    revocationReason: text("revocation_reason"),
    /** @deprecated Prefer `validityDuration`. */
    duration: integer("duration"),
    /** @deprecated Prefer `validityUnit`. */
    durationUnit: durationUnitEnum("duration_unit")
      .default("indefinitely")
      .notNull(),
    /** @deprecated Prefer `status`. */
    active: boolean("active").default(true).notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("sanctions_user_id_status_idx").on(table.userId, table.status),
    index("sanctions_festival_scope_status_idx").on(
      table.festivalScope,
      table.status,
    ),
    index("sanctions_ends_at_idx").on(table.endsAt),
    check(
      "sanctions_validity_configuration_check",
      sql`
        (
          ${table.validityUnit} = 'indefinitely'
          AND ${table.validityDuration} IS NULL
          AND ${table.endsAt} IS NULL
        )
        OR
        (
          ${table.validityUnit} = 'festivals'
          AND ${table.validityDuration} > 0
          AND ${table.endsAt} IS NULL
        )
        OR
        (
          ${table.validityUnit} IN ('minutes', 'hours', 'days', 'months', 'years')
          AND ${table.validityDuration} > 0
          AND ${table.endsAt} > ${table.startsAt}
        )
      `,
    ),
    check(
      "sanctions_reservation_delay_configuration_check",
      sql`
        (
          ${table.type} = 'reservation_delay'
          AND ${table.reservationDelayMinutes} > 0
        )
        OR
        (
          ${table.type} <> 'reservation_delay'
          AND ${table.reservationDelayMinutes} IS NULL
        )
      `,
    ),
    check(
      "sanctions_revocation_configuration_check",
      sql`
        (
          ${table.status} = 'revoked'
          AND ${table.revokedByUserId} IS NOT NULL
          AND ${table.revokedAt} IS NOT NULL
          AND NULLIF(BTRIM(${table.revocationReason}), '') IS NOT NULL
        )
        OR
        (
          ${table.status} <> 'revoked'
          AND ${table.revokedByUserId} IS NULL
          AND ${table.revokedAt} IS NULL
          AND ${table.revocationReason} IS NULL
        )
      `,
    ),
  ],
);
export const sanctionsRelations = relations(sanctions, ({ one, many }) => ({
  user: one(users, {
    fields: [sanctions.userId],
    references: [users.id],
    relationName: "userSanctions",
  }),
  /** @deprecated Prefer `sanctionInfractions`. */
  infraction: one(infractions, {
    fields: [sanctions.infractionId],
    references: [infractions.id],
  }),
  createdBy: one(users, {
    fields: [sanctions.createdByUserId],
    references: [users.id],
    relationName: "createdSanctions",
  }),
  approvedBy: one(users, {
    fields: [sanctions.approvedByUserId],
    references: [users.id],
    relationName: "approvedSanctions",
  }),
  revokedBy: one(users, {
    fields: [sanctions.revokedByUserId],
    references: [users.id],
    relationName: "revokedSanctions",
  }),
  sanctionInfractions: many(sanctionInfractions),
  events: many(sanctionEvents),
  sanctionFestivals: many(sanctionFestivals),
}));

export const sanctionInfractions = pgTable(
  "sanction_infractions",
  {
    sanctionId: integer("sanction_id")
      .notNull()
      .references(() => sanctions.id, { onDelete: "cascade" }),
    infractionId: integer("infraction_id")
      .notNull()
      .references(() => infractions.id, { onDelete: "restrict" }),
    linkedByUserId: integer("linked_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    linkedAt: timestamp("linked_at").defaultNow().notNull(),
  },
  (table) => [
    unique().on(table.sanctionId, table.infractionId),
    uniqueIndex("sanction_infractions_infraction_id_unique").on(
      table.infractionId,
    ),
    index("sanction_infractions_sanction_id_idx").on(table.sanctionId),
  ],
);
export const sanctionInfractionsRelations = relations(
  sanctionInfractions,
  ({ one }) => ({
    sanction: one(sanctions, {
      fields: [sanctionInfractions.sanctionId],
      references: [sanctions.id],
    }),
    infraction: one(infractions, {
      fields: [sanctionInfractions.infractionId],
      references: [infractions.id],
    }),
    linkedBy: one(users, {
      fields: [sanctionInfractions.linkedByUserId],
      references: [users.id],
    }),
  }),
);

export const sanctionEvents = pgTable(
  "sanction_events",
  {
    id: serial("id").primaryKey(),
    sanctionId: integer("sanction_id")
      .notNull()
      .references(() => sanctions.id, { onDelete: "cascade" }),
    actorUserId: integer("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    eventType: sanctionEventTypeEnum("event_type").notNull(),
    fromStatus: sanctionStatusEnum("from_status"),
    toStatus: sanctionStatusEnum("to_status"),
    changes: jsonb("changes"),
    note: text("note"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("sanction_events_sanction_id_created_at_idx").on(
      table.sanctionId,
      table.createdAt,
    ),
  ],
);
export const sanctionEventsRelations = relations(sanctionEvents, ({ one }) => ({
  sanction: one(sanctions, {
    fields: [sanctionEvents.sanctionId],
    references: [sanctions.id],
  }),
  actor: one(users, {
    fields: [sanctionEvents.actorUserId],
    references: [users.id],
  }),
}));

export const sanctionFestivals = pgTable(
  "sanction_festivals",
  {
    sanctionId: integer("sanction_id")
      .notNull()
      .references(() => sanctions.id, { onDelete: "cascade" }),
    festivalId: integer("festival_id")
      .notNull()
      .references(() => festivals.id, { onDelete: "restrict" }),
    qualifiedAt: timestamp("qualified_at").notNull(),
    reservationEligibleAt: timestamp("reservation_eligible_at"),
    reservationAccessNotificationQueuedAt: timestamp(
      "reservation_access_notification_queued_at",
    ),
    countedAt: timestamp("counted_at"),
    festivalEndAt: timestamp("festival_end_at"),
    countsTowardDuration: boolean("counts_toward_duration")
      .default(true)
      .notNull(),
    excludedReason: text("excluded_reason"),
  },
  (table) => [
    unique().on(table.sanctionId, table.festivalId),
    check(
      "sanction_festivals_exclusion_reason_check",
      sql`(
        (${table.countsTowardDuration} = true AND ${table.excludedReason} IS NULL)
        OR
        (${table.countsTowardDuration} = false AND NULLIF(BTRIM(${table.excludedReason}), '') IS NOT NULL)
      )`,
    ),
    check(
      "sanction_festivals_count_snapshot_check",
      sql`(
        (${table.countedAt} IS NULL AND ${table.festivalEndAt} IS NULL)
        OR
        (${table.countedAt} IS NOT NULL AND ${table.festivalEndAt} IS NOT NULL)
      )`,
    ),
    index("sanction_festivals_sanction_id_counted_at_idx").on(
      table.sanctionId,
      table.countedAt,
    ),
    index("sanction_festivals_festival_id_idx").on(table.festivalId),
  ],
);
export const sanctionFestivalsRelations = relations(
  sanctionFestivals,
  ({ one }) => ({
    sanction: one(sanctions, {
      fields: [sanctionFestivals.sanctionId],
      references: [sanctions.id],
    }),
    festival: one(festivals, {
      fields: [sanctionFestivals.festivalId],
      references: [festivals.id],
    }),
  }),
);

export const disciplinaryNotificationJobStatusEnum = pgEnum(
  "disciplinary_notification_job_status",
  ["pending", "processing", "completed", "failed"],
);

/**
 * Durable participant-email outbox for infraction and sanction lifecycle
 * notifications. Payloads are participant-safe snapshots so retries cannot
 * expose later audit-only changes or describe a different lifecycle state.
 */
export const disciplinaryNotificationJobs = pgTable(
  "disciplinary_notification_jobs",
  {
    id: serial("id").primaryKey(),
    deduplicationKey: text("deduplication_key").notNull(),
    userId: integer("user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    entityType: text("entity_type").notNull(),
    entityId: integer("entity_id").notNull(),
    notificationKind: text("notification_kind").notNull(),
    recipientEmail: text("recipient_email").notNull(),
    payload: jsonb("payload").notNull(),
    status: disciplinaryNotificationJobStatusEnum("status")
      .default("pending")
      .notNull(),
    lastError: text("last_error"),
    attempts: integer("attempts").default(0).notNull(),
    nextAttemptAt: timestamp("next_attempt_at").defaultNow().notNull(),
    leaseOwner: text("lease_owner"),
    leaseExpiresAt: timestamp("lease_expires_at"),
    completedAt: timestamp("completed_at"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("disciplinary_notification_jobs_deduplication_key_unique").on(
      table.deduplicationKey,
    ),
    index("disciplinary_notification_jobs_status_next_attempt_idx").on(
      table.status,
      table.nextAttemptAt,
    ),
    index("disciplinary_notification_jobs_entity_idx").on(
      table.entityType,
      table.entityId,
    ),
  ],
);

export const disciplinaryNotificationJobsRelations = relations(
  disciplinaryNotificationJobs,
  ({ one }) => ({
    user: one(users, {
      fields: [disciplinaryNotificationJobs.userId],
      references: [users.id],
    }),
  }),
);

export const submissionStatusEnum = pgEnum("submission_status", [
  "pending_review",
  "approved",
  "rejected",
]);
export const participantProducts = pgTable("participant_products", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  participationId: integer("participation_id")
    .notNull()
    .references(() => reservationParticipants.id, {
      onDelete: "cascade",
    }),
  imageUrl: text("image_url").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  submissionStatus: submissionStatusEnum("submission_status")
    .default("pending_review")
    .notNull(),
  submissionFeedback: text("submission_feedback"),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const participantProductsRelations = relations(
  participantProducts,
  ({ one }) => ({
    user: one(users, {
      fields: [participantProducts.userId],
      references: [users.id],
    }),
    participation: one(reservationParticipants, {
      fields: [participantProducts.participationId],
      references: [reservationParticipants.id],
    }),
  }),
);

export const productImageUploadStatusEnum = pgEnum(
  "product_image_upload_status",
  ["pending", "active"],
);

export const productImages = pgTable(
  "product_images",
  {
    id: serial("id").primaryKey(),
    productId: integer("product_id").references(() => products.id, {
      onDelete: "cascade",
    }),
    uploadStatus: productImageUploadStatusEnum("upload_status")
      .default("pending")
      .notNull(),
    imageUrl: text("image_url").notNull(),
    /** Alt text: what a screen reader or a search engine reads for the photo. */
    description: text("description"),
    /** The first photo in `sortOrder` is the cover; the form keeps it in step. */
    isMain: boolean("is_main").default(false).notNull(),
    /** Gallery position, set by the admin. Ties (rows from before it) go by id. */
    sortOrder: integer("sort_order").default(0).notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (productImages) => [
    index("product_images_product_id_idx").on(productImages.productId),
  ],
);
export const productImagesRelations = relations(productImages, ({ one }) => ({
  product: one(products, {
    fields: [productImages.productId],
    references: [products.id],
  }),
}));

export const productContentSections = pgTable(
  "product_content_sections",
  {
    id: serial("id").primaryKey(),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    productVariantId: integer("product_variant_id"),
    title: text("title").notNull(),
    format: productContentSectionFormatEnum("format").notNull(),
    body: text("body"),
    items: jsonb("items").$type<string[]>(),
    displayContext: productContentSectionDisplayContextEnum("display_context")
      .default("all")
      .notNull(),
    isVisible: boolean("is_visible").default(true).notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("product_content_sections_product_id_idx").on(t.productId),
    index("product_content_sections_variant_id_idx").on(t.productVariantId),
    index("product_content_sections_product_sort_idx").on(
      t.productId,
      t.productVariantId,
      t.sortOrder,
    ),
    foreignKey({
      name: "product_content_sections_product_variant_product_fk",
      columns: [t.productVariantId, t.productId],
      foreignColumns: [productVariants.id, productVariants.productId],
    }).onDelete("cascade"),
  ],
);

export const productContentSectionsRelations = relations(
  productContentSections,
  ({ one }) => ({
    product: one(products, {
      fields: [productContentSections.productId],
      references: [products.id],
    }),
    variant: one(productVariants, {
      fields: [productContentSections.productVariantId],
      references: [productVariants.id],
    }),
  }),
);

export const rentalReturnLogs = pgTable(
  "rental_return_logs",
  {
    id: serial("id").primaryKey(),
    orderItemId: integer("order_item_id")
      .notNull()
      .references(() => orderItems.id, { onDelete: "restrict" }),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "restrict" }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    productVariantId: integer("product_variant_id"),
    quantityReturned: integer("quantity_returned").notNull(),
    conditionStatus: rentalReturnConditionEnum("condition_status").notNull(),
    notes: text("notes"),
    stockRestored: integer("stock_restored").notNull(),
    stockPool: productRentalStockModeEnum("stock_pool").notNull(),
    processedByUserId: integer("processed_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    previousReturnedQuantity: integer("previous_returned_quantity"),
    newReturnedQuantity: integer("new_returned_quantity"),
    productNameSnapshot: text("product_name_snapshot"),
    variantLabelSnapshot: text("variant_label_snapshot"),
    customerNameSnapshot: text("customer_name_snapshot"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("rental_return_logs_order_item_id_idx").on(t.orderItemId),
    index("rental_return_logs_order_id_idx").on(t.orderId),
    index("rental_return_logs_product_id_idx").on(t.productId),
    index("rental_return_logs_created_at_idx").on(t.createdAt),
    check(
      "rental_return_logs_quantity_positive",
      sql`${t.quantityReturned} > 0`,
    ),
    check(
      "rental_return_logs_stock_restored_non_negative",
      sql`${t.stockRestored} >= 0`,
    ),
    check(
      "rental_return_logs_stock_restored_lte_quantity",
      sql`${t.stockRestored} <= ${t.quantityReturned}`,
    ),
    foreignKey({
      name: "rental_return_logs_product_variant_product_fk",
      columns: [t.productVariantId, t.productId],
      foreignColumns: [productVariants.id, productVariants.productId],
    }).onDelete("restrict"),
  ],
);

export const rentalReturnLogsRelations = relations(
  rentalReturnLogs,
  ({ one }) => ({
    orderItem: one(orderItems, {
      fields: [rentalReturnLogs.orderItemId],
      references: [orderItems.id],
    }),
    order: one(orders, {
      fields: [rentalReturnLogs.orderId],
      references: [orders.id],
    }),
    product: one(products, {
      fields: [rentalReturnLogs.productId],
      references: [products.id],
    }),
    variant: one(productVariants, {
      fields: [rentalReturnLogs.productVariantId],
      references: [productVariants.id],
    }),
    processedBy: one(users, {
      fields: [rentalReturnLogs.processedByUserId],
      references: [users.id],
    }),
  }),
);

// Map Elements - signaling elements on festival maps (entrances, stages, etc.)
export const mapElementTypeEnum = pgEnum("map_element_type", [
  "entrance",
  "stage",
  "door",
  "bathroom",
  "label",
  "custom",
  "stairs",
]);
export const mapElementLabelPositionEnum = pgEnum(
  "map_element_label_position",
  ["left", "right", "top", "bottom"],
);
export const mapElements = pgTable(
  "map_elements",
  {
    id: serial("id").primaryKey(),
    type: mapElementTypeEnum("type").notNull(),
    label: text("label"),
    labelPosition: mapElementLabelPositionEnum("label_position")
      .notNull()
      .default("bottom"),
    labelFontSize: real("label_font_size").notNull().default(2),
    labelFontWeight: real("label_font_weight").notNull().default(500),
    showIcon: boolean("show_icon").notNull().default(true),
    positionLeft: real("position_left").notNull().default(0),
    positionTop: real("position_top").notNull().default(0),
    width: real("width").notNull().default(8),
    height: real("height").notNull().default(8),
    rotation: real("rotation").notNull().default(0),
    festivalSectorId: integer("festival_sector_id")
      .notNull()
      .references(() => festivalSectors.id, { onDelete: "cascade" }),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (mapElements) => [
    index("map_elements_sector_idx").on(mapElements.festivalSectorId),
  ],
);
export const mapElementsRelations = relations(mapElements, ({ one }) => ({
  festivalSector: one(festivalSectors, {
    fields: [mapElements.festivalSectorId],
    references: [festivalSectors.id],
  }),
}));

// Map Templates - for reusable festival map layouts
export const mapTemplates = pgTable("map_templates", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  templateData: jsonb("template_data").notNull(),
  createdByUserId: integer("created_by_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  createdFromFestivalId: integer("created_from_festival_id").references(
    () => festivals.id,
    { onDelete: "set null" },
  ),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const mapTemplatesRelations = relations(mapTemplates, ({ one }) => ({
  createdBy: one(users, {
    fields: [mapTemplates.createdByUserId],
    references: [users.id],
  }),
  createdFromFestival: one(festivals, {
    fields: [mapTemplates.createdFromFestivalId],
    references: [festivals.id],
  }),
}));

/**
 * Who may redeem a discount code. Stored rather than inferred from whether
 * `discount_code_users` has rows: deleting the last assigned account must
 * leave the code usable by nobody, not turn it into a public one.
 */
export const discountCodeAudienceEnum = pgEnum("discount_code_audience", [
  "everyone",
  "selected_users",
]);

export const discountCodes = pgTable("discount_codes", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  discountUnit: discountUnitEnum("discount_unit")
    .default("percentage")
    .notNull(),
  discountValue: money("discount_value").notNull(),
  maxUses: integer("max_uses"),
  currentUses: integer("current_uses").default(0).notNull(),
  festivalId: integer("festival_id").references(() => festivals.id, {
    onDelete: "set null",
  }),
  audience: discountCodeAudienceEnum("audience").default("everyone").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const discountCodesRelations = relations(
  discountCodes,
  ({ one, many }) => ({
    festival: one(festivals, {
      fields: [discountCodes.festivalId],
      references: [festivals.id],
    }),
    users: many(discountCodeUsers),
    invoices: many(invoices),
  }),
);

/** The accounts a `selected_users` discount code is reserved for. */
export const discountCodeUsers = pgTable(
  "discount_code_users",
  {
    id: serial("id").primaryKey(),
    discountCodeId: integer("discount_code_id")
      .notNull()
      .references(() => discountCodes.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    unique("discount_code_users_code_user_unique").on(
      t.discountCodeId,
      t.userId,
    ),
    index("discount_code_users_user_idx").on(t.userId),
  ],
);
export const discountCodeUsersRelations = relations(
  discountCodeUsers,
  ({ one }) => ({
    discountCode: one(discountCodes, {
      fields: [discountCodeUsers.discountCodeId],
      references: [discountCodes.id],
    }),
    user: one(users, {
      fields: [discountCodeUsers.userId],
      references: [users.id],
    }),
  }),
);

export const liveActs = pgTable("live_acts", {
  id: serial("id").primaryKey(),
  actName: text("act_name").notNull(),
  category: liveActCategoryEnum("category").notNull(),
  description: text("description"),
  resourceLink: text("resource_link"),
  socialLinks: jsonb("social_links").$type<string[]>().default([]),
  contactName: text("contact_name").notNull(),
  contactEmail: text("contact_email").notNull(),
  contactPhone: text("contact_phone").notNull(),
  /** What the activity is when the category is `other`. */
  otherType: text("other_type"),
  /** Workshops only: how many people can take part at once. */
  workshopCapacity: integer("workshop_capacity"),
  /** Talks, workshops and other activities: what they need on site. */
  spaceNeeds: text("space_needs"),
  /** Workshops only: the course or program the workshop introduces. */
  relatedOffer: text("related_offer"),
  /** Workshops only: when the applicant accepted it has no cost to participants. */
  noCostAcknowledgedAt: timestamp("no_cost_acknowledged_at"),
  status: liveActStatusEnum("status").default("pending").notNull(),
  adminNotes: text("admin_notes"),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const featureFlagVisibilityEnum = pgEnum("feature_flag_visibility", [
  /** Nobody sees the feature, not even admins. */
  "hidden",
  /** Admins and festival admins see it in every environment; the public does not. */
  "admin_only",
  /** Everyone sees it. */
  "public",
]);

/**
 * Runtime visibility for features that ship before they launch.
 *
 * Rows are keyed by the code-owned registry in `app/lib/feature_flags/registry.ts`
 * and created on first read, so adding a flag never needs a data migration.
 * A key with no registry entry is ignored, which makes deleting a flag safe.
 *
 * Environment isolation comes from database topology, not from a column: local
 * development, the shared preview/staging database, and production each hold
 * their own rows.
 */
export const featureFlags = pgTable("feature_flags", {
  id: serial("id").primaryKey(),
  key: text("key").notNull().unique(),
  visibility: featureFlagVisibilityEnum("visibility")
    .default("hidden")
    .notNull(),
  updatedByUserId: integer("updated_by_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const featureFlagsRelations = relations(
  featureFlags,
  ({ one, many }) => ({
    updatedBy: one(users, {
      fields: [featureFlags.updatedByUserId],
      references: [users.id],
    }),
    userTargets: many(featureFlagUserTargets),
  }),
);

/**
 * Per-user targeting: these users see the feature regardless of the flag's
 * visibility, including while it is `hidden`. Used for testers and closed betas.
 *
 * Allowlist only — there is no deny list, so a target can never take access away
 * from someone the visibility already grants it to.
 */
export const featureFlagUserTargets = pgTable(
  "feature_flag_user_targets",
  {
    id: serial("id").primaryKey(),
    flagId: integer("flag_id")
      .notNull()
      .references(() => featureFlags.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Why this person was added — "QA", "beta tester", a ticket reference. */
    note: text("note"),
    createdByUserId: integer("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    unique().on(t.flagId, t.userId),
    index("feature_flag_user_targets_user_id_idx").on(t.userId),
  ],
);
export const featureFlagUserTargetsRelations = relations(
  featureFlagUserTargets,
  ({ one }) => ({
    flag: one(featureFlags, {
      fields: [featureFlagUserTargets.flagId],
      references: [featureFlags.id],
    }),
    user: one(users, {
      fields: [featureFlagUserTargets.userId],
      references: [users.id],
    }),
    createdBy: one(users, {
      fields: [featureFlagUserTargets.createdByUserId],
      references: [users.id],
    }),
  }),
);

/** Fixed-window counters for server actions that need abuse protection. */
export const actionRateLimits = pgTable(
  "action_rate_limits",
  {
    key: text("key").primaryKey(),
    windowStartedAt: timestamp("window_started_at").notNull(),
    requestCount: integer("request_count").notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    index("action_rate_limits_updated_idx").on(t.updatedAt),
    check("action_rate_limits_count_positive", sql`${t.requestCount} > 0`),
  ],
);

/* -------------------------------------------------------------------------- */
/* Bulk email: who a mailing must skip                                         */
/* See docs/email-unsubscribe-and-bounces.md.                                  */
/* -------------------------------------------------------------------------- */

/**
 * Why an address gets no bulk mail at all: it bounced for good, or its owner
 * reported one of our emails as spam. Both arrive from Resend's webhook.
 */
export const emailSuppressionReasonEnum = pgEnum("email_suppression_reason", [
  "bounce",
  "complaint",
]);

/** Kinds of bulk mail a person can stop receiving one at a time. */
export const emailTopicEnum = pgEnum("email_topic", [
  /** Visitors invited to get their ticket when acreditación opens. */
  "visitor_invitations",
  /** Participants told a festival they can join is open. */
  "participant_invitations",
  /**
   * Every kind of bulk mail, including topics added later: for someone who
   * asked to stop all of it, set by an admin.
   */
  "all",
  /** Comunicados: announcements admins write to participants (phase 3). */
  "announcements",
  /**
   * "Novedades": comunicados to visitors and guest merch buyers, people
   * without a Glitter account.
   */
  "news",
]);

/**
 * Addresses no bulk mailing may reach. Keyed by the normalized address, not a
 * visitor or user, so it holds across both tables, case variants of the same
 * address, and deleted profiles.
 */
export const emailSuppressions = pgTable(
  "email_suppressions",
  {
    id: serial("id").primaryKey(),
    /** `lower(trim(address))`. */
    emailKey: text("email_key").notNull(),
    reason: emailSuppressionReasonEnum("reason").notNull(),
    /** The Resend email that bounced or was reported, when known. */
    resendEmailId: text("resend_email_id"),
    /** What the receiving server answered, for a bounce. */
    detail: text("detail"),
    /**
     * When Resend created the newest event applied to this row. Webhooks can
     * repeat and arrive out of order; an older event never overrides it.
     */
    lastEventAt: timestamp("last_event_at"),
    /**
     * Resend lifted the suppression: the address may be mailed again. The row
     * stays, so a late copy of the event that suppressed it is recognised
     * as older and ignored.
     */
    liftedAt: timestamp("lifted_at"),
    /** The admin who unblocked it; null when Resend lifted it. */
    liftedByUserId: integer("lifted_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("email_suppressions_email_key_unique").on(t.emailKey),
    check(
      "email_suppressions_email_key_normalized",
      sql`${t.emailKey} = lower(trim(${t.emailKey})) and ${t.emailKey} <> ''`,
    ),
  ],
);

/** People who asked to stop receiving one topic of bulk mail. */
export const emailUnsubscribes = pgTable(
  "email_unsubscribes",
  {
    id: serial("id").primaryKey(),
    /** `lower(trim(address))`. */
    emailKey: text("email_key").notNull(),
    topic: emailTopicEnum("topic").notNull(),
    /** The admin who added it for them; null when they did it themselves. */
    createdByUserId: integer("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("email_unsubscribes_email_key_topic_unique").on(
      t.emailKey,
      t.topic,
    ),
    check(
      "email_unsubscribes_email_key_normalized",
      sql`${t.emailKey} = lower(trim(${t.emailKey})) and ${t.emailKey} <> ''`,
    ),
  ],
);

/* -------------------------------------------------------------------------- */
/* Paid programs and sessions                                                  */
/* See docs/ARCHITECTURE-paid-programs-and-sessions.md §6.                     */
/* Deliberately independent of festivalType, sectors, stands, reservations,    */
/* festival activities, store products, and the visitor `tickets` table. The   */
/* only links into an existing domain are the optional `programs.festivalId`   */
/* and, for a standalone session only, `program_sessions.festivalId`.          */
/* -------------------------------------------------------------------------- */

/** Editorial publication state, for both programs and their sessions. */
export const programStatusEnum = pgEnum("program_status", [
  "draft",
  "published",
]);

export const sessionTypeEnum = pgEnum("session_type", ["talk", "workshop"]);

/** Aligned with `marketingBannerAudienceEnum` vocabulary. */
export const sessionAudienceEnum = pgEnum("session_audience", [
  "all",
  "participants_only",
  "public_only",
]);

export const sessionSkillLevelEnum = pgEnum("session_skill_level", [
  "beginner",
  "intermediate",
  "advanced",
]);

/**
 * Operational state of one scheduled occurrence. Sales state is derived from the
 * sales window rather than stored, and `rescheduled` is a flag (`rescheduledAt`)
 * rather than a status, so a rescheduled occurrence keeps selling.
 */
export const occurrenceLifecycleStatusEnum = pgEnum(
  "occurrence_lifecycle_status",
  ["scheduled", "completed", "cancelled"],
);

/**
 * How a participant discount is expressed. `percent` takes a share off the
 * public price; `fixed` takes a flat amount off it, clamped at zero.
 */
export const participantDiscountTypeEnum = pgEnum("participant_discount_type", [
  "percent",
  "fixed",
]);

export const programPromoCodeEventTypeEnum = pgEnum(
  "program_promo_code_event_type",
  ["created", "updated", "activated", "deactivated"],
);

/** A reusable place. Resolution is occurrence → session → program. */
export const venues = pgTable("venues", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  address: text("address"),
  locationLabel: text("location_label"),
  locationUrl: text("location_url"),
  isActive: boolean("is_active").default(true).notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

/**
 * Singleton defaults for the programs domain, following the `storeSettings`
 * precedent. The row is created on first read, so no seed migration is needed.
 */
export const programSettings = pgTable(
  "program_settings",
  {
    id: serial("id").primaryKey(),
    key: text("key").notNull().unique(),
    defaultParticipantDiscountType: participantDiscountTypeEnum(
      "default_participant_discount_type",
    )
      .default("percent")
      .notNull(),
    /** Percentage points when the type is `percent`, Bs when it is `fixed`. */
    defaultParticipantDiscountValue: numeric(
      "default_participant_discount_value",
      { precision: 10, scale: 2, mode: "number" },
    )
      .default(0)
      .notNull(),
    defaultHoldMinutes: integer("default_hold_minutes").default(20).notNull(),
    defaultOccurrenceCapacity: integer("default_occurrence_capacity")
      .default(20)
      .notNull(),
    defaultWaitlistInvitationWindowMinutes: integer(
      "default_waitlist_invitation_window_minutes",
    )
      .default(1440)
      .notNull(),
    attendeeCancellationCutoffHours: integer(
      "attendee_cancellation_cutoff_hours",
    )
      .default(48)
      .notNull(),
    bankQrImageUrl: text("bank_qr_image_url"),
    noRefundPolicyVersion: text("no_refund_policy_version")
      .default("v1")
      .notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    check(
      "program_settings_positive_durations",
      sql`${t.defaultHoldMinutes} > 0
        AND ${t.defaultOccurrenceCapacity} > 0
        AND ${t.defaultWaitlistInvitationWindowMinutes} > 0
        AND ${t.attendeeCancellationCutoffHours} > 0`,
    ),
    check(
      "program_settings_discount_range",
      sql`${t.defaultParticipantDiscountValue} >= 0
        AND (${t.defaultParticipantDiscountType} <> 'percent'
             OR ${t.defaultParticipantDiscountValue} <= 100)`,
    ),
  ],
);

/**
 * A thematic grouping of sessions. The festival link is optional: a program may
 * exist with no festival at all, and the link adds context, never dependency.
 */
export const programs = pgTable(
  "programs",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    summary: text("summary"),
    description: text("description"),
    bannerUrl: text("banner_url"),
    thumbnailUrl: text("thumbnail_url"),
    startDate: timestamp("start_date"),
    endDate: timestamp("end_date"),
    status: programStatusEnum("status").default("draft").notNull(),
    festivalId: integer("festival_id").references(() => festivals.id, {
      onDelete: "set null",
    }),
    defaultVenueId: integer("default_venue_id").references(() => venues.id, {
      onDelete: "restrict",
    }),
    /**
     * Overrides the global default. Both columns move together: null means
     * "inherit", and a set pair means "this program discounts like so".
     */
    participantDiscountType: participantDiscountTypeEnum(
      "participant_discount_type",
    ),
    participantDiscountValue: numeric("participant_discount_value", {
      precision: 10,
      scale: 2,
      mode: "number",
    }),
    waitlistInvitationWindowMinutes: integer(
      "waitlist_invitation_window_minutes",
    ),
    holdMinutes: integer("hold_minutes"),
    publishedAt: timestamp("published_at"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("programs_status_idx").on(t.status),
    index("programs_festival_id_idx").on(t.festivalId),
    check(
      "programs_date_range_valid",
      sql`${t.endDate} IS NULL OR ${t.startDate} IS NULL OR ${t.endDate} >= ${t.startDate}`,
    ),
    check(
      "programs_discount_pair_complete",
      sql`(${t.participantDiscountType} IS NULL AND ${t.participantDiscountValue} IS NULL)
        OR (${t.participantDiscountType} IS NOT NULL AND ${t.participantDiscountValue} IS NOT NULL)`,
    ),
    check(
      "programs_discount_range",
      sql`${t.participantDiscountValue} IS NULL
        OR (${t.participantDiscountValue} >= 0
            AND (${t.participantDiscountType} <> 'percent'
                 OR ${t.participantDiscountValue} <= 100))`,
    ),
    check(
      "programs_positive_overrides",
      sql`(${t.waitlistInvitationWindowMinutes} IS NULL OR ${t.waitlistInvitationWindowMinutes} > 0)
        AND (${t.holdMinutes} IS NULL OR ${t.holdMinutes} > 0)`,
    ),
  ],
);
export const programsRelations = relations(programs, ({ one, many }) => ({
  festival: one(festivals, {
    fields: [programs.festivalId],
    references: [festivals.id],
  }),
  defaultVenue: one(venues, {
    fields: [programs.defaultVenueId],
    references: [venues.id],
  }),
  sessions: many(programSessions),
  promoCodes: many(programPromoCodes),
}));

/**
 * A referral campaign code for one program. The partner is deliberately free
 * text: an influencer or artist does not need a Glitter account or speaker
 * profile. Financial history lives in immutable redemption snapshots below.
 */
export const programPromoCodes = pgTable(
  "program_promo_codes",
  {
    id: serial("id").primaryKey(),
    programId: integer("program_id")
      .notNull()
      .references(() => programs.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    partnerName: text("partner_name").notNull(),
    discountPercent: integer("discount_percent").notNull(),
    startsAt: timestamp("starts_at"),
    expiresAt: timestamp("expires_at"),
    maxUses: integer("max_uses"),
    isActive: boolean("is_active").default(false).notNull(),
    internalNotes: text("internal_notes"),
    createdByUserId: integer("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("program_promo_codes_program_code_unique").on(
      t.programId,
      sql`lower(${t.code})`,
    ),
    index("program_promo_codes_program_active_idx").on(t.programId, t.isActive),
    check(
      "program_promo_codes_nonblank",
      sql`length(trim(${t.code})) > 0 AND length(trim(${t.partnerName})) > 0`,
    ),
    check(
      "program_promo_codes_percent_range",
      sql`${t.discountPercent} BETWEEN 1 AND 100`,
    ),
    check(
      "program_promo_codes_date_range",
      sql`${t.expiresAt} IS NULL OR ${t.startsAt} IS NULL OR ${t.expiresAt} >= ${t.startsAt}`,
    ),
    check(
      "program_promo_codes_max_uses_positive",
      sql`${t.maxUses} IS NULL OR ${t.maxUses} > 0`,
    ),
  ],
);

export const programPromoCodesRelations = relations(
  programPromoCodes,
  ({ one, many }) => ({
    program: one(programs, {
      fields: [programPromoCodes.programId],
      references: [programs.id],
    }),
    createdBy: one(users, {
      fields: [programPromoCodes.createdByUserId],
      references: [users.id],
    }),
    redemptions: many(programPromoCodeRedemptions),
    events: many(programPromoCodeEvents),
  }),
);

/** Insert-only audit history for financial campaign administration. */
export const programPromoCodeEvents = pgTable(
  "program_promo_code_events",
  {
    id: serial("id").primaryKey(),
    promoCodeId: integer("promo_code_id")
      .notNull()
      .references(() => programPromoCodes.id, { onDelete: "cascade" }),
    actorUserId: integer("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    eventType: programPromoCodeEventTypeEnum("event_type").notNull(),
    changes: jsonb("changes"),
    reason: text("reason"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("program_promo_code_events_code_created_idx").on(
      t.promoCodeId,
      t.createdAt,
    ),
  ],
);

export const programPromoCodeEventsRelations = relations(
  programPromoCodeEvents,
  ({ one }) => ({
    promoCode: one(programPromoCodes, {
      fields: [programPromoCodeEvents.promoCodeId],
      references: [programPromoCodes.id],
    }),
    actor: one(users, {
      fields: [programPromoCodeEvents.actorUserId],
      references: [users.id],
    }),
  }),
);

/**
 * Purchasable content: what the session is about, who gives it, what it costs.
 * Carries no schedule and no inventory — those belong to its occurrences.
 */
export const programSessions = pgTable(
  "program_sessions",
  {
    id: serial("id").primaryKey(),
    /**
     * Null for a standalone session: a talk or workshop launched on its own,
     * with no program around it. Its URL is `/programs/sessions/{slug}` and
     * every program-level setting falls back to `program_settings`.
     */
    programId: integer("program_id").references(() => programs.id, {
      onDelete: "cascade",
    }),
    /**
     * Festival context for a standalone session. A program session takes it
     * from `programs.festivalId` instead, so there is only ever one source.
     */
    festivalId: integer("festival_id").references(() => festivals.id, {
      onDelete: "set null",
    }),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    type: sessionTypeEnum("type").notNull(),
    topic: text("topic"),
    description: text("description"),
    /** Array of strings; the "what you'll take away" bullets. */
    learningOutcomes: jsonb("learning_outcomes").$type<string[]>().default([]),
    skillLevel: sessionSkillLevelEnum("skill_level"),
    imageUrl: text("image_url"),
    audience: sessionAudienceEnum("audience").default("all").notNull(),
    publicPrice: numeric("public_price", {
      precision: 10,
      scale: 2,
      mode: "number",
    })
      .default(0)
      .notNull(),
    /** Explicit override of the participant discount rule. */
    participantPrice: numeric("participant_price", {
      precision: 10,
      scale: 2,
      mode: "number",
    }),
    status: programStatusEnum("status").default("draft").notNull(),
    publishedAt: timestamp("published_at"),
    venueId: integer("venue_id").references(() => venues.id, {
      onDelete: "restrict",
    }),
    displayOrder: integer("display_order").default(0).notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    unique().on(t.programId, t.slug),
    // Postgres treats nulls as distinct, so the constraint above leaves
    // standalone slugs unchecked; they share one URL namespace.
    uniqueIndex("program_sessions_standalone_slug_unique")
      .on(t.slug)
      .where(sql`${t.programId} IS NULL`),
    index("program_sessions_program_id_status_idx").on(t.programId, t.status),
    index("program_sessions_festival_id_idx").on(t.festivalId),
    check(
      "program_sessions_festival_only_when_standalone",
      sql`${t.programId} IS NULL OR ${t.festivalId} IS NULL`,
    ),
    check("program_sessions_public_price_positive", sql`${t.publicPrice} >= 0`),
    check(
      "program_sessions_participant_price_valid",
      sql`${t.participantPrice} IS NULL
        OR (${t.participantPrice} >= 0 AND ${t.participantPrice} <= ${t.publicPrice})`,
    ),
  ],
);
export const programSessionsRelations = relations(
  programSessions,
  ({ one, many }) => ({
    program: one(programs, {
      fields: [programSessions.programId],
      references: [programs.id],
    }),
    festival: one(festivals, {
      fields: [programSessions.festivalId],
      references: [festivals.id],
    }),
    venue: one(venues, {
      fields: [programSessions.venueId],
      references: [venues.id],
    }),
    occurrences: many(sessionOccurrences),
    sessionSpeakers: many(sessionSpeakers),
  }),
);

/**
 * One scheduled instance of a session: its time, place, capacity, sales window,
 * and inventory. A repeat group created for demand is a separate occurrence and
 * shares no inventory with the original.
 */
export const sessionOccurrences = pgTable(
  "session_occurrences",
  {
    id: serial("id").primaryKey(),
    sessionId: integer("session_id")
      .notNull()
      .references(() => programSessions.id, { onDelete: "cascade" }),
    startsAt: timestamp("starts_at").notNull(),
    endsAt: timestamp("ends_at").notNull(),
    venueId: integer("venue_id").references(() => venues.id, {
      onDelete: "restrict",
    }),
    room: text("room"),
    capacity: integer("capacity").default(20).notNull(),
    salesStartAt: timestamp("sales_start_at"),
    salesEndAt: timestamp("sales_end_at"),
    /** Manual close, independent of the window. */
    salesClosedAt: timestamp("sales_closed_at"),
    lifecycleStatus: occurrenceLifecycleStatusEnum("lifecycle_status")
      .default("scheduled")
      .notNull(),
    cancelledAt: timestamp("cancelled_at"),
    cancelledReason: text("cancelled_reason"),
    completedAt: timestamp("completed_at"),
    /** Last reschedule; drives the badge and the refund-request right. */
    rescheduledAt: timestamp("rescheduled_at"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    // Target for the composite foreign key on `session_purchase_lines`, which
    // is what keeps a line's denormalized `sessionId` agreeing with the session
    // its occurrence actually belongs to.
    unique("session_occurrences_id_session_id_unique").on(t.id, t.sessionId),
    index("session_occurrences_session_id_starts_at_idx").on(
      t.sessionId,
      t.startsAt,
    ),
    index("session_occurrences_lifecycle_starts_at_idx").on(
      t.lifecycleStatus,
      t.startsAt,
    ),
    check(
      "session_occurrences_time_range_valid",
      sql`${t.endsAt} > ${t.startsAt}`,
    ),
    check("session_occurrences_capacity_positive", sql`${t.capacity} > 0`),
    check(
      "session_occurrences_sales_window_valid",
      sql`${t.salesEndAt} IS NULL OR ${t.salesStartAt} IS NULL OR ${t.salesEndAt} >= ${t.salesStartAt}`,
    ),
    check(
      "session_occurrences_cancelled_consistent",
      sql`${t.lifecycleStatus} <> 'cancelled' OR ${t.cancelledAt} IS NOT NULL`,
    ),
    check(
      "session_occurrences_completed_consistent",
      sql`${t.lifecycleStatus} <> 'completed' OR ${t.completedAt} IS NOT NULL`,
    ),
  ],
);
export const sessionOccurrencesRelations = relations(
  sessionOccurrences,
  ({ one, many }) => ({
    session: one(programSessions, {
      fields: [sessionOccurrences.sessionId],
      references: [programSessions.id],
    }),
    venue: one(venues, {
      fields: [sessionOccurrences.venueId],
      references: [venues.id],
    }),
    scheduleChanges: many(sessionOccurrenceScheduleChanges),
  }),
);

/**
 * A speaker or facilitator. Admin-maintained and account-free: a speaker never
 * needs a Glitter profile.
 */
export const speakers = pgTable("speakers", {
  id: serial("id").primaryKey(),
  publicName: text("public_name").notNull(),
  occupation: text("occupation"),
  imageUrl: text("image_url"),
  bio: text("bio"),
  /** Array of `{ label, url }`. */
  links: jsonb("links").$type<{ label: string; url: string }[]>().default([]),
  isActive: boolean("is_active").default(true).notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const speakersRelations = relations(speakers, ({ many }) => ({
  sessionSpeakers: many(sessionSpeakers),
}));

/**
 * `ON DELETE RESTRICT` on the speaker keeps published history intact; retiring
 * a speaker uses `speakers.isActive` instead of deletion.
 */
export const sessionSpeakers = pgTable(
  "session_speakers",
  {
    id: serial("id").primaryKey(),
    sessionId: integer("session_id")
      .notNull()
      .references(() => programSessions.id, { onDelete: "cascade" }),
    speakerId: integer("speaker_id")
      .notNull()
      .references(() => speakers.id, { onDelete: "restrict" }),
    /** Display label, e.g. "Facilitadora". */
    role: text("role"),
    displayOrder: integer("display_order").default(0).notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [unique().on(t.sessionId, t.speakerId)],
);
export const sessionSpeakersRelations = relations(
  sessionSpeakers,
  ({ one }) => ({
    session: one(programSessions, {
      fields: [sessionSpeakers.sessionId],
      references: [programSessions.id],
    }),
    speaker: one(speakers, {
      fields: [sessionSpeakers.speakerId],
      references: [speakers.id],
    }),
  }),
);

/**
 * Immutable reschedule history. Insert-only: rescheduling updates the
 * occurrence in place and appends a row here, so tickets pointing at the
 * occurrence stay valid with no mutation.
 */
export const sessionOccurrenceScheduleChanges = pgTable(
  "session_occurrence_schedule_changes",
  {
    id: serial("id").primaryKey(),
    occurrenceId: integer("occurrence_id")
      .notNull()
      .references(() => sessionOccurrences.id, { onDelete: "cascade" }),
    fromStartsAt: timestamp("from_starts_at").notNull(),
    fromEndsAt: timestamp("from_ends_at").notNull(),
    toStartsAt: timestamp("to_starts_at").notNull(),
    toEndsAt: timestamp("to_ends_at").notNull(),
    fromVenueId: integer("from_venue_id").references(() => venues.id, {
      onDelete: "set null",
    }),
    toVenueId: integer("to_venue_id").references(() => venues.id, {
      onDelete: "set null",
    }),
    fromRoom: text("from_room"),
    toRoom: text("to_room"),
    reason: text("reason").notNull(),
    actorUserId: integer("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("session_occurrence_schedule_changes_occurrence_idx").on(
      t.occurrenceId,
      t.createdAt,
    ),
  ],
);
export const sessionOccurrenceScheduleChangesRelations = relations(
  sessionOccurrenceScheduleChanges,
  ({ one }) => ({
    occurrence: one(sessionOccurrences, {
      fields: [sessionOccurrenceScheduleChanges.occurrenceId],
      references: [sessionOccurrences.id],
    }),
    actor: one(users, {
      fields: [sessionOccurrenceScheduleChanges.actorUserId],
      references: [users.id],
    }),
  }),
);

/* --- Purchases, tickets, attendance (Phase 2 onward) ---------------------- */

export const sessionPurchaseStatusEnum = pgEnum("session_purchase_status", [
  "pending_upload",
  "under_verification",
  "changes_requested",
  "approved",
  "rejected",
  "expired",
  "cancelled",
]);

export const sessionPurchasePaymentModeEnum = pgEnum(
  "session_purchase_payment_mode",
  ["bank_qr", "free"],
);

/** Also used as the price basis on a line. */
export const participantEligibilityEnum = pgEnum("participant_eligibility", [
  "active_participant",
  "public",
]);

export const purchaseLineSourceEnum = pgEnum("purchase_line_source", [
  "individual_session",
  "pass_session",
]);

export const purchaseActorTypeEnum = pgEnum("purchase_actor_type", [
  "buyer",
  "admin",
  "system",
]);

export const sessionPurchaseEventTypeEnum = pgEnum(
  "session_purchase_event_type",
  [
    "created",
    "voucher_uploaded",
    "voucher_replaced",
    "changes_requested",
    "approved",
    "rejected",
    "cancelled_by_buyer",
    "cancelled_by_admin",
    "expired",
    "ticket_issued",
    "ticket_cancelled",
    "adjusted",
    "link_resent",
    "emails_resent",
    "refund_requested",
    "refund_resolved",
    "upgrade_initiated",
    "upgrade_completed",
  ],
);

export const sessionTicketStatusEnum = pgEnum("session_ticket_status", [
  "valid",
  "cancelled",
]);

export const attendanceMethodEnum = pgEnum("attendance_method", [
  "qr_scan",
  "manual_code",
]);

export const waitlistEntryStatusEnum = pgEnum("waitlist_entry_status", [
  "waiting",
  "invited",
  "converted",
  "removed",
]);

export const waitlistInvitationStatusEnum = pgEnum(
  "waitlist_invitation_status",
  ["sent", "converted", "expired", "revoked"],
);

/**
 * One checkout by one buyer: one total, one secure link, one or more lines.
 *
 * Pass, upgrade, and waitlist columns arrive with their own phases — they would
 * need foreign keys to tables that do not exist yet.
 */
export const sessionPurchases = pgTable(
  "session_purchases",
  {
    id: serial("id").primaryKey(),
    /**
     * Null when the purchase is for standalone sessions. Checkout keeps one
     * value per purchase: a cart never mixes a program with standalone
     * sessions, or two programs.
     */
    programId: integer("program_id").references(() => programs.id, {
      onDelete: "restrict",
    }),
    /**
     * `restrict`, not `set null`: a purchase is financial history, and nulling
     * the buyer would leave a row with no identity at all — which the identity
     * check below now correctly rejects. Deleting a buyer who has purchases has
     * to be handled deliberately rather than silently orphaning them.
     */
    userId: integer("user_id").references(() => users.id, {
      onDelete: "restrict",
    }),
    guestName: text("guest_name"),
    guestEmail: text("guest_email"),
    guestPhone: text("guest_phone"),
    /**
     * Demographics for attendees with no account, matching what visitor
     * registration collects. A signed-in buyer already has these on their
     * profile, so these stay null for them.
     *
     * Deliberately outside the identity check: they are analytics, not
     * identity, and keeping them out means anonymization can null them
     * outright instead of inventing a placeholder birthdate. Presence for
     * guests is enforced in the registration action.
     */
    guestGender: genderEnum("guest_gender"),
    guestBirthdate: date("guest_birthdate"),
    /**
     * SHA-256 of the access token, never the token itself. The raw value is
     * returned once, to the buyer, in their link and email; a database dump or
     * a leaked log therefore yields nothing usable. Lookups hash the presented
     * token and match on the digest.
     */
    accessTokenHash: text("access_token_hash").notNull().unique(),
    accessTokenRevokedAt: timestamp("access_token_revoked_at"),
    status: sessionPurchaseStatusEnum("status")
      .default("pending_upload")
      .notNull(),
    paymentMode: sessionPurchasePaymentModeEnum("payment_mode").notNull(),
    buyerEligibility: participantEligibilityEnum("buyer_eligibility").notNull(),
    eligibilityEvaluatedAt: timestamp("eligibility_evaluated_at").notNull(),
    eligibilitySnapshot: jsonb("eligibility_snapshot").notNull(),
    /** Sum of purchase-line public base prices before any discount. */
    subtotalAmount: numeric("subtotal_amount", {
      precision: 10,
      scale: 2,
      mode: "number",
    }).notNull(),
    totalAmount: numeric("total_amount", {
      precision: 10,
      scale: 2,
      mode: "number",
    }).notNull(),
    holdExpiresAt: timestamp("hold_expires_at"),
    voucherSubmittedAt: timestamp("voucher_submitted_at"),
    approvedAt: timestamp("approved_at"),
    rejectedAt: timestamp("rejected_at"),
    expiredAt: timestamp("expired_at"),
    cancelledAt: timestamp("cancelled_at"),
    noRefundPolicyVersion: text("no_refund_policy_version").notNull(),
    noRefundPolicyAcceptedAt: timestamp(
      "no_refund_policy_accepted_at",
    ).notNull(),
    /** Client-supplied; a retried submit returns the existing purchase. */
    idempotencyKey: text("idempotency_key").notNull().unique(),

    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("session_purchases_status_hold_expires_idx").on(
      t.status,
      t.holdExpiresAt,
    ),
    index("session_purchases_user_created_idx").on(t.userId, t.createdAt),
    index("session_purchases_program_status_idx").on(t.programId, t.status),
    /**
     * Every conjunct is explicitly two-valued. Written with bare
     * `length(trim(col)) > 0`, a row with no identity at all evaluates to
     * `unknown` rather than false — and a CHECK accepts `unknown`, so the
     * constraint would have let identity-less purchases straight through.
     */
    check(
      "session_purchases_identity_check",
      sql`(
        (${t.userId} IS NOT NULL AND ${t.guestName} IS NULL AND ${t.guestEmail} IS NULL AND ${t.guestPhone} IS NULL)
        OR
        (${t.userId} IS NULL
         AND ${t.guestName} IS NOT NULL AND length(trim(${t.guestName})) > 0
         AND ${t.guestEmail} IS NOT NULL AND length(trim(${t.guestEmail})) > 0
         AND ${t.guestPhone} IS NOT NULL AND length(trim(${t.guestPhone})) > 0)
      )`,
    ),
    check(
      "session_purchases_amounts_valid",
      sql`${t.subtotalAmount} >= 0 AND ${t.totalAmount} >= 0 AND ${t.totalAmount} <= ${t.subtotalAmount}`,
    ),
    check(
      "session_purchases_free_has_no_hold",
      sql`${t.paymentMode} <> 'free' OR (${t.totalAmount} = 0 AND ${t.holdExpiresAt} IS NULL)`,
    ),
    check(
      "session_purchases_paid_has_hold",
      sql`${t.paymentMode} <> 'bank_qr' OR ${t.holdExpiresAt} IS NOT NULL`,
    ),
    check(
      "session_purchases_terminal_timestamps",
      sql`(${t.status} <> 'approved' OR ${t.approvedAt} IS NOT NULL)
        AND (${t.status} <> 'rejected' OR ${t.rejectedAt} IS NOT NULL)
        AND (${t.status} <> 'expired' OR ${t.expiredAt} IS NOT NULL)
        AND (${t.status} <> 'cancelled' OR ${t.cancelledAt} IS NOT NULL)`,
    ),
  ],
);
export const sessionPurchasesRelations = relations(
  sessionPurchases,
  ({ one, many }) => ({
    program: one(programs, {
      fields: [sessionPurchases.programId],
      references: [programs.id],
    }),
    buyer: one(users, {
      fields: [sessionPurchases.userId],
      references: [users.id],
    }),
    lines: many(sessionPurchaseLines),
    events: many(sessionPurchaseEvents),
    vouchers: many(sessionPurchaseVouchers),
    promoRedemption: one(programPromoCodeRedemptions),
  }),
);

/** One seat in one occurrence, with the price that applied to it. */
export const sessionPurchaseLines = pgTable(
  "session_purchase_lines",
  {
    id: serial("id").primaryKey(),
    purchaseId: integer("purchase_id")
      .notNull()
      .references(() => sessionPurchases.id, { onDelete: "cascade" }),
    // Both ids are constrained together by the composite key below, so neither
    // carries its own single-column reference.
    occurrenceId: integer("occurrence_id").notNull(),
    sessionId: integer("session_id").notNull(),
    source: purchaseLineSourceEnum("source")
      .default("individual_session")
      .notNull(),
    unitPrice: numeric("unit_price", {
      precision: 10,
      scale: 2,
      mode: "number",
    }).notNull(),
    /** Public price before participant or promo discounts. */
    basePrice: numeric("base_price", {
      precision: 10,
      scale: 2,
      mode: "number",
    }).notNull(),
    /** Public/participant price shown before an optional promo code. */
    existingPrice: numeric("existing_price", {
      precision: 10,
      scale: 2,
      mode: "number",
    }).notNull(),
    /** Total reduction from public base to the final unit price. */
    discountAmount: numeric("discount_amount", {
      precision: 10,
      scale: 2,
      mode: "number",
    }).notNull(),
    priceBasis: participantEligibilityEnum("price_basis").notNull(),
    pricingSnapshot: jsonb("pricing_snapshot").notNull(),
    /** Survives later content edits and reschedules, for audit. */
    sessionTitleSnapshot: text("session_title_snapshot").notNull(),
    occurrenceStartsAtSnapshot: timestamp(
      "occurrence_starts_at_snapshot",
    ).notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    unique().on(t.purchaseId, t.occurrenceId),
    // Target for `session_tickets`' composite key.
    unique("session_purchase_lines_id_occurrence_id_unique").on(
      t.id,
      t.occurrenceId,
    ),
    /**
     * The occurrence must exist *and* belong to the denormalized session, so
     * the two ids can never drift apart. Mirrors
     * `order_items_product_variant_product_fk`.
     */
    /**
     * The occurrence must exist *and* belong to the denormalized session, so
     * the two ids can never drift apart. Mirrors
     * `order_items_product_variant_product_fk`.
     *
     * Added in a migration after the one creating this table: the unique key it
     * targets lands on the pre-existing `session_occurrences` as an ALTER, and
     * drizzle emits foreign keys before such ALTERs within a single migration.
     */
    foreignKey({
      name: "session_purchase_lines_occurrence_session_fk",
      columns: [t.occurrenceId, t.sessionId],
      foreignColumns: [sessionOccurrences.id, sessionOccurrences.sessionId],
    }).onDelete("restrict"),
    index("session_purchase_lines_occurrence_idx").on(t.occurrenceId),
    index("session_purchase_lines_purchase_idx").on(t.purchaseId),
    check("session_purchase_lines_price_positive", sql`${t.unitPrice} >= 0`),
    check(
      "session_purchase_lines_price_breakdown_valid",
      sql`${t.basePrice} >= 0
        AND ${t.existingPrice} >= 0
        AND ${t.existingPrice} <= ${t.basePrice}
        AND ${t.discountAmount} >= 0
        AND ${t.discountAmount} <= ${t.basePrice}
        AND ${t.unitPrice} <= ${t.basePrice}
        AND ${t.unitPrice} = ${t.basePrice} - ${t.discountAmount}`,
    ),
    check(
      "session_purchase_lines_pass_line_free",
      sql`${t.source} <> 'pass_session' OR ${t.unitPrice} = 0`,
    ),
  ],
);
export const sessionPurchaseLinesRelations = relations(
  sessionPurchaseLines,
  ({ one }) => ({
    purchase: one(sessionPurchases, {
      fields: [sessionPurchaseLines.purchaseId],
      references: [sessionPurchases.id],
    }),
    occurrence: one(sessionOccurrences, {
      fields: [sessionPurchaseLines.occurrenceId],
      references: [sessionOccurrences.id],
    }),
    session: one(programSessions, {
      fields: [sessionPurchaseLines.sessionId],
      references: [programSessions.id],
    }),
    ticket: one(sessionTickets),
  }),
);

/**
 * Immutable attribution and price evidence for one promo-bearing purchase.
 * Current workflow permits one code per purchase, enforced by purchaseId.
 */
export const programPromoCodeRedemptions = pgTable(
  "program_promo_code_redemptions",
  {
    id: serial("id").primaryKey(),
    promoCodeId: integer("promo_code_id")
      .notNull()
      .references(() => programPromoCodes.id, { onDelete: "restrict" }),
    purchaseId: integer("purchase_id")
      .notNull()
      .unique()
      .references(() => sessionPurchases.id, { onDelete: "restrict" }),
    codeSnapshot: text("code_snapshot").notNull(),
    partnerNameSnapshot: text("partner_name_snapshot").notNull(),
    discountPercentSnapshot: integer("discount_percent_snapshot").notNull(),
    baseAmountSnapshot: numeric("base_amount_snapshot", {
      precision: 10,
      scale: 2,
      mode: "number",
    }).notNull(),
    existingPriceAmountSnapshot: numeric("existing_price_amount_snapshot", {
      precision: 10,
      scale: 2,
      mode: "number",
    }).notNull(),
    discountAmountSnapshot: numeric("discount_amount_snapshot", {
      precision: 10,
      scale: 2,
      mode: "number",
    }).notNull(),
    totalAmountSnapshot: numeric("total_amount_snapshot", {
      precision: 10,
      scale: 2,
      mode: "number",
    }).notNull(),
    higherPriceAcceptedAt: timestamp("higher_price_accepted_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("program_promo_code_redemptions_code_created_idx").on(
      t.promoCodeId,
      t.createdAt,
    ),
    check(
      "program_promo_code_redemptions_amounts_valid",
      sql`${t.baseAmountSnapshot} >= 0
        AND ${t.existingPriceAmountSnapshot} >= 0
        AND ${t.totalAmountSnapshot} >= 0
        AND ${t.discountAmountSnapshot} >= 0
        AND ${t.totalAmountSnapshot} <= ${t.baseAmountSnapshot}
        AND ${t.discountAmountSnapshot} = ${t.baseAmountSnapshot} - ${t.totalAmountSnapshot}`,
    ),
    check(
      "program_promo_code_redemptions_percent_range",
      sql`${t.discountPercentSnapshot} BETWEEN 1 AND 100`,
    ),
  ],
);

export const programPromoCodeRedemptionsRelations = relations(
  programPromoCodeRedemptions,
  ({ one }) => ({
    promoCode: one(programPromoCodes, {
      fields: [programPromoCodeRedemptions.promoCodeId],
      references: [programPromoCodes.id],
    }),
    purchase: one(sessionPurchases, {
      fields: [programPromoCodeRedemptions.purchaseId],
      references: [sessionPurchases.id],
    }),
  }),
);

/**
 * Payment proofs for a bank-QR purchase. Append-only: a replacement is a new
 * row at the next version, never an update, so the file the team actually
 * reviewed stays recoverable after the buyer swaps it.
 *
 * The newest version is `max(version)`. Callers must lock the purchase row
 * before computing the next one — two concurrent uploads that both read
 * `max(version) = 2` would otherwise collide on the unique key, and the loser
 * would surface as a constraint error rather than a queued version.
 *
 * Superseded files are kept for audit. Removing one from storage goes through
 * the existing `storageCleanupJobs` outbox rather than an inline delete.
 */
export const sessionPurchaseVouchers = pgTable(
  "session_purchase_vouchers",
  {
    id: serial("id").primaryKey(),
    purchaseId: integer("purchase_id")
      .notNull()
      .references(() => sessionPurchases.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    fileUrl: text("file_url").notNull(),
    /** Null for a guest uploading through their secure link. */
    uploadedByUserId: integer("uploaded_by_user_id").references(
      () => users.id,
      { onDelete: "set null" },
    ),
    uploadedVia: purchaseActorTypeEnum("uploaded_via").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    // Also the lookup index for "newest version of this purchase" — Postgres
    // backs a unique constraint with a btree index, so a separate one on the
    // same columns would only cost writes.
    unique("session_purchase_vouchers_purchase_version_unique").on(
      t.purchaseId,
      t.version,
    ),
    check("session_purchase_vouchers_version_positive", sql`${t.version} >= 1`),
    check(
      "session_purchase_vouchers_file_present",
      sql`length(trim(${t.fileUrl})) > 0`,
    ),
    /**
     * A voucher is uploaded by the buyer or entered on their behalf by an
     * admin. `system` never uploads one, and allowing it would let an
     * unattributable proof into the audit trail.
     */
    check(
      "session_purchase_vouchers_uploaded_via_valid",
      sql`${t.uploadedVia} IN ('buyer', 'admin')`,
    ),
  ],
);

export const sessionPurchaseVouchersRelations = relations(
  sessionPurchaseVouchers,
  ({ one }) => ({
    purchase: one(sessionPurchases, {
      fields: [sessionPurchaseVouchers.purchaseId],
      references: [sessionPurchases.id],
    }),
    uploadedBy: one(users, {
      fields: [sessionPurchaseVouchers.uploadedByUserId],
      references: [users.id],
    }),
  }),
);

/**
 * Audit trail, insert-only, mirroring `sanctionEvents`. The reason check is how
 * "every sensitive admin action requires a reason" becomes an invariant rather
 * than a convention.
 */
export const sessionPurchaseEvents = pgTable(
  "session_purchase_events",
  {
    id: serial("id").primaryKey(),
    purchaseId: integer("purchase_id")
      .notNull()
      .references(() => sessionPurchases.id, { onDelete: "cascade" }),
    actorType: purchaseActorTypeEnum("actor_type").notNull(),
    actorUserId: integer("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    eventType: sessionPurchaseEventTypeEnum("event_type").notNull(),
    fromStatus: sessionPurchaseStatusEnum("from_status"),
    toStatus: sessionPurchaseStatusEnum("to_status"),
    reason: text("reason"),
    changes: jsonb("changes"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("session_purchase_events_purchase_created_idx").on(
      t.purchaseId,
      t.createdAt,
    ),
    check(
      "session_purchase_events_admin_needs_reason",
      sql`${t.actorType} <> 'admin' OR (${t.reason} IS NOT NULL AND length(trim(${t.reason})) > 0)`,
    ),
  ],
);
export const sessionPurchaseEventsRelations = relations(
  sessionPurchaseEvents,
  ({ one }) => ({
    purchase: one(sessionPurchases, {
      fields: [sessionPurchaseEvents.purchaseId],
      references: [sessionPurchases.id],
    }),
    actor: one(users, {
      fields: [sessionPurchaseEvents.actorUserId],
      references: [users.id],
    }),
  }),
);

/**
 * Valid for one person and one occurrence. The unique `purchaseLineId` is what
 * makes issuance idempotent: approving twice inserts nothing the second time.
 */
export const sessionTickets = pgTable(
  "session_tickets",
  {
    id: serial("id").primaryKey(),
    purchaseLineId: integer("purchase_line_id").notNull().unique(),
    // Constrained together with `purchaseLineId` below, so a ticket can never
    // name a different occurrence than the line it was issued from.
    occurrenceId: integer("occurrence_id").notNull(),
    /** Opaque QR payload. */
    code: text("code").notNull().unique(),
    status: sessionTicketStatusEnum("status").default("valid").notNull(),
    attendeeUserId: integer("attendee_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    /** Snapshot so check-in lists work for guests and survive profile edits. */
    attendeeName: text("attendee_name").notNull(),
    attendeeEmail: text("attendee_email").notNull(),
    issuedAt: timestamp("issued_at").defaultNow().notNull(),
    cancelledAt: timestamp("cancelled_at"),
    cancelledReason: text("cancelled_reason"),
    cancelledByActorType: purchaseActorTypeEnum("cancelled_by_actor_type"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    // Target for `session_attendances`' composite key.
    unique("session_tickets_id_occurrence_id_unique").on(t.id, t.occurrenceId),
    foreignKey({
      name: "session_tickets_line_occurrence_fk",
      columns: [t.purchaseLineId, t.occurrenceId],
      foreignColumns: [
        sessionPurchaseLines.id,
        sessionPurchaseLines.occurrenceId,
      ],
    }).onDelete("cascade"),
    // "One person, one seat per occurrence" across every purchase, not just
    // within one. Partial so a cancelled ticket frees the slot for a re-buy.
    uniqueIndex("session_tickets_occurrence_attendee_user_idx")
      .on(t.occurrenceId, t.attendeeUserId)
      .where(sql`${t.status} = 'valid' AND ${t.attendeeUserId} IS NOT NULL`),
    // A person is an address plus a name, not an address alone: a parent
    // enrolls each child under the one email they have. The name is what
    // still catches the same person buying the same seat twice.
    uniqueIndex("session_tickets_occurrence_attendee_email_name_idx")
      .on(
        t.occurrenceId,
        sql`lower(${t.attendeeEmail})`,
        sql`lower(btrim(${t.attendeeName}))`,
      )
      .where(sql`${t.status} = 'valid'`),
    index("session_tickets_occurrence_status_idx").on(t.occurrenceId, t.status),
    check(
      "session_tickets_cancelled_consistent",
      sql`${t.status} <> 'cancelled' OR ${t.cancelledAt} IS NOT NULL`,
    ),
  ],
);
export const sessionTicketsRelations = relations(sessionTickets, ({ one }) => ({
  purchaseLine: one(sessionPurchaseLines, {
    fields: [sessionTickets.purchaseLineId],
    references: [sessionPurchaseLines.id],
  }),
  occurrence: one(sessionOccurrences, {
    fields: [sessionTickets.occurrenceId],
    references: [sessionOccurrences.id],
  }),
  attendee: one(users, {
    fields: [sessionTickets.attendeeUserId],
    references: [users.id],
  }),
  attendance: one(sessionAttendances),
}));

/**
 * The check-in record. One per ticket — that unique constraint *is* the
 * duplicate-scan rule. Kept separate from ticket validity so a cancelled ticket
 * that was already scanned keeps its history.
 */
export const sessionAttendances = pgTable(
  "session_attendances",
  {
    id: serial("id").primaryKey(),
    ticketId: integer("ticket_id").notNull().unique(),
    // Constrained together with `ticketId` below: an attendance always records
    // the occurrence its ticket was actually issued for.
    occurrenceId: integer("occurrence_id").notNull(),
    checkedInAt: timestamp("checked_in_at").defaultNow().notNull(),
    operatorUserId: integer("operator_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    method: attendanceMethodEnum("method").default("qr_scan").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    foreignKey({
      name: "session_attendances_ticket_occurrence_fk",
      columns: [t.ticketId, t.occurrenceId],
      foreignColumns: [sessionTickets.id, sessionTickets.occurrenceId],
    }).onDelete("cascade"),
    index("session_attendances_occurrence_idx").on(t.occurrenceId),
  ],
);
export const sessionAttendancesRelations = relations(
  sessionAttendances,
  ({ one }) => ({
    ticket: one(sessionTickets, {
      fields: [sessionAttendances.ticketId],
      references: [sessionTickets.id],
    }),
    occurrence: one(sessionOccurrences, {
      fields: [sessionAttendances.occurrenceId],
      references: [sessionOccurrences.id],
    }),
  }),
);

/**
 * Interest in a sold-out occurrence.
 *
 * Deliberately has no `position` column. The PRD forbids promising an
 * arrival-order queue, so ordering is a presentation choice over `createdAt`
 * and an admin may invite anyone on the list. Storing a position would turn a
 * courtesy list into a promise the team cannot keep.
 */
export const sessionWaitlistEntries = pgTable(
  "session_waitlist_entries",
  {
    id: serial("id").primaryKey(),
    occurrenceId: integer("occurrence_id")
      .notNull()
      .references(() => sessionOccurrences.id, { onDelete: "cascade" }),
    userId: integer("user_id").references(() => users.id, {
      onDelete: "cascade",
    }),
    guestName: text("guest_name"),
    guestEmail: text("guest_email"),
    guestPhone: text("guest_phone"),
    status: waitlistEntryStatusEnum("status").default("waiting").notNull(),
    /** Admin context — why this person is here, or what was agreed. */
    notes: text("notes"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    /**
     * Same two-valued shape as `session_purchases_identity_check`: written with
     * bare `length(trim(col)) > 0` an identity-less row evaluates to `unknown`,
     * and a CHECK accepts `unknown`.
     */
    check(
      "session_waitlist_entries_identity_check",
      sql`(
        (${t.userId} IS NOT NULL AND ${t.guestName} IS NULL AND ${t.guestEmail} IS NULL AND ${t.guestPhone} IS NULL)
        OR
        (${t.userId} IS NULL
         AND ${t.guestName} IS NOT NULL AND length(trim(${t.guestName})) > 0
         AND ${t.guestEmail} IS NOT NULL AND length(trim(${t.guestEmail})) > 0
         AND ${t.guestPhone} IS NOT NULL AND length(trim(${t.guestPhone})) > 0)
      )`,
    ),
    // Partial so a removed entry frees the slot for a re-join.
    uniqueIndex("session_waitlist_entries_occurrence_user_idx")
      .on(t.occurrenceId, t.userId)
      .where(sql`${t.status} <> 'removed' AND ${t.userId} IS NOT NULL`),
    uniqueIndex("session_waitlist_entries_occurrence_email_idx")
      .on(t.occurrenceId, sql`lower(${t.guestEmail})`)
      .where(sql`${t.status} <> 'removed' AND ${t.guestEmail} IS NOT NULL`),
    index("session_waitlist_entries_occurrence_status_idx").on(
      t.occurrenceId,
      t.status,
    ),
  ],
);

export const sessionWaitlistEntriesRelations = relations(
  sessionWaitlistEntries,
  ({ one, many }) => ({
    occurrence: one(sessionOccurrences, {
      fields: [sessionWaitlistEntries.occurrenceId],
      references: [sessionOccurrences.id],
    }),
    user: one(users, {
      fields: [sessionWaitlistEntries.userId],
      references: [users.id],
    }),
    invitations: many(sessionWaitlistInvitations),
  }),
);

/**
 * A time-boxed, audited invitation to buy a seat that was released.
 *
 * Never issued automatically: PRD §8.2 and roadmap Phase 5 both require an
 * admin to choose the person, which is why `reason` is `NOT NULL`. The
 * partial unique index below is what makes "one live invitation per entry" an
 * invariant rather than a convention.
 */
export const sessionWaitlistInvitations = pgTable(
  "session_waitlist_invitations",
  {
    id: serial("id").primaryKey(),
    waitlistEntryId: integer("waitlist_entry_id")
      .notNull()
      .references(() => sessionWaitlistEntries.id, { onDelete: "cascade" }),
    /** SHA-256 digest, never the raw token — same rule as purchase access. */
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at").notNull(),
    status: waitlistInvitationStatusEnum("status").default("sent").notNull(),
    invitedByUserId: integer("invited_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    reason: text("reason").notNull(),
    purchaseId: integer("purchase_id").references(() => sessionPurchases.id, {
      onDelete: "set null",
    }),
    convertedAt: timestamp("converted_at"),
    revokedAt: timestamp("revoked_at"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    // One live invitation per entry; expired and revoked ones accumulate as
    // history without blocking a fresh invite.
    uniqueIndex("session_waitlist_invitations_live_idx")
      .on(t.waitlistEntryId)
      .where(sql`${t.status} = 'sent'`),
    index("session_waitlist_invitations_status_expires_idx").on(
      t.status,
      t.expiresAt,
    ),
    check(
      "session_waitlist_invitations_reason_present",
      sql`length(trim(${t.reason})) > 0`,
    ),
    /**
     * Timestamps only. An earlier version also required `purchaseId` on a
     * converted row, which is unsatisfiable alongside the `ON DELETE SET NULL`
     * on that column: deleting the purchase fires an UPDATE the CHECK then
     * rejects, making the purchase undeletable. `convertedAt` is the durable
     * record that the invitation was used; the purchase link is a convenience
     * that may legitimately go null once the purchase is gone.
     */
    check(
      "session_waitlist_invitations_terminal_timestamps",
      sql`(${t.status} <> 'converted' OR ${t.convertedAt} IS NOT NULL)
        AND (${t.status} <> 'revoked' OR ${t.revokedAt} IS NOT NULL)`,
    ),
  ],
);

export const sessionWaitlistInvitationsRelations = relations(
  sessionWaitlistInvitations,
  ({ one }) => ({
    entry: one(sessionWaitlistEntries, {
      fields: [sessionWaitlistInvitations.waitlistEntryId],
      references: [sessionWaitlistEntries.id],
    }),
    purchase: one(sessionPurchases, {
      fields: [sessionWaitlistInvitations.purchaseId],
      references: [sessionPurchases.id],
    }),
  }),
);

// ---------------------------------------------------------------------------
// Blog
// ---------------------------------------------------------------------------

export const postStatusEnum = pgEnum("post_status", [
  "draft",
  "submitted",
  "approved",
  "scheduled",
  "published",
  "rejected",
  "archived",
]);

export const postAudienceEnum = pgEnum("post_audience", [
  "public",
  "participants",
]);

export const posts = pgTable(
  "posts",
  {
    id: serial("id").primaryKey(),
    title: text("title").notNull(),
    slug: text("slug").notNull().unique(),
    excerpt: text("excerpt"),
    coverImageUrl: text("cover_image_url"),
    content: jsonb("content").$type<unknown>().notNull(),
    contentHtml: text("content_html").notNull(),
    seoTitle: text("seo_title"),
    seoDescription: text("seo_description"),
    /**
     * Nullable so a departing author does not block their own account
     * deletion. `detachPostsForDeletedUser` deletes everything they wrote
     * that never went public and nulls this column on the rest, leaving the
     * published record intact under "Equipo Glitter". The `set null` here is
     * the backstop that keeps `DELETE FROM users` from ever aborting.
     */
    authorId: integer("author_id").references(() => users.id, {
      onDelete: "set null",
    }),
    status: postStatusEnum("status").default("draft").notNull(),
    /**
     * Who may read the body. Orthogonal to `status`: a post can be published
     * and still restricted. Defaults to `public` so an author has to opt in
     * to restricting an article, never the reverse.
     */
    audience: postAudienceEnum("audience").default("public").notNull(),
    /**
     * Whether the article still takes new comments. Closing a thread keeps the
     * comments already on it — erasing a discussion people had is destructive,
     * and closing is what "turn off comments" actually means.
     *
     * Deliberately outside the working copy: every other editable field on a
     * published post stages and waits for review, but a thread that turns
     * nasty has to be shut immediately, not after an admin approves. It is a
     * direct action, like archiving or scheduling.
     */
    commentsEnabled: boolean("comments_enabled").default(true).notNull(),
    submittedAt: timestamp("submitted_at"),
    publishedAt: timestamp("published_at"),
    /** Absolute instant; the admin picks it in America/La_Paz. */
    scheduledAt: timestamp("scheduled_at"),
    reviewerId: integer("reviewer_id").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewerNotes: text("reviewer_notes"),
    workingTitle: text("working_title"),
    workingSlug: text("working_slug"),
    workingExcerpt: text("working_excerpt"),
    workingCoverImageUrl: text("working_cover_image_url"),
    workingContent: jsonb("working_content").$type<unknown>(),
    workingContentHtml: text("working_content_html"),
    workingSeoTitle: text("working_seo_title"),
    workingSeoDescription: text("working_seo_description"),
    workingAudience: postAudienceEnum("working_audience"),
    workingCategoryIds: jsonb("working_category_ids").$type<number[]>(),
    workingTagInputs: jsonb("working_tag_inputs").$type<string[]>(),
    workingUpdatedAt: timestamp("working_updated_at"),
    workingSubmittedAt: timestamp("working_submitted_at"),
    workingReviewerNotes: text("working_reviewer_notes"),
    workingReviewerId: integer("working_reviewer_id").references(
      () => users.id,
      { onDelete: "set null" },
    ),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("posts_status_published_at_idx").on(t.status, t.publishedAt),
    index("posts_author_idx").on(t.authorId),
    index("posts_scheduled_idx").on(t.status, t.scheduledAt),
    check(
      "posts_non_draft_requires_title_check",
      sql`${t.status} = 'draft' OR length(btrim(${t.title})) >= 3`,
    ),
  ],
);

export const postsRelations = relations(posts, ({ one, many }) => ({
  comments: many(postComments),
  author: one(users, {
    fields: [posts.authorId],
    references: [users.id],
    relationName: "postsAuthored",
  }),
  reviewer: one(users, {
    fields: [posts.reviewerId],
    references: [users.id],
    relationName: "postsReviewed",
  }),
  postCategories: many(postCategoriesToPosts),
  postTags: many(postTagsToPosts),
}));

export const postCategories = pgTable("post_categories", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  description: text("description"),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const postCategoriesRelations = relations(
  postCategories,
  ({ many }) => ({
    postCategories: many(postCategoriesToPosts),
  }),
);

export const postCategoriesToPosts = pgTable(
  "post_categories_to_posts",
  {
    id: serial("id").primaryKey(),
    postId: integer("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    categoryId: integer("category_id")
      .notNull()
      .references(() => postCategories.id, { onDelete: "cascade" }),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    unique().on(t.postId, t.categoryId),
    index("idx_post_categories_to_posts_category_id").on(t.categoryId),
  ],
);

export const postCategoriesToPostsRelations = relations(
  postCategoriesToPosts,
  ({ one }) => ({
    post: one(posts, {
      fields: [postCategoriesToPosts.postId],
      references: [posts.id],
    }),
    category: one(postCategories, {
      fields: [postCategoriesToPosts.categoryId],
      references: [postCategories.id],
    }),
  }),
);

export const postTags = pgTable("post_tags", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const postTagsRelations = relations(postTags, ({ many }) => ({
  postTags: many(postTagsToPosts),
}));

export const postTagsToPosts = pgTable(
  "post_tags_to_posts",
  {
    id: serial("id").primaryKey(),
    postId: integer("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    tagId: integer("tag_id")
      .notNull()
      .references(() => postTags.id, { onDelete: "cascade" }),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    unique().on(t.postId, t.tagId),
    index("idx_post_tags_to_posts_tag_id").on(t.tagId),
  ],
);

export const postTagsToPostsRelations = relations(
  postTagsToPosts,
  ({ one }) => ({
    post: one(posts, {
      fields: [postTagsToPosts.postId],
      references: [posts.id],
    }),
    tag: one(postTags, {
      fields: [postTagsToPosts.tagId],
      references: [postTags.id],
    }),
  }),
);

export const postComments = pgTable(
  "post_comments",
  {
    id: serial("id").primaryKey(),
    postId: integer("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    /**
     * Cascades: a departing participant's comments go with them, the way
     * `detachPostsForDeletedUser` settles their articles.
     */
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    /**
     * One level only. `addComment` refuses a parent that is itself a reply;
     * the check below stops the degenerate self-parent a bad write could
     * otherwise produce.
     */
    parentId: integer("parent_id"),
    isHidden: boolean("is_hidden").default(false).notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    foreignKey({
      name: "post_comments_parent_id_fk",
      columns: [t.parentId],
      foreignColumns: [t.id],
    }).onDelete("cascade"),
    index("post_comments_post_created_idx").on(t.postId, t.createdAt),
    index("post_comments_parent_idx").on(t.parentId),
    // Backs the per-post rate limit, which counts one user's recent rows.
    index("post_comments_user_post_created_idx").on(
      t.userId,
      t.postId,
      t.createdAt,
    ),
    check(
      "post_comments_body_length_check",
      sql`length(btrim(${t.body})) between 1 and 1000`,
    ),
    check(
      "post_comments_not_own_parent_check",
      sql`${t.parentId} is null or ${t.parentId} <> ${t.id}`,
    ),
  ],
);

export const postCommentsRelations = relations(
  postComments,
  ({ one, many }) => ({
    post: one(posts, {
      fields: [postComments.postId],
      references: [posts.id],
    }),
    user: one(users, {
      fields: [postComments.userId],
      references: [users.id],
    }),
    parent: one(postComments, {
      fields: [postComments.parentId],
      references: [postComments.id],
      relationName: "commentReplies",
    }),
    replies: many(postComments, { relationName: "commentReplies" }),
  }),
);

/**
 * An unlisted read link for a single post — the "share it with a couple of
 * people before it is ready" case, the way an unlisted video works.
 *
 * A live row lets anyone holding the raw token read the post regardless of its
 * status or audience, which is the whole point: the article is not published
 * and must not be listed, yet a handful of people need to see it. Nothing else
 * about the blog changes — the post still never enters a listing, a feed, or
 * the search index because of this row.
 *
 * The token is stored as issued, not as a digest — deliberately unlike
 * `sessionPurchases.accessTokenHash`, which guards payment and identity. What
 * this opens is an unpublished blog post, and the cost of a one-way digest is
 * that the author can never see their own link again: re-sending it to someone
 * who lost the email would mean rotating, which breaks it for everyone else
 * already holding it. Google Docs, Notion and Figma all keep one retrievable,
 * revocable link per document for exactly this reason.
 *
 * The one place a stored token could leak on its own is the query logger in
 * `db/index.ts`, which prints params for every statement; `redactQueryParams`
 * masks this table's, the way it already masks participant contact details.
 *
 * `expiresAt` is nullable on purpose — null means the link does not expire,
 * which is the sane default for "here, read my draft". Revocation is separate
 * and always available.
 */
export const postShareLinks = pgTable(
  "post_share_links",
  {
    id: serial("id").primaryKey(),
    postId: integer("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    /** The link's secret, as issued. Masked in query logs, never hashed. */
    token: text("token").notNull().unique(),
    /** Null means the link never expires. */
    expiresAt: timestamp("expires_at"),
    revokedAt: timestamp("revoked_at"),
    createdByUserId: integer("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    /**
     * One live link per post, so the editor has a single thing to show, copy
     * and revoke. Revoked links accumulate as history without blocking a new
     * one — the same shape as `session_waitlist_invitations_live_idx`.
     */
    uniqueIndex("post_share_links_live_idx")
      .on(t.postId)
      .where(sql`${t.revokedAt} is null`),
    index("post_share_links_post_idx").on(t.postId),
  ],
);

export const postShareLinksRelations = relations(postShareLinks, ({ one }) => ({
  post: one(posts, {
    fields: [postShareLinks.postId],
    references: [posts.id],
  }),
  createdBy: one(users, {
    fields: [postShareLinks.createdByUserId],
    references: [users.id],
  }),
}));

/**
 * In-app notifications (docs/PRD-in-app-notifications.md).
 *
 * Which inbox filter an item belongs to. `announcements` waits for phase 3's
 * comunicados; `account` items (disciplinary notices) only show under
 * "Todas".
 */
export const notificationCategoryEnum = pgEnum("notification_category", [
  "reservations",
  "credits",
  "announcements",
  "account",
  "admin",
]);
export const notificationDeliveryStatusEnum = pgEnum(
  "notification_delivery_status",
  ["pending", "processing", "sent", "failed", "skipped"],
);
/** Where a delivery goes: an email address, or one device's push service. */
export const notificationDeliveryChannelEnum = pgEnum(
  "notification_delivery_channel",
  ["email", "push"],
);
/**
 * Which drain sends a delivery. Bulk mail (comunicados) has its own, batched
 * and paced, so a large send never queues ahead of a transactional email.
 */
export const notificationDeliveryLaneEnum = pgEnum(
  "notification_delivery_lane",
  ["transactional", "bulk"],
);
export const notificationCampaignTypeEnum = pgEnum(
  "notification_campaign_type",
  ["credit_gift", "comunicado", "reservations_open", "stands_available"],
);
/** Who a "stands still available" reminder was for. */
export const standsAvailableAudienceEnum = pgEnum("stands_available_audience", [
  "terms_accepted",
  "all_eligible",
]);
/** What sent a "reservations are open" notice: the cron, or an admin's resend. */
export const reservationsOpenNoticeTriggerEnum = pgEnum(
  "reservations_open_notice_trigger",
  ["automatic", "manual"],
);
export const notificationCampaignStatusEnum = pgEnum(
  "notification_campaign_status",
  ["processing", "completed"],
);
export const notificationCampaignRecipientStatusEnum = pgEnum(
  "notification_campaign_recipient_status",
  // `notified`: a comunicado's inbox item was written.
  ["pending", "granted", "skipped", "failed", "notified"],
);
/** How a person entered a comunicado's audience. Null on gift rows. */
export const campaignRecipientSourceEnum = pgEnum("campaign_recipient_source", [
  "list",
  "person",
  "staging_admin",
]);
export const creditGiftOccasionEnum = pgEnum("credit_gift_occasion", [
  "thanks",
  "compensation",
  "prize",
  "welcome",
  "other",
]);

/**
 * Admin-initiated sends. Phase 1 has one type, a credit gift, whose amount and
 * internal note live in `credit_gift_details`.
 *
 * `title` and `message` are what participants see. `message` keeps its
 * `{nombre}` placeholder; each recipient's notification stores the rendered
 * copy.
 */
export const notificationCampaigns = pgTable(
  "notification_campaigns",
  {
    id: serial("id").primaryKey(),
    type: notificationCampaignTypeEnum("type").notNull(),
    status: notificationCampaignStatusEnum("status")
      .default("processing")
      .notNull(),
    title: text("title").notNull(),
    message: text("message").notNull(),
    createdByUserId: integer("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    /** Minted per confirm click, so a double submit is one gift, not two. */
    idempotencyKey: text("idempotency_key").notNull(),
    completedAt: timestamp("completed_at"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("notification_campaigns_idempotency_key_unique").on(
      t.idempotencyKey,
    ),
    index("notification_campaigns_type_created_idx").on(t.type, t.createdAt),
    index("notification_campaigns_processing_idx")
      .on(t.createdAt)
      .where(sql`${t.status} = 'processing'`),
  ],
);

export const creditGiftDetails = pgTable(
  "credit_gift_details",
  {
    campaignId: integer("campaign_id")
      .primaryKey()
      .references(() => notificationCampaigns.id, { onDelete: "cascade" }),
    amountPerRecipient: money("amount_per_recipient").notNull(),
    occasion: creditGiftOccasionEnum("occasion").notNull(),
    /** Why the team sent it. Admin pages only; never shown to participants. */
    internalNote: text("internal_note").notNull(),
  },
  (t) => [
    check(
      "credit_gift_details_amount_positive",
      sql`${t.amountPerRecipient} > 0`,
    ),
  ],
);

/**
 * One in-app item per person per event: the inbox copy, kept as it was shown.
 *
 * `data` is a participant-safe snapshot, so the item reads the same after the
 * thing it is about changes. `action_path` is an app path, never a tokenised
 * URL. Retention is a read-time cutoff; rows are never deleted for age.
 */
export const notifications = pgTable(
  "notifications",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    category: notificationCategoryEnum("category").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    actionPath: text("action_path"),
    actionLabel: text("action_label"),
    data: jsonb("data").$type<Record<string, unknown>>().default({}).notNull(),
    campaignId: integer("campaign_id").references(
      () => notificationCampaigns.id,
      { onDelete: "set null" },
    ),
    /** Per user: an event notifies a person once however often it fires. */
    dedupeKey: text("dedupe_key").notNull(),
    readAt: timestamp("read_at"),
    archivedAt: timestamp("archived_at"),
    /** When the one-time celebration banner was shown, or cancelled. */
    celebratedAt: timestamp("celebrated_at"),
    /** When the text was rewritten after someone could have seen it. */
    editedAt: timestamp("edited_at"),
    /**
     * When the sender withdrew it. A retracted item is also archived, so every
     * read hides it, and it can never be brought back.
     */
    retractedAt: timestamp("retracted_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("notifications_user_dedupe_key_unique").on(
      t.userId,
      t.dedupeKey,
    ),
    // The inbox pages by id, newest first, within one person's items.
    index("notifications_user_id_idx").on(t.userId, t.id),
    index("notifications_user_unread_idx")
      .on(t.userId, t.createdAt)
      .where(sql`${t.readAt} IS NULL AND ${t.archivedAt} IS NULL`),
    index("notifications_campaign_idx").on(t.campaignId),
    check(
      "notifications_action_path_relative",
      sql`${t.actionPath} IS NULL OR ${t.actionPath} LIKE '/%'`,
    ),
    check(
      "notifications_retracted_is_archived",
      sql`${t.retractedAt} IS NULL OR ${t.archivedAt} IS NOT NULL`,
    ),
  ],
);

/**
 * A browser or device someone allowed to show their avisos (web push). One row
 * per push subscription; the endpoint is unique, so the same browser signed in
 * as someone else moves to that person.
 *
 * The endpoint and keys let anyone holding our VAPID key show text on that
 * device as Glitter: they are never sent to the client, logged, or copied into
 * a delivery.
 */
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    /**
     * The VAPID public key it subscribed with. A server running other keys
     * (another environment pointed at this database, or keys rotated since)
     * cannot reach it, and leaves its pushes for one that can.
     */
    applicationServerKey: text("application_server_key").notNull(),
    /** "iPhone", "Chrome en Windows": what the device list shows. */
    deviceLabel: text("device_label"),
    /** Saved again or sent to; the device list's "Último uso". */
    lastUsedAt: timestamp("last_used_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("push_subscriptions_endpoint_unique").on(t.endpoint),
    index("push_subscriptions_user_idx").on(t.userId, t.lastUsedAt),
    check(
      "push_subscriptions_endpoint_https",
      sql`${t.endpoint} LIKE 'https://%'`,
    ),
  ],
);

/**
 * One message to send: an email, or a push to one device. Meant to replace the
 * per-domain outbox tables over time.
 *
 * An email's `payload` is the snapshot the template renders from, so a retry
 * or a re-send renders the same email and Resend's idempotency key behaves. A
 * push stores none: it renders from its inbox item when it is sent, so a scrub
 * or an archive in between reaches it.
 */
export const notificationDeliveries = pgTable(
  "notification_deliveries",
  {
    id: serial("id").primaryKey(),
    /** Null for mail with no inbox copy (visitors and guests, later phases). */
    notificationId: integer("notification_id").references(
      () => notifications.id,
      { onDelete: "cascade" },
    ),
    userId: integer("user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    templateKey: text("template_key").notNull(),
    channel: notificationDeliveryChannelEnum("channel")
      .default("email")
      .notNull(),
    lane: notificationDeliveryLaneEnum("lane")
      .default("transactional")
      .notNull(),
    /** Set for email, null for push. */
    recipientEmail: text("recipient_email"),
    /**
     * The device a push goes to. Null for email, and for a push whose device
     * was removed since: the row stays as history and is skipped.
     */
    pushSubscriptionId: integer("push_subscription_id").references(
      () => pushSubscriptions.id,
      { onDelete: "set null" },
    ),
    payload: jsonb("payload")
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    status: notificationDeliveryStatusEnum("status")
      .default("pending")
      .notNull(),
    attempts: integer("attempts").default(0).notNull(),
    nextAttemptAt: timestamp("next_attempt_at").defaultNow().notNull(),
    leaseOwner: text("lease_owner"),
    leaseExpiresAt: timestamp("lease_expires_at"),
    lastError: text("last_error"),
    providerMessageId: text("provider_message_id"),
    /** Dedup for the row itself; the Resend key is derived from the id. */
    idempotencyKey: text("idempotency_key").notNull(),
    resendOfDeliveryId: integer("resend_of_delivery_id"),
    requestedByUserId: integer("requested_by_user_id").references(
      () => users.id,
      { onDelete: "set null" },
    ),
    sentAt: timestamp("sent_at"),
    /**
     * Bulk email only: the Resend idempotency key of the batch the row is in.
     * Committed before any request carries it, never shared with other rows.
     */
    batchKey: text("batch_key"),
    /**
     * Bulk email only: when an attempt under the row's key may first have
     * reached Resend. From then on the row keeps its key, is never re-batched
     * and is never retried by hand.
     */
    maybeSentAt: timestamp("maybe_sent_at"),
    /** Bulk email only: the content revision the accepted request carried. */
    contentRevision: integer("content_revision"),
    /**
     * The campaign of a row with no inbox copy (a comunicado to visitors). A
     * row with one reaches its campaign through `notifications`.
     */
    campaignId: integer("campaign_id").references(
      () => notificationCampaigns.id,
      { onDelete: "cascade" },
    ),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("notification_deliveries_idempotency_key_unique").on(
      t.idempotencyKey,
    ),
    index("notification_deliveries_status_next_attempt_idx").on(
      t.status,
      t.nextAttemptAt,
    ),
    index("notification_deliveries_notification_idx").on(t.notificationId),
    // Both are SET NULL foreign keys: deleting a user or a device would
    // otherwise scan the table.
    index("notification_deliveries_user_idx").on(t.userId),
    index("notification_deliveries_push_subscription_idx").on(
      t.pushSubscriptionId,
    ),
    check(
      "notification_deliveries_recipient_per_channel",
      sql`(${t.channel} = 'email') = (${t.recipientEmail} IS NOT NULL)`,
    ),
    // The bulk lane's claim reads due rows of its lane only.
    index("notification_deliveries_bulk_due_idx")
      .on(t.nextAttemptAt, t.id)
      .where(
        sql`${t.lane} = 'bulk' AND ${t.status} IN ('pending', 'processing')`,
      ),
    index("notification_deliveries_batch_key_idx")
      .on(t.batchKey)
      .where(sql`${t.batchKey} IS NOT NULL`),
    check(
      "notification_deliveries_batch_is_bulk_email",
      sql`${t.batchKey} IS NULL OR (${t.lane} = 'bulk' AND ${t.channel} = 'email')`,
    ),
    check(
      "notification_deliveries_maybe_sent_has_batch",
      sql`${t.maybeSentAt} IS NULL OR ${t.batchKey} IS NOT NULL`,
    ),
    check(
      "notification_deliveries_revision_is_bulk",
      sql`${t.contentRevision} IS NULL OR ${t.lane} = 'bulk'`,
    ),
    check(
      "notification_deliveries_campaign_without_inbox",
      sql`${t.campaignId} IS NULL OR (${t.notificationId} IS NULL AND ${t.lane} = 'bulk' AND ${t.channel} = 'email')`,
    ),
    index("notification_deliveries_campaign_idx")
      .on(t.campaignId)
      .where(sql`${t.campaignId} IS NOT NULL`),
    foreignKey({
      name: "notification_deliveries_resend_of_delivery_id_fk",
      columns: [t.resendOfDeliveryId],
      foreignColumns: [t.id],
    }).onDelete("set null"),
  ],
);

/**
 * One "reservations are open" notice for a festival: the cron's, once per
 * opening time, or an admin's resend. Each is its own notification campaign,
 * so a resend reaches everyone again under its own dedupe key, and the bulk
 * lanes send its email and pushes by campaign.
 */
export const festivalReservationsOpenNotices = pgTable(
  "festival_reservations_open_notices",
  {
    campaignId: integer("campaign_id")
      .primaryKey()
      .references(() => notificationCampaigns.id, { onDelete: "cascade" }),
    festivalId: integer("festival_id")
      .notNull()
      .references(() => festivals.id, { onDelete: "cascade" }),
    trigger: reservationsOpenNoticeTriggerEnum("trigger").notNull(),
    /**
     * The opening it announced. The cron sends once per value, so moving
     * the date sends again when the new time comes.
     */
    reservationsStartDate: timestamp("reservations_start_date").notNull(),
    /** The environment that sent it: only its own lanes send its mail. */
    env: text("env").notNull(),
    /** The channels this send used. */
    email: boolean("email").default(true).notNull(),
    inApp: boolean("in_app").default(true).notNull(),
    push: boolean("push").default(true).notNull(),
    /** People reached, email rows queued, and devices pushed to. */
    recipients: integer("recipients").default(0).notNull(),
    emails: integer("emails").default(0).notNull(),
    pushes: integer("pushes").default(0).notNull(),
    createdByUserId: integer("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("festival_reservations_open_notices_automatic_unique")
      .on(t.festivalId, t.reservationsStartDate)
      .where(sql`${t.trigger} = 'automatic'`),
    index("festival_reservations_open_notices_festival_idx").on(
      t.festivalId,
      t.createdAt,
    ),
  ],
);

/**
 * One "stands still available" reminder an admin sent for a festival: to
 * participants who accepted its terms, or to every eligible verified
 * participant, and only to those with a stand they could still reserve. Each
 * is its own notification campaign, as a reservations-open notice is.
 */
export const festivalStandsAvailableReminders = pgTable(
  "festival_stands_available_reminders",
  {
    campaignId: integer("campaign_id")
      .primaryKey()
      .references(() => notificationCampaigns.id, { onDelete: "cascade" }),
    festivalId: integer("festival_id")
      .notNull()
      .references(() => festivals.id, { onDelete: "cascade" }),
    audience: standsAvailableAudienceEnum("audience").notNull(),
    /** The environment that sent it: only its own lanes send its mail. */
    env: text("env").notNull(),
    /** The channels this send used. */
    email: boolean("email").notNull(),
    inApp: boolean("in_app").notNull(),
    push: boolean("push").notNull(),
    /** People reached, email rows queued, and devices pushed to. */
    recipients: integer("recipients").default(0).notNull(),
    emails: integer("emails").default(0).notNull(),
    pushes: integer("pushes").default(0).notNull(),
    createdByUserId: integer("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("festival_stands_available_reminders_festival_idx").on(
      t.festivalId,
      t.createdAt,
    ),
  ],
);

export const notificationCampaignRecipients = pgTable(
  "notification_campaign_recipients",
  {
    id: serial("id").primaryKey(),
    campaignId: integer("campaign_id")
      .notNull()
      .references(() => notificationCampaigns.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: notificationCampaignRecipientStatusEnum("status")
      .default("pending")
      .notNull(),
    /** Why a recipient was left out, in the admin's words. */
    skippedReason: text("skipped_reason"),
    attempts: integer("attempts").default(0).notNull(),
    lastError: text("last_error"),
    ledgerEntryId: integer("ledger_entry_id").references(
      () => creditLedgerEntries.id,
      { onDelete: "restrict" },
    ),
    notificationId: integer("notification_id").references(
      () => notifications.id,
      { onDelete: "set null" },
    ),
    reversalEntryId: integer("reversal_entry_id").references(
      () => creditLedgerEntries.id,
      { onDelete: "restrict" },
    ),
    revokedAt: timestamp("revoked_at"),
    revokedByUserId: integer("revoked_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    processedAt: timestamp("processed_at"),
    /**
     * A comunicado's: how the person entered its audience. Every send-time
     * check allows by it, so a row without one is never sent.
     */
    source: campaignRecipientSourceEnum("source"),
    /**
     * A comunicado's: the "Enviar a más personas" that added this row, whose
     * channels and essential mark it is sent with; null for the original
     * send's snapshot.
     */
    resendId: integer("resend_id").references(() => comunicadoResends.id, {
      onDelete: "restrict",
    }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("notification_campaign_recipients_campaign_user_unique").on(
      t.campaignId,
      t.userId,
    ),
    index("notification_campaign_recipients_pending_idx")
      .on(t.campaignId)
      .where(sql`${t.status} = 'pending'`),
    index("notification_campaign_recipients_ledger_entry_idx").on(
      t.ledgerEntryId,
    ),
    check(
      "notification_campaign_recipients_skip_reason",
      sql`(${t.status} = 'skipped') = (${t.skippedReason} IS NOT NULL)`,
    ),
    check(
      "notification_campaign_recipients_revoked_was_granted",
      sql`${t.revokedAt} IS NULL OR (${t.status} = 'granted' AND ${t.reversalEntryId} IS NOT NULL)`,
    ),
  ],
);

/** How a contact entered a visitor comunicado's audience. */
export const campaignContactSourceEnum = pgEnum("campaign_contact_source", [
  /** In `visitors` (a guest order with the same address too). */
  "visitor",
  /** Only in `orders.guest_email`. */
  "guest_buyer",
  /** Outside production, an admin standing in for the visitors. */
  "staging_admin",
]);
export const campaignContactStatusEnum = pgEnum("campaign_contact_status", [
  /** Its email row was written. */
  "queued",
  "skipped",
]);

/**
 * A visitor comunicado's audience, frozen at send: one row per normalized
 * address, from visitors and guest merch buyers. Email only, so there is no
 * user, inbox item or push; `delivery_id` is its email row on the bulk lane.
 * The address is stored, so the report and the unsubscribe link keep working
 * whatever happens to the visitor or order it came from.
 */
export const notificationCampaignContacts = pgTable(
  "notification_campaign_contacts",
  {
    id: serial("id").primaryKey(),
    campaignId: integer("campaign_id")
      .notNull()
      .references(() => notificationCampaigns.id, { onDelete: "cascade" }),
    /** `lower(trim(email))`. */
    emailKey: text("email_key").notNull(),
    /** The address as mailed, trimmed. */
    email: text("email").notNull(),
    /** For the report: the visitor's or guest's first name. */
    name: text("name"),
    visitorId: integer("visitor_id").references(() => visitors.id, {
      onDelete: "set null",
    }),
    source: campaignContactSourceEnum("source").notNull(),
    status: campaignContactStatusEnum("status").notNull(),
    /** Why it was left out, in the admin's words. */
    skippedReason: text("skipped_reason"),
    deliveryId: integer("delivery_id").references(
      () => notificationDeliveries.id,
      { onDelete: "set null" },
    ),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("notification_campaign_contacts_campaign_email_unique").on(
      t.campaignId,
      t.emailKey,
    ),
    uniqueIndex("notification_campaign_contacts_delivery_unique").on(
      t.deliveryId,
    ),
    index("notification_campaign_contacts_visitor_idx").on(t.visitorId),
    check(
      "notification_campaign_contacts_skip_reason",
      sql`(${t.status} = 'skipped') = (${t.skippedReason} IS NOT NULL)`,
    ),
    check(
      "notification_campaign_contacts_email_key_normalized",
      sql`${t.emailKey} = lower(trim(${t.emailKey})) and ${t.emailKey} <> ''`,
    ),
  ],
);

export const notificationCampaignsRelations = relations(
  notificationCampaigns,
  ({ one, many }) => ({
    createdBy: one(users, {
      fields: [notificationCampaigns.createdByUserId],
      references: [users.id],
    }),
    creditGift: one(creditGiftDetails),
    recipients: many(notificationCampaignRecipients),
  }),
);

export const creditGiftDetailsRelations = relations(
  creditGiftDetails,
  ({ one }) => ({
    campaign: one(notificationCampaigns, {
      fields: [creditGiftDetails.campaignId],
      references: [notificationCampaigns.id],
    }),
  }),
);

export const notificationsRelations = relations(
  notifications,
  ({ one, many }) => ({
    user: one(users, {
      fields: [notifications.userId],
      references: [users.id],
    }),
    campaign: one(notificationCampaigns, {
      fields: [notifications.campaignId],
      references: [notificationCampaigns.id],
    }),
    deliveries: many(notificationDeliveries),
  }),
);

export const notificationDeliveriesRelations = relations(
  notificationDeliveries,
  ({ one }) => ({
    notification: one(notifications, {
      fields: [notificationDeliveries.notificationId],
      references: [notifications.id],
    }),
  }),
);

export const notificationCampaignRecipientsRelations = relations(
  notificationCampaignRecipients,
  ({ one }) => ({
    campaign: one(notificationCampaigns, {
      fields: [notificationCampaignRecipients.campaignId],
      references: [notificationCampaigns.id],
    }),
    user: one(users, {
      fields: [notificationCampaignRecipients.userId],
      references: [users.id],
    }),
    notification: one(notifications, {
      fields: [notificationCampaignRecipients.notificationId],
      references: [notifications.id],
    }),
  }),
);

/**
 * How a saved list chooses its people: a filter re-evaluated every time the
 * list is used, or a fixed, hand-picked group.
 */
export const distributionListKindEnum = pgEnum("distribution_list_kind", [
  "filter",
  "fixed",
]);

/**
 * Groups of participants admins save, for comunicados and credit gifts.
 * "Confirmados · <festival>" lists are not rows: they are computed from the
 * festival's accepted reservations each time they are used. Lists are
 * archived, never deleted, and archiving frees the name.
 */
export const distributionLists = pgTable(
  "distribution_lists",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    /** For admins only. */
    description: text("description"),
    /** Never changes after creation. */
    kind: distributionListKindEnum("kind").notNull(),
    /** A filter list's criteria (`DistributionListFilterV1`); null when fixed. */
    filter: jsonb("filter").$type<Record<string, unknown>>(),
    createdByUserId: integer("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    updatedByUserId: integer("updated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    archivedAt: timestamp("archived_at"),
    /**
     * A copy of a computed audience ("Confirmados · <festival>" or a filter
     * list) remembers where it came from, so "Traer nuevos" can resolve it
     * again. At most one of the two is set; both go null if the origin is
     * deleted, and `originName` still says what it was.
     */
    originFestivalId: integer("origin_festival_id").references(
      () => festivals.id,
      { onDelete: "set null" },
    ),
    originListId: integer("origin_list_id").references(
      (): AnyPgColumn => distributionLists.id,
      { onDelete: "set null" },
    ),
    /** The origin's name when copied; null for a list that is not a copy. */
    originName: text("origin_name"),
    /** When the copy was made; set exactly when `originName` is. */
    copiedAt: timestamp("copied_at"),
    /** The last "Traer nuevos"; null until the first one. */
    lastPulledAt: timestamp("last_pulled_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("distribution_lists_name_unique")
      .on(sql`lower(btrim(${t.name}))`)
      .where(sql`${t.archivedAt} IS NULL`),
    check(
      "distribution_lists_filter_per_kind",
      sql`(${t.kind} = 'filter') = (${t.filter} IS NOT NULL)`,
    ),
    check(
      "distribution_lists_name_length",
      sql`char_length(btrim(${t.name})) BETWEEN 1 AND 60`,
    ),
    check(
      "distribution_lists_description_length",
      sql`${t.description} IS NULL OR char_length(${t.description}) <= 200`,
    ),
    // Only a fixed list is a copy; a copy has one origin at most, and its
    // name and date; a list that is not a copy has no pull either.
    check(
      "distribution_lists_origin",
      sql`num_nonnulls(${t.originFestivalId}, ${t.originListId}) <= 1
        AND (${t.originName} IS NULL) = (${t.copiedAt} IS NULL)
        AND (${t.originName} IS NOT NULL OR (${t.originFestivalId} IS NULL AND ${t.originListId} IS NULL AND ${t.lastPulledAt} IS NULL))
        AND (${t.originName} IS NULL OR ${t.kind} = 'fixed')`,
    ),
  ],
);

/** The people of a fixed list. A filter list never has members. */
export const distributionListMembers = pgTable(
  "distribution_list_members",
  {
    listId: integer("list_id")
      .notNull()
      .references(() => distributionLists.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    addedByUserId: integer("added_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.listId, t.userId] }),
    // Deleting a user cascades here; without it that scans the table.
    index("distribution_list_members_user_idx").on(t.userId),
  ],
);

/**
 * People removed by hand from a copy of a computed audience. "Traer nuevos"
 * leaves them out unless the admin asks for them; adding one back by hand
 * forgets the removal.
 */
export const distributionListRemovals = pgTable(
  "distribution_list_removals",
  {
    listId: integer("list_id")
      .notNull()
      .references(() => distributionLists.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    removedByUserId: integer("removed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    removedAt: timestamp("removed_at").defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.listId, t.userId] }),
    // Deleting a user cascades here; without it that scans the table.
    index("distribution_list_removals_user_idx").on(t.userId),
  ],
);

/**
 * Who a comunicado is for: participants with an account (inbox, email,
 * push) or visitors and guest buyers without one (email only, under
 * "Novedades"). Never both.
 */
export const comunicadoAudienceKindEnum = pgEnum("comunicado_audience_kind", [
  "users",
  "visitors",
]);

/**
 * Which visitors a visitor comunicado reaches (§L8): every contact, or only
 * those who checked in at one festival.
 */
export const comunicadoVisitorScopeEnum = pgEnum("comunicado_visitor_scope", [
  "all",
  "festival_checkin",
]);

export const comunicadoStatusEnum = pgEnum("comunicado_status", [
  "draft",
  "scheduled",
  // The send has started.
  "sent",
]);

/** A button path stays inside Glitter: no "//host", "/\\host" or whitespace. */
const comunicadoActionPathSafe = (path: SQL | AnyPgColumn) =>
  sql`(left(${path}, 1) = '/' AND substr(${path}, 2, 1) NOT IN ('/', E'\\\\') AND ${path} !~ '[[:cntrl:][:space:]]')`;

/**
 * Announcements admins write to participants (docs/IMPLEMENTATION-comunicados.md
 * A4). The row is the working copy; what was sent lives in
 * `comunicado_revisions`. Content CHECKs skip drafts, so an autosave halfway
 * through a field always saves; a draft is validated in code before it goes
 * anywhere.
 */
export const comunicados = pgTable(
  "comunicados",
  {
    id: serial("id").primaryKey(),
    status: comunicadoStatusEnum("status").default("draft").notNull(),
    /** Bumped by every write, for compare-and-set. */
    version: integer("version").default(1).notNull(),
    /**
     * The last autosave's key, so a retry of a save whose response was lost
     * reads as saved rather than as another tab's change.
     */
    autosaveKey: text("autosave_key"),
    title: text("title").default("").notNull(),
    /** BlockNote blocks. */
    doc: jsonb("doc")
      .$type<unknown[]>()
      .default(sql`'[]'::jsonb`)
      .notNull(),
    actionLabel: text("action_label"),
    actionPath: text("action_path"),
    /**
     * Optional line for the lock screen and the email preheader; without it
     * the push says "Tocá para ver el detalle." and the preheader is the text.
     */
    previewText: text("preview_text"),
    sendEmail: boolean("send_email").default(true).notNull(),
    sendPush: boolean("send_push").default(false).notNull(),
    /** Users or visitors; a visitor comunicado is email only. */
    audienceKind: comunicadoAudienceKindEnum("audience_kind")
      .default("users")
      .notNull(),
    audience: jsonb("audience")
      .$type<{ festivals: number[]; lists: number[]; people: number[] }>()
      .default(sql`'{"festivals":[],"lists":[],"people":[]}'::jsonb`)
      .notNull(),
    /**
     * Read only when `audience_kind` is `visitors` (§L8). A participant
     * comunicado keeps whatever is here, as a visitor one keeps `audience`.
     */
    visitorScope: comunicadoVisitorScopeEnum("visitor_scope")
      .default("all")
      .notNull(),
    /** The festival of a `festival_checkin` scope. */
    visitorFestivalId: integer("visitor_festival_id").references(
      () => festivals.id,
      { onDelete: "restrict" },
    ),
    /**
     * "Es una encuesta sobre este festival": also reaches whoever left
     * "Quiero recibir novedades" unticked. Never an unsubscribe.
     */
    visitorSurvey: boolean("visitor_survey").default(false).notNull(),
    essential: boolean("essential").default(false).notNull(),
    /** Why, for the team only. */
    essentialReason: text("essential_reason"),
    /** Permanent: deleting this admin's profile is refused. */
    essentialConfirmedByUserId: integer(
      "essential_confirmed_by_user_id",
    ).references(() => users.id, { onDelete: "restrict" }),
    essentialConfirmedAt: timestamp("essential_confirmed_at"),
    /** Naive UTC, picked in America/La_Paz. */
    scheduledAt: timestamp("scheduled_at"),
    scheduledByUserId: integer("scheduled_by_user_id").references(
      () => users.id,
      { onDelete: "set null" },
    ),
    scheduleMissedAt: timestamp("schedule_missed_at"),
    scheduleMissedReason: text("schedule_missed_reason"),
    scheduleMissedDetail: text("schedule_missed_detail"),
    campaignId: integer("campaign_id").references(
      () => notificationCampaigns.id,
      { onDelete: "restrict" },
    ),
    currentRevision: integer("current_revision"),
    /** Frozen at send. */
    audienceSummary: jsonb("audience_summary").$type<Record<string, unknown>>(),
    sentAt: timestamp("sent_at"),
    sentByUserId: integer("sent_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    retractedAt: timestamp("retracted_at"),
    retractedByUserId: integer("retracted_by_user_id").references(
      () => users.id,
      { onDelete: "set null" },
    ),
    retractReason: text("retract_reason"),
    createdByUserId: integer("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    updatedByUserId: integer("updated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("comunicados_campaign_id_unique").on(t.campaignId),
    index("comunicados_scheduled_idx")
      .on(t.scheduledAt)
      .where(sql`${t.status} = 'scheduled'`),
    index("comunicados_status_updated_idx").on(t.status, t.updatedAt),
    check(
      "comunicados_sent_has_campaign",
      sql`(${t.status} = 'sent') = (${t.campaignId} IS NOT NULL)`,
    ),
    check(
      "comunicados_sent_has_revision",
      sql`(${t.status} = 'sent') = (${t.currentRevision} IS NOT NULL)`,
    ),
    check(
      "comunicados_schedule_matches",
      sql`(${t.status} <> 'scheduled' OR ${t.scheduledAt} IS NOT NULL) AND (${t.status} <> 'draft' OR ${t.scheduledAt} IS NULL)`,
    ),
    check(
      "comunicados_missed_only_draft",
      sql`${t.scheduleMissedAt} IS NULL OR ${t.status} = 'draft'`,
    ),
    check(
      "comunicados_missed_reason",
      sql`(${t.scheduleMissedAt} IS NULL) = (${t.scheduleMissedReason} IS NULL) AND (${t.scheduleMissedReason} IS NULL OR ${t.scheduleMissedReason} IN ('late', 'too_large', 'empty', 'invalid', 'sender_not_admin'))`,
    ),
    check(
      "comunicados_retracted_was_sent",
      sql`${t.retractedAt} IS NULL OR ${t.status} = 'sent'`,
    ),
    check(
      "comunicados_retract_reason",
      sql`(${t.retractedAt} IS NULL) = (${t.retractReason} IS NULL)`,
    ),
    check(
      "comunicados_essential",
      sql`${t.status} = 'draft' OR NOT ${t.essential} OR (${t.sendEmail} AND ${t.essentialReason} IS NOT NULL)`,
    ),
    check(
      "comunicados_essential_confirmed",
      sql`(${t.essentialConfirmedAt} IS NULL) = (${t.essentialConfirmedByUserId} IS NULL) AND (${t.essentialConfirmedAt} IS NULL OR ${t.essential})`,
    ),
    check(
      "comunicados_essential_recorded",
      sql`${t.status} <> 'sent' OR NOT ${t.essential} OR ${t.essentialConfirmedAt} IS NOT NULL`,
    ),
    check(
      "comunicados_visitors_email_only",
      sql`${t.status} = 'draft' OR ${t.audienceKind} = 'users' OR (${t.sendEmail} AND NOT ${t.sendPush} AND NOT ${t.essential})`,
    ),
    check(
      "comunicados_visitor_scope_fields",
      sql`${t.visitorScope} = 'festival_checkin' OR (${t.visitorFestivalId} IS NULL AND NOT ${t.visitorSurvey})`,
    ),
    check(
      "comunicados_visitor_scope_festival",
      sql`${t.status} = 'draft' OR ${t.visitorScope} = 'all' OR ${t.visitorFestivalId} IS NOT NULL`,
    ),
    check(
      "comunicados_action_pair",
      sql`${t.status} = 'draft' OR ((${t.actionLabel} IS NULL) = (${t.actionPath} IS NULL))`,
    ),
    check(
      "comunicados_action_path_safe",
      sql`${t.status} = 'draft' OR ${t.actionPath} IS NULL OR ${comunicadoActionPathSafe(t.actionPath)}`,
    ),
  ],
);

/**
 * What a comunicado said at each point after it started sending: revision 1
 * at the send, one more per edit. Never updated. RESTRICT, so a sent
 * comunicado cannot be deleted.
 */
export const comunicadoRevisions = pgTable(
  "comunicado_revisions",
  {
    comunicadoId: integer("comunicado_id")
      .notNull()
      .references(() => comunicados.id, { onDelete: "restrict" }),
    revision: integer("revision").notNull(),
    title: text("title").notNull(),
    /** The normalized document. */
    doc: jsonb("doc").$type<unknown[]>().notNull(),
    /** Rendered on the server for the inbox detail. */
    html: text("html").notNull(),
    /** Plain text without URLs. */
    text: text("text").notNull(),
    actionLabel: text("action_label"),
    actionPath: text("action_path"),
    /** Trimmed, one line; null when the sender wrote none. */
    previewText: text("preview_text"),
    /** Internal. Null on revision 1; required on an essential edit. */
    editNote: text("edit_note"),
    createdByUserId: integer("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    // An edit waits for a lock first, so the time it was written is the clock's.
    createdAt: timestamp("created_at")
      .default(sql`clock_timestamp()`)
      .notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.comunicadoId, t.revision] }),
    check("comunicado_revisions_revision_positive", sql`${t.revision} >= 1`),
    check(
      "comunicado_revisions_title_length",
      sql`char_length(${t.title}) BETWEEN 1 AND 80`,
    ),
    check(
      "comunicado_revisions_action_pair",
      sql`(${t.actionLabel} IS NULL) = (${t.actionPath} IS NULL)`,
    ),
    check(
      "comunicado_revisions_action_path_safe",
      sql`${t.actionPath} IS NULL OR ${comunicadoActionPathSafe(t.actionPath)}`,
    ),
    check(
      "comunicado_revisions_preview_text_length",
      sql`${t.previewText} IS NULL OR char_length(${t.previewText}) BETWEEN 1 AND 120`,
    ),
    check(
      "comunicado_revisions_edit_note_length",
      sql`${t.editNote} IS NULL OR char_length(${t.editNote}) <= 300`,
    ),
  ],
);

/**
 * "Enviar a más personas" (docs/IMPLEMENTATION-comunicados.md G10): each
 * time a sent comunicado was delivered to people who had not got it, with the
 * channels and the essential mark those people's rows are sent with, and the
 * counts at that moment. Its recipient rows point here (`resend_id`). Never
 * updated; RESTRICT, like the revisions, so the record stays.
 */
export const comunicadoResends = pgTable(
  "comunicado_resends",
  {
    id: serial("id").primaryKey(),
    comunicadoId: integer("comunicado_id")
      .notNull()
      .references(() => comunicados.id, { onDelete: "restrict" }),
    /** Minted when the dialog opens, so a double submit is one resend. */
    requestKey: text("request_key").notNull(),
    /** The original audience was re-resolved for people new to it. */
    includesAudience: boolean("includes_audience").notNull(),
    /** People picked by name for this resend. */
    people: jsonb("people")
      .$type<number[]>()
      .default(sql`'[]'::jsonb`)
      .notNull(),
    sendEmail: boolean("send_email").notNull(),
    sendPush: boolean("send_push").notNull(),
    /**
     * Its email lifts the Anuncios opt-out, as the original's did: only for
     * the festival's newcomers, by email, inside the 7-day window (B7).
     */
    essential: boolean("essential").default(false).notNull(),
    /** Permanent, as the send's: deleting this admin's profile is refused. */
    essentialConfirmedByUserId: integer(
      "essential_confirmed_by_user_id",
    ).references(() => users.id, { onDelete: "restrict" }),
    /** The revision current when it was confirmed; the fan-out sends the current one. */
    revision: integer("revision").notNull(),
    /** Counts at the resend (`ComunicadoResendSummary`). */
    summary: jsonb("summary").$type<Record<string, unknown>>().notNull(),
    createdByUserId: integer("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("comunicado_resends_request_key_unique").on(t.requestKey),
    index("comunicado_resends_comunicado_idx").on(t.comunicadoId, t.id),
    check(
      "comunicado_resends_has_target",
      sql`${t.includesAudience} OR jsonb_array_length(${t.people}) > 0`,
    ),
    check(
      "comunicado_resends_essential",
      sql`NOT ${t.essential} OR (${t.sendEmail} AND ${t.includesAudience} AND jsonb_array_length(${t.people}) = 0)`,
    ),
    check(
      "comunicado_resends_essential_confirmed",
      sql`${t.essential} = (${t.essentialConfirmedByUserId} IS NOT NULL)`,
    ),
  ],
);

export const impersonationEndReasonEnum = pgEnum("impersonation_end_reason", [
  /** The admin tapped Salir before the view ran out. */
  "exited",
  /** The Clerk session the view was bound to ended (the admin signed out). */
  "signed_out",
]);

/**
 * "Entrar como participante" (docs/PLAN-impersonation.md): one row per time a
 * global admin viewed the app as a participant. It is both the live state the
 * view cookie points at and the audit of who looked at whose account, when,
 * for how long, and how many writes the read-only guard refused meanwhile.
 *
 * A row whose `ended_at` is null and whose `expires_at` has passed reads as
 * expired; nothing has to run to mark it. Only the token's SHA-256 is kept, so
 * a database read cannot be turned into a working cookie.
 */
export const impersonationSessions = pgTable(
  "impersonation_sessions",
  {
    id: serial("id").primaryKey(),
    adminUserId: integer("admin_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    subjectUserId: integer("subject_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    /** Kept as text so the audit still names both people once a row is gone. */
    adminClerkId: text("admin_clerk_id").notNull(),
    subjectClerkId: text("subject_clerk_id").notNull(),
    /** The Clerk session the view is bound to: no other session can use it. */
    adminClerkSessionId: text("admin_clerk_session_id").notNull(),
    tokenHash: text("token_hash").unique().notNull(),
    startedAt: timestamp("started_at").defaultNow().notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    endedAt: timestamp("ended_at"),
    endReason: impersonationEndReasonEnum("end_reason"),
    blockedWrites: integer("blocked_writes").default(0).notNull(),
    /** The admin page the view was started from, where Salir returns to. */
    returnTo: text("return_to"),
  },
  (t) => [
    index("impersonation_sessions_admin_started_idx").on(
      t.adminUserId,
      t.startedAt,
    ),
    index("impersonation_sessions_subject_started_idx").on(
      t.subjectUserId,
      t.startedAt,
    ),
    check(
      "impersonation_sessions_end_pair",
      sql`(${t.endedAt} IS NULL) = (${t.endReason} IS NULL)`,
    ),
    check(
      "impersonation_sessions_expires_after_start",
      sql`${t.expiresAt} > ${t.startedAt}`,
    ),
    check(
      "impersonation_sessions_not_self",
      sql`${t.adminClerkId} <> ${t.subjectClerkId}`,
    ),
    check(
      "impersonation_sessions_blocked_writes_nonnegative",
      sql`${t.blockedWrites} >= 0`,
    ),
    check(
      "impersonation_sessions_return_to_dashboard",
      sql`${t.returnTo} IS NULL OR (${t.returnTo} LIKE '/dashboard%' AND ${t.returnTo} NOT LIKE '//%')`,
    ),
  ],
);

export const impersonationSessionsRelations = relations(
  impersonationSessions,
  ({ one }) => ({
    admin: one(users, {
      fields: [impersonationSessions.adminUserId],
      references: [users.id],
      relationName: "impersonationsAsAdmin",
    }),
    subject: one(users, {
      fields: [impersonationSessions.subjectUserId],
      references: [users.id],
      relationName: "impersonationsAsSubject",
    }),
  }),
);
/**
 * Volunteer recruitment (`/voluntarios`).
 *
 * Roles and shifts are configured per festival and read by the public page,
 * the form, the confirmation email and the admin. They are never deleted once
 * an application references them: `is_active = false` hides them from the
 * public form and keeps them on the applications that chose them. The foreign
 * keys from applications are `no action`, so a delete of a referenced role or
 * shift fails instead of silently dropping what an applicant picked.
 *
 * Times are `timestamp` holding UTC wall-clock, like every other column here;
 * the festival's own clock (America/La_Paz) is applied when they are shown.
 */
export const volunteerApplicationStatusEnum = pgEnum(
  "volunteer_application_status",
  ["pending", "accepted", "rejected", "waitlist"],
);

export const volunteerReferralSourceEnum = pgEnum("volunteer_referral_source", [
  "instagram",
  "tiktok",
  "friends",
  "university",
  "other",
]);

export const volunteerRoles = pgTable(
  "volunteer_roles",
  {
    id: serial("id").primaryKey(),
    festivalId: integer("festival_id")
      .notNull()
      .references(() => festivals.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** One line, shown on the role's card. */
    description: text("description").notNull(),
    sortOrder: integer("sort_order").default(0).notNull(),
    isActive: boolean("is_active").default(true).notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("volunteer_roles_festival_name_unique").on(
      t.festivalId,
      t.name,
    ),
    index("volunteer_roles_festival_idx").on(t.festivalId, t.sortOrder),
    unique("volunteer_roles_id_festival_id_unique").on(t.id, t.festivalId),
  ],
);

export const volunteerShifts = pgTable(
  "volunteer_shifts",
  {
    id: serial("id").primaryKey(),
    festivalId: integer("festival_id")
      .notNull()
      .references(() => festivals.id, { onDelete: "cascade" }),
    /** What the shift is for ("Montaje", "Festival (turno A)"). */
    label: text("label").notNull(),
    startsAt: timestamp("starts_at").notNull(),
    endsAt: timestamp("ends_at").notNull(),
    /** How many volunteers the shift needs; 0 while undecided. */
    neededHeadcount: integer("needed_headcount").default(0).notNull(),
    sortOrder: integer("sort_order").default(0).notNull(),
    isActive: boolean("is_active").default(true).notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("volunteer_shifts_festival_idx").on(t.festivalId, t.sortOrder),
    unique("volunteer_shifts_id_festival_id_unique").on(t.id, t.festivalId),
    check(
      "volunteer_shifts_ends_after_start",
      sql`${t.endsAt} > ${t.startsAt}`,
    ),
    check(
      "volunteer_shifts_needed_headcount_nonnegative",
      sql`${t.neededHeadcount} >= 0`,
    ),
  ],
);

/**
 * One row per festival that runs a volunteer call. The public page shows the
 * call with the latest closing date; after `applications_close_at` it shows
 * "Convocatoria cerrada" and the server refuses new applications.
 */
export const volunteerCallSettings = pgTable("volunteer_call_settings", {
  id: serial("id").primaryKey(),
  festivalId: integer("festival_id")
    .notNull()
    .unique()
    .references(() => festivals.id, { onDelete: "cascade" }),
  applicationsCloseAt: timestamp("applications_close_at").notNull(),
  /**
   * The induction every volunteer attends, as a La Paz calendar date; null
   * until it is scheduled ("fecha por confirmar").
   */
  inductionDate: date("induction_date"),
  /** Its start on La Paz's clock ("18:00"); null when only the day is known. */
  inductionTime: time("induction_time"),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const volunteerApplications = pgTable(
  "volunteer_applications",
  {
    id: serial("id").primaryKey(),
    festivalId: integer("festival_id")
      .notNull()
      .references(() => festivals.id, { onDelete: "cascade" }),
    fullName: text("full_name").notNull(),
    birthdate: date("birthdate").notNull(),
    phone: text("phone").notNull(),
    /** Trimmed and lowercased; one application per email and festival. */
    email: text("email").notNull(),
    zone: text("zone"),
    firstChoiceRoleId: integer("first_choice_role_id").notNull(),
    secondChoiceRoleId: integer("second_choice_role_id").notNull(),
    /** Keys from VOLUNTEER_EXPERIENCE_OPTIONS (app/lib/volunteers). */
    experience: text("experience")
      .array()
      .default(sql`'{}'::text[]`)
      .notNull(),
    experienceNotes: text("experience_notes"),
    portfolio: text("portfolio"),
    motivation: text("motivation").notNull(),
    emergencyContactName: text("emergency_contact_name").notNull(),
    emergencyContactPhone: text("emergency_contact_phone").notNull(),
    referralSource: volunteerReferralSourceEnum("referral_source").notNull(),
    /**
     * The two required consents (shift commitment and induction, data
     * processing) are given together; this is when, and which privacy note
     * the applicant was shown.
     */
    consentedAt: timestamp("consented_at").notNull(),
    privacyNoticeVersion: text("privacy_notice_version").notNull(),
    /**
     * Optional: whether they authorised use of their image in festival photos
     * and videos ("Autorizó" / "No autorizó"). Never required to apply.
     */
    imageConsent: boolean("image_consent").default(false).notNull(),
    status: volunteerApplicationStatusEnum("status")
      .default("pending")
      .notNull(),
    assignedRoleId: integer("assigned_role_id"),
    adminNotes: text("admin_notes"),
    /**
     * The admin who last changed the status, assignment or notes, and when.
     * Null until someone reviews it; kept (as null) if that user is deleted.
     */
    reviewedByUserId: integer("reviewed_by_user_id").references(
      () => users.id,
      { onDelete: "set null" },
    ),
    reviewedAt: timestamp("reviewed_at"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("volunteer_applications_festival_email_unique").on(
      t.festivalId,
      t.email,
    ),
    index("volunteer_applications_festival_status_idx").on(
      t.festivalId,
      t.status,
    ),
    unique("volunteer_applications_id_festival_id_unique").on(
      t.id,
      t.festivalId,
    ),
    // Every role an application names belongs to the application's festival.
    foreignKey({
      name: "volunteer_applications_first_choice_role_festival_fk",
      columns: [t.firstChoiceRoleId, t.festivalId],
      foreignColumns: [volunteerRoles.id, volunteerRoles.festivalId],
    }),
    foreignKey({
      name: "volunteer_applications_second_choice_role_festival_fk",
      columns: [t.secondChoiceRoleId, t.festivalId],
      foreignColumns: [volunteerRoles.id, volunteerRoles.festivalId],
    }),
    foreignKey({
      name: "volunteer_applications_assigned_role_festival_fk",
      columns: [t.assignedRoleId, t.festivalId],
      foreignColumns: [volunteerRoles.id, volunteerRoles.festivalId],
    }),
    check(
      "volunteer_applications_distinct_role_choices",
      sql`${t.firstChoiceRoleId} <> ${t.secondChoiceRoleId}`,
    ),
    check(
      "volunteer_applications_email_normalized",
      sql`${t.email} = lower(btrim(${t.email}))`,
    ),
    check(
      "volunteer_applications_motivation_length",
      sql`char_length(${t.motivation}) <= 500`,
    ),
  ],
);

/** The shifts an applicant said they can do. */
export const volunteerApplicationAvailableShifts = pgTable(
  "volunteer_application_available_shifts",
  {
    applicationId: integer("application_id").notNull(),
    shiftId: integer("shift_id").notNull(),
    /** The application's festival; the shift must belong to it too. */
    festivalId: integer("festival_id").notNull(),
    /**
     * False for the shifts the applicant marked on the form; true for one an
     * admin added since (volunteer_availability_changes says who and when).
     */
    addedByAdmin: boolean("added_by_admin").default(false).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.applicationId, t.shiftId] }),
    index("volunteer_application_available_shifts_shift_idx").on(t.shiftId),
    foreignKey({
      name: "volunteer_application_available_shifts_application_fk",
      columns: [t.applicationId, t.festivalId],
      foreignColumns: [
        volunteerApplications.id,
        volunteerApplications.festivalId,
      ],
    }).onDelete("cascade"),
    foreignKey({
      name: "volunteer_application_available_shifts_shift_fk",
      columns: [t.shiftId, t.festivalId],
      foreignColumns: [volunteerShifts.id, volunteerShifts.festivalId],
    }),
  ],
);

/** The shifts an admin assigned to an applicant (PR 2). */
export const volunteerApplicationAssignedShifts = pgTable(
  "volunteer_application_assigned_shifts",
  {
    applicationId: integer("application_id").notNull(),
    shiftId: integer("shift_id").notNull(),
    /** The application's festival; the shift must belong to it too. */
    festivalId: integer("festival_id").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.applicationId, t.shiftId] }),
    index("volunteer_application_assigned_shifts_shift_idx").on(t.shiftId),
    foreignKey({
      name: "volunteer_application_assigned_shifts_application_fk",
      columns: [t.applicationId, t.festivalId],
      foreignColumns: [
        volunteerApplications.id,
        volunteerApplications.festivalId,
      ],
    }).onDelete("cascade"),
    foreignKey({
      name: "volunteer_application_assigned_shifts_shift_fk",
      columns: [t.shiftId, t.festivalId],
      foreignColumns: [volunteerShifts.id, volunteerShifts.festivalId],
    }),
  ],
);

/**
 * Every admin change to the shifts an applicant can cover: who, when, what
 * was added and removed, the assignments the removal took with it, and an
 * optional reason ("lo pidió por WhatsApp"). Shift ids, not foreign keys:
 * shifts are never deleted, and the log reads as it was.
 */
export const volunteerAvailabilityChanges = pgTable(
  "volunteer_availability_changes",
  {
    id: serial("id").primaryKey(),
    applicationId: integer("application_id").notNull(),
    festivalId: integer("festival_id").notNull(),
    changedByUserId: integer("changed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    addedShiftIds: integer("added_shift_ids")
      .array()
      .default(sql`'{}'::int[]`)
      .notNull(),
    removedShiftIds: integer("removed_shift_ids")
      .array()
      .default(sql`'{}'::int[]`)
      .notNull(),
    /** Removed shifts the applicant was assigned to; unassigned on save. */
    unassignedShiftIds: integer("unassigned_shift_ids")
      .array()
      .default(sql`'{}'::int[]`)
      .notNull(),
    reason: text("reason"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("volunteer_availability_changes_application_idx").on(
      t.applicationId,
      t.createdAt,
    ),
    foreignKey({
      name: "volunteer_availability_changes_application_fk",
      columns: [t.applicationId, t.festivalId],
      foreignColumns: [
        volunteerApplications.id,
        volunteerApplications.festivalId,
      ],
    }).onDelete("cascade"),
    check(
      "volunteer_availability_changes_reason_length",
      sql`char_length(${t.reason}) <= 300`,
    ),
  ],
);

/**
 * The team's internal notes on an application, one row per note, oldest
 * first. Older notes live in volunteer_applications.admin_notes.
 */
export const volunteerApplicationNotes = pgTable(
  "volunteer_application_notes",
  {
    id: serial("id").primaryKey(),
    applicationId: integer("application_id").notNull(),
    festivalId: integer("festival_id").notNull(),
    authorUserId: integer("author_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    body: text("body").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("volunteer_application_notes_application_idx").on(
      t.applicationId,
      t.createdAt,
    ),
    foreignKey({
      name: "volunteer_application_notes_application_fk",
      columns: [t.applicationId, t.festivalId],
      foreignColumns: [
        volunteerApplications.id,
        volunteerApplications.festivalId,
      ],
    }).onDelete("cascade"),
    check(
      "volunteer_application_notes_body_length",
      sql`char_length(${t.body}) between 1 and 2000`,
    ),
  ],
);

export const volunteerRolesRelations = relations(volunteerRoles, ({ one }) => ({
  festival: one(festivals, {
    fields: [volunteerRoles.festivalId],
    references: [festivals.id],
  }),
}));

export const volunteerShiftsRelations = relations(
  volunteerShifts,
  ({ one }) => ({
    festival: one(festivals, {
      fields: [volunteerShifts.festivalId],
      references: [festivals.id],
    }),
  }),
);

export const volunteerApplicationsRelations = relations(
  volunteerApplications,
  ({ one, many }) => ({
    festival: one(festivals, {
      fields: [volunteerApplications.festivalId],
      references: [festivals.id],
    }),
    firstChoiceRole: one(volunteerRoles, {
      fields: [volunteerApplications.firstChoiceRoleId],
      references: [volunteerRoles.id],
    }),
    secondChoiceRole: one(volunteerRoles, {
      fields: [volunteerApplications.secondChoiceRoleId],
      references: [volunteerRoles.id],
    }),
    assignedRole: one(volunteerRoles, {
      fields: [volunteerApplications.assignedRoleId],
      references: [volunteerRoles.id],
    }),
    availableShifts: many(volunteerApplicationAvailableShifts),
    assignedShifts: many(volunteerApplicationAssignedShifts),
  }),
);

export const volunteerApplicationAvailableShiftsRelations = relations(
  volunteerApplicationAvailableShifts,
  ({ one }) => ({
    application: one(volunteerApplications, {
      fields: [volunteerApplicationAvailableShifts.applicationId],
      references: [volunteerApplications.id],
    }),
    shift: one(volunteerShifts, {
      fields: [volunteerApplicationAvailableShifts.shiftId],
      references: [volunteerShifts.id],
    }),
  }),
);

export const volunteerApplicationAssignedShiftsRelations = relations(
  volunteerApplicationAssignedShifts,
  ({ one }) => ({
    application: one(volunteerApplications, {
      fields: [volunteerApplicationAssignedShifts.applicationId],
      references: [volunteerApplications.id],
    }),
    shift: one(volunteerShifts, {
      fields: [volunteerApplicationAssignedShifts.shiftId],
      references: [volunteerShifts.id],
    }),
  }),
);

/* ------------------------------------------------------------------ */
/* Festival credentials (docs/PLAN-credenciales.md §5)                 */
/* ------------------------------------------------------------------ */

export const credentialGroupEnum = pgEnum("credential_group", [
  "illustration",
  "entrepreneurship",
  "gastronomy",
  "external",
  "volunteer",
  "staff",
]);

export const credentialNamingModeEnum = pgEnum("credential_naming_mode", [
  "one_per_participant",
  "all_named",
  "none",
]);

/**
 * A festival's own credential rule for one group. No row means the group uses
 * `DEFAULT_CREDENTIAL_RULES` (app/lib/credentials/definitions.ts). The naming
 * mode is only read for the three stand categories.
 */
export const festivalCredentialRules = pgTable(
  "festival_credential_rules",
  {
    festivalId: integer("festival_id")
      .notNull()
      .references(() => festivals.id, { onDelete: "cascade" }),
    group: credentialGroupEnum("group").notNull(),
    quantity: smallint("quantity").notNull(),
    namingMode: credentialNamingModeEnum("naming_mode"),
    updatedByUserId: integer("updated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    primaryKey({
      name: "festival_credential_rules_pk",
      columns: [t.festivalId, t.group],
    }),
    check(
      "festival_credential_rules_quantity_range",
      sql`${t.quantity} BETWEEN 0 AND 20`,
    ),
  ],
);

/**
 * The total credentials of one external participant in one festival, in place
 * of the per-stand rule. `stands_at_override` is how many counted stands the
 * participant had when it was saved, so a later change can be flagged.
 */
export const festivalExternalCredentialOverrides = pgTable(
  "festival_external_credential_overrides",
  {
    festivalId: integer("festival_id")
      .notNull()
      .references(() => festivals.id, { onDelete: "cascade" }),
    externalParticipantId: integer("external_participant_id")
      .notNull()
      .references(() => externalParticipants.id, { onDelete: "cascade" }),
    quantity: smallint("quantity").notNull(),
    standsAtOverride: smallint("stands_at_override").notNull(),
    updatedByUserId: integer("updated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    primaryKey({
      name: "festival_external_credential_overrides_pk",
      columns: [t.festivalId, t.externalParticipantId],
    }),
    check(
      "festival_external_credential_overrides_quantity_range",
      sql`${t.quantity} BETWEEN 0 AND 50`,
    ),
    check(
      "festival_external_credential_overrides_stands_nonnegative",
      sql`${t.standsAtOverride} >= 0`,
    ),
  ],
);

/**
 * The Glitter team roster ("Equipo Glitter"), shared by every festival. Not
 * linked to `users`: most of the team has no account. Named `staff_members`
 * because `collaborators` already means participants' own helpers. Rows are
 * archived (`is_active = false`), never deleted.
 */
export const staffMembers = pgTable(
  "staff_members",
  {
    id: serial("id").primaryKey(),
    fullName: text("full_name").notNull(),
    roleLabel: text("role_label").notNull().default(""),
    isActive: boolean("is_active").default(true).notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    check(
      "staff_members_full_name_length",
      sql`char_length(${t.fullName}) BETWEEN 1 AND 120`,
    ),
    check(
      "staff_members_role_label_length",
      sql`char_length(${t.roleLabel}) <= 80`,
    ),
  ],
);

/** A roster member works this edition: the row's presence is the whole fact. */
export const festivalStaffMembers = pgTable(
  "festival_staff_members",
  {
    festivalId: integer("festival_id")
      .notNull()
      .references(() => festivals.id, { onDelete: "cascade" }),
    staffMemberId: integer("staff_member_id")
      .notNull()
      .references(() => staffMembers.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    primaryKey({
      name: "festival_staff_members_pk",
      columns: [t.festivalId, t.staffMemberId],
    }),
    index("festival_staff_members_staff_member_idx").on(t.staffMemberId),
  ],
);

/**
 * One-off credentials for one edition ("Solo para esta edición"): a named
 * person (`name` set, quantity 1) or a labelled lot of unnamed credentials
 * (`name` null, e.g. "Prensa", 6). Not ruled: they count what was typed.
 */
export const festivalExtraCredentials = pgTable(
  "festival_extra_credentials",
  {
    id: serial("id").primaryKey(),
    festivalId: integer("festival_id")
      .notNull()
      .references(() => festivals.id, { onDelete: "cascade" }),
    name: text("name"),
    label: text("label").notNull(),
    quantity: smallint("quantity").default(1).notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("festival_extra_credentials_festival_idx").on(t.festivalId),
    check(
      "festival_extra_credentials_named_is_one",
      sql`${t.name} IS NULL OR ${t.quantity} = 1`,
    ),
    check(
      "festival_extra_credentials_quantity_range",
      sql`${t.quantity} BETWEEN 1 AND 200`,
    ),
    check(
      "festival_extra_credentials_name_length",
      sql`${t.name} IS NULL OR char_length(${t.name}) BETWEEN 1 AND 120`,
    ),
    check(
      "festival_extra_credentials_label_length",
      sql`char_length(${t.label}) BETWEEN 1 AND 80`,
    ),
  ],
);

/**
 * One "Marcar como enviadas a imprenta" event. `rules` is the resolved rule
 * set the batch was computed with, kept for the record.
 */
export const credentialPrintBatches = pgTable(
  "credential_print_batches",
  {
    id: serial("id").primaryKey(),
    festivalId: integer("festival_id")
      .notNull()
      .references(() => festivals.id, { onDelete: "cascade" }),
    note: text("note"),
    rules: jsonb("rules").notNull(),
    createdByUserId: integer("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    unique("credential_print_batches_id_festival_id_unique").on(
      t.id,
      t.festivalId,
    ),
    index("credential_print_batches_festival_idx").on(
      t.festivalId,
      t.createdAt,
    ),
    check(
      "credential_print_batches_note_length",
      sql`${t.note} IS NULL OR char_length(${t.note}) <= 200`,
    ),
  ],
);

/**
 * A frozen copy of one print unit as a batch sent it. `unit_key` names the
 * unit (`participant:<participationId>`, `reservation:<reservationId>`,
 * `external:<id>`, `volunteer:<applicationId>`, `staff:<id>`, `extra:<id>`)
 * and deliberately has no foreign key: the history must outlive what it
 * names, a cancelled reservation being exactly the case the page shows.
 * `user_id` has no foreign key for the same reason.
 */
export const credentialPrintBatchItems = pgTable(
  "credential_print_batch_items",
  {
    id: serial("id").primaryKey(),
    batchId: integer("batch_id").notNull(),
    festivalId: integer("festival_id").notNull(),
    unitKey: text("unit_key").notNull(),
    group: credentialGroupEnum("group").notNull(),
    userId: integer("user_id"),
    printedName: text("printed_name"),
    detail: text("detail").notNull().default(""),
    namedCount: smallint("named_count").notNull(),
    unnamedCount: smallint("unnamed_count").notNull(),
    isReprint: boolean("is_reprint").default(false).notNull(),
  },
  (t) => [
    foreignKey({
      name: "credential_print_batch_items_batch_festival_fk",
      columns: [t.batchId, t.festivalId],
      foreignColumns: [
        credentialPrintBatches.id,
        credentialPrintBatches.festivalId,
      ],
    }).onDelete("cascade"),
    index("credential_print_batch_items_festival_unit_idx").on(
      t.festivalId,
      t.unitKey,
    ),
    uniqueIndex("credential_print_batch_items_batch_unit_unique").on(
      t.batchId,
      t.unitKey,
    ),
    check(
      "credential_print_batch_items_counts_nonnegative",
      sql`${t.namedCount} >= 0 AND ${t.unnamedCount} >= 0`,
    ),
  ],
);

export const festivalCredentialRulesRelations = relations(
  festivalCredentialRules,
  ({ one }) => ({
    festival: one(festivals, {
      fields: [festivalCredentialRules.festivalId],
      references: [festivals.id],
    }),
    updatedBy: one(users, {
      fields: [festivalCredentialRules.updatedByUserId],
      references: [users.id],
    }),
  }),
);

export const festivalExternalCredentialOverridesRelations = relations(
  festivalExternalCredentialOverrides,
  ({ one }) => ({
    festival: one(festivals, {
      fields: [festivalExternalCredentialOverrides.festivalId],
      references: [festivals.id],
    }),
    externalParticipant: one(externalParticipants, {
      fields: [festivalExternalCredentialOverrides.externalParticipantId],
      references: [externalParticipants.id],
    }),
  }),
);

export const staffMembersRelations = relations(staffMembers, ({ many }) => ({
  festivals: many(festivalStaffMembers),
}));

export const festivalStaffMembersRelations = relations(
  festivalStaffMembers,
  ({ one }) => ({
    festival: one(festivals, {
      fields: [festivalStaffMembers.festivalId],
      references: [festivals.id],
    }),
    staffMember: one(staffMembers, {
      fields: [festivalStaffMembers.staffMemberId],
      references: [staffMembers.id],
    }),
  }),
);

export const festivalExtraCredentialsRelations = relations(
  festivalExtraCredentials,
  ({ one }) => ({
    festival: one(festivals, {
      fields: [festivalExtraCredentials.festivalId],
      references: [festivals.id],
    }),
  }),
);

export const credentialPrintBatchesRelations = relations(
  credentialPrintBatches,
  ({ one, many }) => ({
    festival: one(festivals, {
      fields: [credentialPrintBatches.festivalId],
      references: [festivals.id],
    }),
    createdBy: one(users, {
      fields: [credentialPrintBatches.createdByUserId],
      references: [users.id],
    }),
    items: many(credentialPrintBatchItems),
  }),
);

export const credentialPrintBatchItemsRelations = relations(
  credentialPrintBatchItems,
  ({ one }) => ({
    batch: one(credentialPrintBatches, {
      fields: [credentialPrintBatchItems.batchId],
      references: [credentialPrintBatches.id],
    }),
  }),
);

/**
 * Programa de Apadrinamiento (docs/PRD-mentorship-program.md): a public call
 * for illustrators who have never exhibited at a fair. One row per round in
 * `mentorship_calls`; applications need no account, so they stand on their
 * own with the applicant's contact details.
 *
 * Times are `timestamp` holding UTC wall-clock, like every other column here;
 * La Paz's clock is applied when they are shown.
 */
export const mentorshipApplicationStatusEnum = pgEnum(
  "mentorship_application_status",
  ["pending", "shortlisted", "accepted", "rejected", "waitlist"],
);

export const mentorshipWeeklyHoursEnum = pgEnum("mentorship_weekly_hours", [
  "lt_2",
  "2_4",
  "4_6",
  "gt_6",
]);

export const mentorshipMerchBudgetEnum = pgEnum("mentorship_merch_budget", [
  "yes",
  "not_yet",
  "unknown_cost",
]);

/**
 * The three result emails. Named after the status that earns each one, so an
 * application's status and the email it is owed compare directly.
 */
export const mentorshipResultEmailKindEnum = pgEnum(
  "mentorship_result_email_kind",
  ["accepted", "rejected", "waitlist"],
);

export const mentorshipReferralSourceEnum = pgEnum(
  "mentorship_referral_source",
  [
    "instagram",
    "tiktok",
    "facebook",
    "friend",
    "illustrator",
    "festival",
    "other",
  ],
);

export const mentorshipCalls = pgTable(
  "mentorship_calls",
  {
    id: serial("id").primaryKey(),
    /** "Programa de Apadrinamiento 2027". */
    title: text("title").notNull(),
    /** How many people the round selects. */
    places: integer("places").notNull(),
    applicationsOpenAt: timestamp("applications_open_at").notNull(),
    applicationsCloseAt: timestamp("applications_close_at").notNull(),
    /** The La Paz day every applicant is told the result, by email. */
    resultsOn: date("results_on").notNull(),
    /**
     * The last La Paz day a selected person may confirm their place, as the
     * "selected" email says it. Null until the team sets it: that email is
     * not sent without it.
     */
    confirmBy: date("confirm_by"),
    /** Null until the festival exists; the page then names it generically. */
    targetFestivalId: integer("target_festival_id").references(
      () => festivals.id,
      { onDelete: "set null" },
    ),
    // No bases version here: the bases are one text for the whole site, with
    // its version in app/lib/mentorship/content.ts. Each application records
    // the version it accepted.
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    check("mentorship_calls_places_positive", sql`${t.places} > 0`),
    check(
      "mentorship_calls_closes_after_open",
      sql`${t.applicationsCloseAt} > ${t.applicationsOpenAt}`,
    ),
  ],
);

export const mentorshipApplications = pgTable(
  "mentorship_applications",
  {
    id: serial("id").primaryKey(),
    callId: integer("call_id")
      .notNull()
      .references(() => mentorshipCalls.id, { onDelete: "cascade" }),
    fullName: text("full_name").notNull(),
    /** The alias the person signs their work with. */
    artistName: text("artist_name"),
    /** Trimmed and lowercased; one application per email and round. */
    email: text("email").notNull(),
    phone: text("phone").notNull(),
    birthdate: date("birthdate").notNull(),
    /** One of `stateOptions` (app/lib/utils.ts). */
    department: text("department").notNull(),
    city: text("city").notNull(),
    portfolioUrl: text("portfolio_url").notNull(),
    socialLinks: text("social_links")
      .array()
      .default(sql`'{}'::text[]`)
      .notNull(),
    artDescription: text("art_description").notNull(),
    productIdeas: text("product_ideas").notNull(),
    motivation: text("motivation").notNull(),
    salesExperience: text("sales_experience"),
    weeklyHours: mentorshipWeeklyHoursEnum("weekly_hours").notNull(),
    merchBudget: mentorshipMerchBudgetEnum("merch_budget").notNull(),
    referralSource: mentorshipReferralSourceEnum("referral_source").notNull(),
    /** The bases the applicant accepted, and the privacy note they were shown. */
    termsVersion: text("terms_version").notNull(),
    privacyNoticeVersion: text("privacy_notice_version").notNull(),
    /** Covers every required declaration of the form's last step. */
    consentedAt: timestamp("consented_at").notNull(),
    status: mentorshipApplicationStatusEnum("status")
      .default("pending")
      .notNull(),
    /** Who last changed the status, and when. Null while nobody has. */
    reviewedByUserId: integer("reviewed_by_user_id").references(
      () => users.id,
      { onDelete: "set null" },
    ),
    reviewedAt: timestamp("reviewed_at"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("mentorship_applications_call_email_unique").on(
      t.callId,
      t.email,
    ),
    index("mentorship_applications_call_status_idx").on(t.callId, t.status),
    index("mentorship_applications_call_created_idx").on(t.callId, t.createdAt),
    check(
      "mentorship_applications_email_normalized",
      sql`${t.email} = lower(btrim(${t.email}))`,
    ),
    check(
      "mentorship_applications_art_description_length",
      sql`char_length(${t.artDescription}) <= 500`,
    ),
    check(
      "mentorship_applications_product_ideas_length",
      sql`char_length(${t.productIdeas}) <= 500`,
    ),
    check(
      "mentorship_applications_motivation_length",
      sql`char_length(${t.motivation}) <= 1000`,
    ),
    check(
      "mentorship_applications_sales_experience_length",
      sql`char_length(${t.salesExperience}) <= 300`,
    ),
  ],
);

/**
 * Internal notes on an application, one row per note, signed by its author.
 * For the team only: nothing here is ever shown or sent to the applicant.
 */
export const mentorshipApplicationNotes = pgTable(
  "mentorship_application_notes",
  {
    id: serial("id").primaryKey(),
    applicationId: integer("application_id")
      .notNull()
      .references(() => mentorshipApplications.id, { onDelete: "cascade" }),
    authorUserId: integer("author_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    body: text("body").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("mentorship_application_notes_application_idx").on(
      t.applicationId,
      t.createdAt,
    ),
    check(
      "mentorship_application_notes_body_length",
      sql`char_length(${t.body}) between 1 and 2000`,
    ),
  ],
);

/**
 * The result emails that went out, one row per application and kind: the
 * unique index is what keeps anyone from getting the same result twice.
 *
 * A row is written before the email leaves (`sent_at` null: the send is
 * claimed) and stamped once Resend accepts it. A send that fails gives its
 * claim back, so a retry sends only what is missing.
 */
export const mentorshipResultEmails = pgTable(
  "mentorship_result_emails",
  {
    id: serial("id").primaryKey(),
    applicationId: integer("application_id")
      .notNull()
      .references(() => mentorshipApplications.id, { onDelete: "cascade" }),
    kind: mentorshipResultEmailKindEnum("kind").notNull(),
    /**
     * When the current attempt was claimed: what keeps two requests from
     * sending at once. A retry of an unfinished send moves it forward.
     */
    claimedAt: timestamp("claimed_at").defaultNow().notNull(),
    /**
     * When the first attempt was made, and never moved: Resend remembers the
     * idempotency key from then, so this is what bounds automatic retries.
     */
    firstAttemptAt: timestamp("first_attempt_at").defaultNow().notNull(),
    /**
     * What the email said of the round when it was first attempted. A retry
     * must say the same, or it is not the same email.
     */
    places: integer("places"),
    confirmBy: date("confirm_by"),
    /** When Resend accepted it; null while the send is in flight. */
    sentAt: timestamp("sent_at"),
    sentByUserId: integer("sent_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
  },
  (t) => [
    uniqueIndex("mentorship_result_emails_application_kind_unique").on(
      t.applicationId,
      t.kind,
    ),
  ],
);
