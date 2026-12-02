/**
 * The line-up export's pure half: turns a festival's reservations into one
 * line per participant, ordered like the "Lista Line-up" sheet (sector, then
 * stand), and into the table both file formats are written from.
 */

import { DateTime } from "luxon";

import {
  LINEUP_EXPORT_COLUMNS,
  LINEUP_EXPORT_STATUS_LABELS,
  type LineupExportColumnKey,
  type LineupExportFormat,
  type LineupExportStatus,
} from "@/app/lib/festivals/lineup-export/definitions";
import { STORE_TIMEZONE } from "@/app/lib/formatters";
import { serializeCsvRows } from "@/app/lib/orders/csv";
import { formatStandLabel } from "@/app/lib/stands/helpers";
import { socialsUrls } from "@/app/lib/users/utils";

export type LineupStand = {
  label: string | null;
  standNumber: number;
  standCategory: string;
  /** Null for a stand that sits in no sector; those sort last. */
  sector: { id: number; name: string; order: number } | null;
};

export type LineupPerson = {
  kind: "profile" | "external";
  /** The public name: the profile's display name, or the external's. */
  name: string;
  fullName: string;
  /** Profile category, or null for an external and for a profile without one. */
  category: string | null;
  /** An external's type or custom label, already in Spanish. */
  categoryLabel: string | null;
  imageUrl: string | null;
  subcategories: string[];
  participationType: string | null;
  instagram: string | null;
  otherSocials: { type: string; username: string }[];
  email: string | null;
  phone: string | null;
  isOwner: boolean;
};

export type LineupReservation = {
  id: number;
  status: LineupExportStatus;
  /** The stands it occupies now; released halves are not here. */
  stands: LineupStand[];
  /** In the order they joined the reservation. */
  people: LineupPerson[];
};

export type LineupData = {
  festival: { id: number; name: string };
  reservations: LineupReservation[];
};

/**
 * A profile stores its Instagram as a handle and an external as a link; the
 * column is a link for both. A value that already is one is kept as it is.
 */
export function instagramUrl(handle: string | null | undefined): string | null {
  const value = handle?.trim() ?? "";
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) return value;
  if (/^(www\.)?instagram\.com\//i.test(value)) return `https://${value}`;
  const name = value.replace(/^@+/, "");
  return name ? `${socialsUrls.instagram}${name}` : null;
}

/** A cell is text or a whole number; nothing else reaches either file. */
export type LineupCell = string | number;

const CATEGORY_LABELS: Record<string, string> = {
  illustration: "Ilustración",
  // The deprecated category; its stands and people are illustration's.
  new_artist: "Ilustración",
  entrepreneurship: "Emprendimiento",
  gastronomy: "Gastronomía",
};

const PARTICIPATION_TYPE_LABELS: Record<string, string> = {
  standard: "Estándar",
  live_activity: "Actividad en vivo",
};

const SOCIAL_LABELS: Record<string, string> = {
  facebook: "Facebook",
  tiktok: "TikTok",
  twitter: "X",
  youtube: "YouTube",
};

const STATUS_NOTES: Record<LineupExportStatus, string> = {
  accepted: "",
  verification_payment: "El pago de esta reserva está en verificación",
  pending: "Esta reserva está pendiente de pago",
};

const collator = new Intl.Collator("es", {
  numeric: true,
  sensitivity: "base",
});

/** Sector (its order in the festival), then the stand's letter and number. */
function compareStands(a: LineupStand, b: LineupStand): number {
  if (!a.sector !== !b.sector) return a.sector ? -1 : 1;
  if (a.sector && b.sector && a.sector.id !== b.sector.id) {
    return (
      a.sector.order - b.sector.order ||
      collator.compare(a.sector.name, b.sector.name) ||
      a.sector.id - b.sector.id
    );
  }
  return (
    collator.compare(a.label ?? "", b.label ?? "") ||
    a.standNumber - b.standNumber
  );
}

/** A profile's own category; without one, the category of the stand it took. */
function categoryKey(person: LineupPerson, stand: LineupStand | undefined) {
  const own =
    person.category && person.category !== "none" ? person.category : null;
  const key = own ?? (person.kind === "profile" ? stand?.standCategory : null);
  if (!key || key === "none") return "";
  return key === "new_artist" ? "illustration" : key;
}

