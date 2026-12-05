import "server-only";

import { and, asc, eq, inArray, isNull } from "drizzle-orm";

import { getExternalParticipantCategoryLabel } from "@/app/lib/external_participants/definitions";
import {
  instagramUrl,
  type LineupData,
  type LineupPerson,
  type LineupReservation,
} from "@/app/lib/festivals/lineup-export/build";
import { LINEUP_EXPORT_STATUSES } from "@/app/lib/festivals/lineup-export/definitions";
import { getUserName } from "@/app/lib/users/utils";
import type { db } from "@/db";
import {
  externalParticipants,
  festivals,
  festivalSectors,
  profileSubcategories,
  reservationExternalParticipants,
  reservationParticipants,
  standReservations,
  standReservationStands,
  stands,
  subcategories,
  users,
  userSocials,
} from "@/db/schema";

const listedStatus = inArray(standReservations.status, [
  ...LINEUP_EXPORT_STATUSES,
]);

function groupBy<T, K>(rows: readonly T[], key: (row: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const row of rows) {
    const list = groups.get(key(row)) ?? [];
    list.push(row);
    groups.set(key(row), list);
  }
  return groups;
}

/**
 * Everything the line-up export can show for one festival, or null when the
 * festival does not exist. All three listable statuses are loaded and the
 * contact columns with them: the route narrows both to what was asked for and
 * what the viewer may see. The statements run one after another, so the
 * export holds a single pooled connection.
 */
export async function fetchLineupData(
  database: typeof db,
  festivalId: number,
): Promise<LineupData | null> {
  const [festival] = await database
    .select({ id: festivals.id, name: festivals.name })
    .from(festivals)
    .where(eq(festivals.id, festivalId))
    .limit(1);
  if (!festival) return null;

  const inFestival = and(
    eq(standReservations.festivalId, festivalId),
    listedStatus,
  );

  // Stands come from the membership table, never the legacy
  // `stand_reservations.stand_id`: a full table holds two, and a released
  // half is no longer the participant's.
  const standRows = await database
    .select({
      reservationId: standReservations.id,
      status: standReservations.status,
      label: stands.label,
      standNumber: stands.standNumber,
      standCategory: stands.standCategory,
      sectorId: festivalSectors.id,
      sectorName: festivalSectors.name,
      sectorOrder: festivalSectors.orderInFestival,
    })
    .from(standReservations)
    .innerJoin(
      standReservationStands,
      and(
        eq(standReservationStands.reservationId, standReservations.id),
        isNull(standReservationStands.releasedAt),
      ),
    )
    .innerJoin(stands, eq(stands.id, standReservationStands.standId))
    .leftJoin(festivalSectors, eq(festivalSectors.id, stands.festivalSectorId))
    .where(inFestival)
    .orderBy(asc(standReservations.id), asc(standReservationStands.position));

  const profileRows = await database
    .select({
      reservationId: reservationParticipants.reservationId,
      ownerUserId: standReservations.ownerUserId,
      userId: users.id,
      displayName: users.displayName,
      firstName: users.firstName,
      lastName: users.lastName,
      category: users.category,
      imageUrl: users.imageUrl,
      participationType: users.participationType,
      email: users.email,
      phoneNumber: users.phoneNumber,
    })
    .from(reservationParticipants)
    .innerJoin(
      standReservations,
      eq(standReservations.id, reservationParticipants.reservationId),
    )
    .innerJoin(users, eq(users.id, reservationParticipants.userId))
    .where(inFestival)
    .orderBy(asc(reservationParticipants.id));

  const externalRows = await database
    .select({
      reservationId: reservationExternalParticipants.reservationId,
      displayName: externalParticipants.displayName,
      type: externalParticipants.type,
      customCategoryLabel: externalParticipants.customCategoryLabel,
      imageUrl: externalParticipants.imageUrl,
      instagramUrl: externalParticipants.instagramUrl,
      contactEmail: externalParticipants.contactEmail,
      contactPhone: externalParticipants.contactPhone,
    })
    .from(reservationExternalParticipants)
    .innerJoin(
      standReservations,
      eq(standReservations.id, reservationExternalParticipants.reservationId),
    )
    .innerJoin(
      externalParticipants,
      eq(
        externalParticipants.id,
        reservationExternalParticipants.externalParticipantId,
      ),
    )
    .where(inFestival)
    .orderBy(asc(reservationExternalParticipants.id));

  const userIds = [...new Set(profileRows.map((row) => row.userId))];
  const socialRows = userIds.length
    ? await database
        .select({
          userId: userSocials.userId,
          type: userSocials.type,
          username: userSocials.username,
        })
        .from(userSocials)
        .where(inArray(userSocials.userId, userIds))
        .orderBy(asc(userSocials.id))
    : [];
  const subcategoryRows = userIds.length
    ? await database
        .select({
          userId: profileSubcategories.profileId,
          label: subcategories.label,
        })
        .from(profileSubcategories)
        .innerJoin(
          subcategories,
          eq(subcategories.id, profileSubcategories.subcategoryId),
        )
        .where(inArray(profileSubcategories.profileId, userIds))
        .orderBy(asc(subcategories.sortOrder), asc(subcategories.label))
    : [];

  const socialsByUser = groupBy(socialRows, (row) => row.userId);
  const subcategoriesByUser = groupBy(subcategoryRows, (row) => row.userId);
  const profilesByReservation = groupBy(
    profileRows,
    (row) => row.reservationId,
  );
  const externalsByReservation = groupBy(
    externalRows,
    (row) => row.reservationId,
  );

  const reservations: LineupReservation[] = [
    ...groupBy(standRows, (row) => row.reservationId),
  ].map(([reservationId, rows]) => {
    const profiles = (profilesByReservation.get(reservationId) ?? []).map(
      (row): LineupPerson => {
        const socials = (socialsByUser.get(row.userId) ?? []).filter((social) =>
          social.username.trim(),
        );
        return {
          kind: "profile",
          name: getUserName(row),
          fullName: `${row.firstName ?? ""} ${row.lastName ?? ""}`.trim(),
          category: row.category,
          categoryLabel: null,
          imageUrl: row.imageUrl,
          subcategories: (subcategoriesByUser.get(row.userId) ?? []).map(
            (subcategory) => subcategory.label,
          ),
          participationType: row.participationType,
          instagram: instagramUrl(
            socials.find((social) => social.type === "instagram")?.username,
          ),
          otherSocials: socials.filter((social) => social.type !== "instagram"),
          email: row.email,
          phone: row.phoneNumber,
          isOwner: row.ownerUserId === row.userId,
        };
      },
    );
    const externals = (externalsByReservation.get(reservationId) ?? []).map(
      (row): LineupPerson => ({
        kind: "external",
        name: row.displayName,
        fullName: "",
        category: null,
        categoryLabel: getExternalParticipantCategoryLabel(row),
        imageUrl: row.imageUrl,
        subcategories: [],
        participationType: null,
        instagram: instagramUrl(row.instagramUrl),
        otherSocials: [],
        email: row.contactEmail,
        phone: row.contactPhone,
        isOwner: false,
      }),
    );
    return {
      id: reservationId,
      // Narrowed by `listedStatus` in the query.
      status: rows[0]!.status as LineupReservation["status"],
      stands: rows.map((row) => ({
        label: row.label,
        standNumber: row.standNumber,
        standCategory: row.standCategory,
        sector:
          row.sectorId == null
            ? null
            : {
                id: row.sectorId,
                name: row.sectorName ?? "",
                order: row.sectorOrder ?? 0,
              },
      })),
      people: [...profiles, ...externals],
    };
  });

  return { festival, reservations };
}
