// @vitest-environment node

import { randomUUID } from "crypto";
import { inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { buildLineupTable } from "@/app/lib/festivals/lineup-export/build";
import { LINEUP_EXPORT_STATUSES } from "@/app/lib/festivals/lineup-export/definitions";
import * as schema from "@/db/schema";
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

/**
 * The line-up export's read against a real database: stand membership,
 * statuses, sector order and festival scoping.
 */

vi.mock("server-only", () => ({}));

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

/** Checks the database pg itself would select, not the URL's path. */
function isSafeTestDatabase(url: string): boolean {
  try {
    const database = new Client({ connectionString: url }).database;
    return (
      typeof database === "string" &&
      /(^|[_-])(test|ci)([_-]|$)/i.test(database)
    );
  } catch {
    return false;
  }
}

if (testDatabaseUrl && !isSafeTestDatabase(testDatabaseUrl)) {
  throw new Error(
    "TEST_DATABASE_URL must target a database whose name contains 'test' or 'ci'.",
  );
}

const pool = testDatabaseUrl
  ? new Pool({ connectionString: testDatabaseUrl, max: 3 })
  : null;
const integrationDb = pool ? drizzle(pool, { schema }) : null;
const describeDatabase = integrationDb ? describe : describe.skip;

let queries: typeof import("@/app/lib/festivals/lineup-export/queries");

const created = {
  users: [] as number[],
  festivals: [] as number[],
  externals: [] as number[],
  subcategories: [] as number[],
};

async function createFestival() {
  const [festival] = await integrationDb!
    .insert(festivals)
    .values({
      name: `Line-up ${randomUUID()}`,
      status: "published",
      festivalType: "glitter",
    })
    .returning({ id: festivals.id });
  created.festivals.push(festival!.id);
  return festival!.id;
}

async function createSector(festivalId: number, name: string, order: number) {
  const [sector] = await integrationDb!
    .insert(festivalSectors)
    .values({ festivalId, name, orderInFestival: order })
    .returning({ id: festivalSectors.id });
  return sector!.id;
}

async function createUser(
  displayName: string,
  values: Partial<typeof users.$inferInsert> = {},
) {
  const suffix = randomUUID();
  const [user] = await integrationDb!
    .insert(users)
    .values({
      clerkId: `lineup-${suffix}`,
      email: `lineup-${suffix}@example.test`,
      displayName,
      role: "user",
      status: "verified",
      category: "illustration",
      ...values,
    })
    .returning({ id: users.id });
  created.users.push(user!.id);
  return user!.id;
}

type Status =
  | "accepted"
  | "verification_payment"
  | "pending"
  | "cancelled"
  | "rejected"
  | "released";

async function createReservation(
  festivalId: number,
  {
    status = "accepted",
    standSpecs,
    userIds = [],
    ownerUserId = userIds[0] ?? null,
  }: {
    status?: Status;
    standSpecs: {
      sectorId: number | null;
      label: string;
      standNumber: number;
      released?: boolean;
    }[];
    /** Participations are created in this order. */
    userIds?: number[];
    ownerUserId?: number | null;
  },
) {
  const db = integrationDb!;
  const standRows = await db
    .insert(stands)
    .values(
      standSpecs.map((spec) => ({
        festivalId,
        festivalSectorId: spec.sectorId,
        label: spec.label,
        standNumber: spec.standNumber,
        standCategory: "illustration" as const,
        status: "reserved" as const,
      })),
    )
    .returning({ id: stands.id });
  const [reservation] = await db
    .insert(standReservations)
    .values({ standId: standRows[0]!.id, festivalId, status, ownerUserId })
    .returning({ id: standReservations.id });
  await db.insert(standReservationStands).values(
    standRows.map((stand, index) => ({
      reservationId: reservation!.id,
      standId: stand.id,
      position: index,
      releasedAt: standSpecs[index]!.released ? new Date() : null,
    })),
  );
  if (userIds.length) {
    await db
      .insert(reservationParticipants)
      .values(
        userIds.map((userId) => ({ userId, reservationId: reservation!.id })),
      );
  }
  return reservation!.id;
}

describeDatabase("fetchLineupData", () => {
  beforeAll(async () => {
    queries = await import("@/app/lib/festivals/lineup-export/queries");
  });

  afterAll(async () => {
    const db = integrationDb!;
    if (created.festivals.length) {
      await db
        .delete(standReservations)
        .where(inArray(standReservations.festivalId, created.festivals));
      await db
        .delete(stands)
        .where(inArray(stands.festivalId, created.festivals));
      await db
        .delete(festivals)
        .where(inArray(festivals.id, created.festivals));
    }
    if (created.externals.length) {
      await db
        .delete(externalParticipants)
        .where(inArray(externalParticipants.id, created.externals));
    }
    if (created.users.length) {
      await db.delete(users).where(inArray(users.id, created.users));
    }
    if (created.subcategories.length) {
      await db
        .delete(subcategories)
        .where(inArray(subcategories.id, created.subcategories));
    }
    await pool!.end();
  });

  it("returns null for a festival that does not exist", async () => {
    expect(
      await queries.fetchLineupData(integrationDb!, 2_000_000_000),
    ).toBeNull();
  });

  it("lists a festival's line-up by sector and stand, like the sheet", async () => {
    const db = integrationDb!;
    const festivalId = await createFestival();
    const otherFestivalId = await createFestival();
    // Sector order is the admin's, not creation order or the name's.
    const patio = await createSector(festivalId, "Patio", 2);
    const galeria = await createSector(festivalId, "Galería", 1);

    const patuju = await createUser("Patuju", {
      imageUrl: "https://utfs.io/f/patuju",
      firstName: "Ana",
      lastName: "Rojas",
      phoneNumber: "70000001",
    });
    const owner = await createUser("heyiizzy");
    const partner = await createUser("shayquiet");
    const pandora = await createUser("Pandora");
    const milo = await createUser("MILO", { category: "gastronomy" });
    const gone = await createUser("Cancelada");
    const elsewhere = await createUser("Otro festival");

    await db.insert(userSocials).values([
      { userId: patuju, type: "instagram", username: "patuju.art" },
      { userId: patuju, type: "tiktok", username: "patuju" },
    ]);
    const [subcategory] = await db
      .insert(subcategories)
      .values({ label: `Stickers ${randomUUID()}`, category: "illustration" })
      .returning({ id: subcategories.id, label: subcategories.label });
    created.subcategories.push(subcategory!.id);
    await db
      .insert(profileSubcategories)
      .values({ profileId: patuju, subcategoryId: subcategory!.id });

    // Created out of order on purpose.
    await createReservation(festivalId, {
      status: "pending",
      standSpecs: [{ sectorId: patio, label: "G", standNumber: 18 }],
      userIds: [milo],
    });
    await createReservation(festivalId, {
      standSpecs: [{ sectorId: galeria, label: "A", standNumber: 10 }],
      // The partner joined first; the owner still leads.
      userIds: [partner, owner],
      ownerUserId: owner,
    });
    const pandoraReservation = await createReservation(festivalId, {
      standSpecs: [
        { sectorId: galeria, label: "A", standNumber: 5 },
        { sectorId: galeria, label: "A", standNumber: 6 },
        { sectorId: galeria, label: "A", standNumber: 7, released: true },
      ],
      userIds: [pandora],
    });
    await createReservation(festivalId, {
      standSpecs: [{ sectorId: galeria, label: "A", standNumber: 1 }],
      userIds: [patuju],
    });
    await createReservation(festivalId, {
      status: "cancelled",
      standSpecs: [{ sectorId: galeria, label: "A", standNumber: 2 }],
      userIds: [gone],
    });
    await createReservation(otherFestivalId, {
      standSpecs: [{ sectorId: null, label: "A", standNumber: 3 }],
      userIds: [elsewhere],
    });

    const [external] = await db
      .insert(externalParticipants)
      .values({
        displayName: "Alcaldía",
        type: "public_entity",
        imageUrl: "https://utfs.io/f/alcaldia",
        contactEmail: "contacto@example.test",
      })
      .returning({ id: externalParticipants.id });
    created.externals.push(external!.id);
    const externalReservation = await createReservation(festivalId, {
      standSpecs: [{ sectorId: patio, label: "Z", standNumber: 901 }],
    });
    await db.insert(reservationExternalParticipants).values({
      externalParticipantId: external!.id,
      reservationId: externalReservation,
    });

    const data = await queries.fetchLineupData(db, festivalId);
    expect(data?.festival.id).toBe(festivalId);

    const table = buildLineupTable(data!, {
      columns: [
        "numero",
        "participante",
        "espacio",
        "categoria",
        "foto",
        "observaciones",
        "sector",
        "reserva",
      ],
      statuses: LINEUP_EXPORT_STATUSES,
      includeExternals: true,
    });
    expect(table.rows.map((row) => row.slice(0, 7))).toEqual([
      [
        1,
        "Patuju",
        "A1",
        "Ilustración",
        "https://utfs.io/f/patuju",
        "",
        "Galería",
      ],
      [2, "Pandora", "A5 - A6", "Ilustración", "", "", "Galería"],
      [3, "heyiizzy", "A10", "Ilustración", "", "", "Galería"],
      [4, "shayquiet", "A10", "Ilustración", "", "", "Galería"],
      [
        5,
        "MILO",
        "G18",
        "Gastronomía",
        "",
        "Esta reserva está pendiente de pago",
        "Patio",
      ],
      [
        6,
        "Alcaldía",
        "Z901",
        "Entidad pública",
        "https://utfs.io/f/alcaldia",
        "",
        "Patio",
      ],
    ]);
    expect(table.rows[1]![7]).toBe(pandoraReservation);

    const details = buildLineupTable(data!, {
      columns: [
        "participante",
        "subcategorias",
        "nombre_completo",
        "instagram",
        "otras_redes",
        "telefono",
      ],
      statuses: ["accepted"],
      includeExternals: false,
    });
    expect(details.rows[0]).toEqual([
      "Patuju",
      subcategory!.label,
      "Ana Rojas",
      "https://www.instagram.com/patuju.art",
      "TikTok: patuju",
      "70000001",
    ]);
    expect(details.rows).toHaveLength(4);
  });
});