type LineupLine = Record<Exclude<LineupExportColumnKey, "numero">, LineupCell>;

/**
 * One line per person, in sheet order: reservations by their first stand, and
 * within a shared reservation the owner first. A reservation with no active
 * stand has nowhere to be listed and is left out.
 */
export function buildLineupLines(
  data: Pick<LineupData, "reservations">,
  {
    statuses,
    includeExternals,
  }: { statuses: readonly LineupExportStatus[]; includeExternals: boolean },
): LineupLine[] {
  const entries = data.reservations
    .filter((reservation) => statuses.includes(reservation.status))
    .map((reservation) => ({
      reservation,
      stands: [...reservation.stands].sort(compareStands),
    }))
    .filter(({ stands }) => stands.length > 0)
    .sort(
      (a, b) =>
        compareStands(a.stands[0]!, b.stands[0]!) ||
        a.reservation.id - b.reservation.id,
    );

  return entries.flatMap(({ reservation, stands }) => {
    const first = stands[0];
    const sectors = [
      ...new Set(stands.flatMap((stand) => stand.sector?.name ?? [])),
    ];
    // Stable: people keep their joining order behind the owner.
    const people = reservation.people
      .filter((person) => includeExternals || person.kind !== "external")
      .sort((a, b) => Number(b.isOwner) - Number(a.isOwner));

    return people.map((person): LineupLine => {
      const key = categoryKey(person, first);
      return {
        participante: person.name,
        espacio: stands.map((stand) => formatStandLabel(stand)).join(" - "),
        categoria: person.categoryLabel ?? CATEGORY_LABELS[key] ?? "",
        foto: person.imageUrl ?? "",
        observaciones: STATUS_NOTES[reservation.status],
        sector: sectors.join(" - "),
        estado: LINEUP_EXPORT_STATUS_LABELS[reservation.status],
        reserva: reservation.id,
        categoria_clave: key,
        subcategorias: person.subcategories.join(", "),
        tipo: person.participationType
          ? (PARTICIPATION_TYPE_LABELS[person.participationType] ?? "")
          : "",
        nombre_completo: person.fullName,
        instagram: person.instagram ?? "",
        otras_redes: person.otherSocials
          .map(
            (social) =>
              `${SOCIAL_LABELS[social.type] ?? social.type}: ${social.username}`,
          )
          .join(", "),
        correo: person.email ?? "",
        telefono: person.phone ?? "",
      };
    });
  });
}

export type LineupTable = {
  columns: { key: LineupExportColumnKey; header: string; width: number }[];
  rows: LineupCell[][];
};

/** The chosen columns, in registry order, over the numbered lines. */
export function buildLineupTable(
  data: Pick<LineupData, "reservations">,
  options: {
    columns: readonly LineupExportColumnKey[];
    statuses: readonly LineupExportStatus[];
    includeExternals: boolean;
  },
): LineupTable {
  const columns = LINEUP_EXPORT_COLUMNS.filter((column) =>
    options.columns.includes(column.key),
  ).map(({ key, header, width }) => ({ key, header, width }));
  const rows = buildLineupLines(data, options).map((line, index) =>
    columns.map(({ key }) => (key === "numero" ? index + 1 : line[key])),
  );
  return { columns, rows };
}

/** Cells are neutralised against spreadsheet formulas by the serializer. */
export function serializeLineupCsv(table: LineupTable): string {
  return serializeCsvRows([
    table.columns.map((column) => column.header),
    ...table.rows,
  ]);
}

/** `line-up-<slug|id>-<yyyy-MM-dd>.<ext>`, the date in La Paz. */
export function lineupExportFilename(
  festival: { id: number; name: string },
  format: LineupExportFormat,
  today: Date = new Date(),
): string {
  const slug = festival.name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  const day = DateTime.fromJSDate(today, { zone: STORE_TIMEZONE }).toISODate();
  return `line-up-${slug || festival.id}-${day}.${format}`;
}
