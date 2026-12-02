/**
 * The festival line-up export ("Exportar" on Participantes): which columns
 * exist, who may ask for them and how the choice travels in the URL. No
 * server imports, so the dialog and the route read the same registry.
 */

export const LINEUP_EXPORT_FORMATS = ["xlsx", "csv"] as const;
export type LineupExportFormat = (typeof LINEUP_EXPORT_FORMATS)[number];

/** The reservations a line-up can list; released, rejected and cancelled never. */
export const LINEUP_EXPORT_STATUSES = [
  "accepted",
  "verification_payment",
  "pending",
] as const;
export type LineupExportStatus = (typeof LINEUP_EXPORT_STATUSES)[number];

export const LINEUP_EXPORT_STATUS_LABELS: Record<LineupExportStatus, string> = {
  accepted: "Confirmada",
  verification_payment: "Verificación de pago",
  pending: "Pendiente de pago",
};

/**
 * Every exportable column, in the order the file writes them. The first six
 * are the "Lista Line-up" sheet and are ticked by default. `adminOnly` columns
 * are contact data: a festival admin neither sees nor receives them.
 */
export const LINEUP_EXPORT_COLUMNS = [
  { key: "numero", header: "#", isDefault: true, adminOnly: false, width: 6 },
  {
    key: "participante",
    header: "Participante",
    isDefault: true,
    adminOnly: false,
    width: 32,
  },
  {
    key: "espacio",
    header: "Espacio",
    isDefault: true,
    adminOnly: false,
    width: 14,
  },
  {
    key: "categoria",
    header: "Categoría",
    isDefault: true,
    adminOnly: false,
    width: 20,
  },
  {
    key: "foto",
    header: "URL foto de perfil",
    isDefault: true,
    adminOnly: false,
    width: 60,
  },
  {
    key: "observaciones",
    header: "Observaciones",
    isDefault: true,
    adminOnly: false,
    width: 40,
  },
  {
    key: "sector",
    header: "Sector",
    isDefault: false,
    adminOnly: false,
    width: 20,
  },
  {
    key: "estado",
    header: "Estado de la reserva",
    isDefault: false,
    adminOnly: false,
    width: 22,
  },
  {
    key: "reserva",
    header: "N.º de reserva",
    isDefault: false,
    adminOnly: false,
    width: 14,
  },
  {
    key: "categoria_clave",
    header: "Categoría (clave)",
    isDefault: false,
    adminOnly: false,
    width: 20,
  },
  {
    key: "subcategorias",
    header: "Subcategorías",
    isDefault: false,
    adminOnly: false,
    width: 32,
  },
  {
    key: "tipo",
    header: "Tipo de participación",
    isDefault: false,
    adminOnly: false,
    width: 22,
  },
  {
    key: "nombre_completo",
    header: "Nombre completo",
    isDefault: false,
    adminOnly: false,
    width: 32,
  },
  {
    key: "instagram",
    header: "Instagram",
    isDefault: false,
    adminOnly: false,
    width: 28,
  },
  {
    key: "otras_redes",
    header: "Otras redes",
    isDefault: false,
    adminOnly: false,
    width: 40,
  },
  {
    key: "correo",
    header: "Correo",
    isDefault: false,
    adminOnly: true,
    width: 36,
  },
  {
    key: "telefono",
    header: "Teléfono",
    isDefault: false,
    adminOnly: true,
    width: 18,
  },
] as const satisfies readonly {
  key: string;
  header: string;
  isDefault: boolean;
  adminOnly: boolean;
  /** Column width in the .xlsx, in characters. */
  width: number;
}[];

export type LineupExportColumn = (typeof LINEUP_EXPORT_COLUMNS)[number];
export type LineupExportColumnKey = LineupExportColumn["key"];

export const DEFAULT_LINEUP_EXPORT_COLUMNS: LineupExportColumnKey[] =
  LINEUP_EXPORT_COLUMNS.filter((column) => column.isDefault).map(
    (column) => column.key,
  );

export type LineupExportOptions = {
  format: LineupExportFormat;
  columns: LineupExportColumnKey[];
  statuses: LineupExportStatus[];
  includeExternals: boolean;
};

export const DEFAULT_LINEUP_EXPORT_OPTIONS: LineupExportOptions = {
  format: "xlsx",
  columns: DEFAULT_LINEUP_EXPORT_COLUMNS,
  statuses: [...LINEUP_EXPORT_STATUSES],
  includeExternals: true,
};

/** The columns this viewer may export, in file order. */
export function availableLineupColumns(isAdmin: boolean): LineupExportColumn[] {
  return LINEUP_EXPORT_COLUMNS.filter((column) => isAdmin || !column.adminOnly);
}

function parseList<T extends string>(
  raw: string | null | undefined,
  allowed: readonly T[],
): T[] | null {
  if (raw == null) return null;
  const asked = new Set(raw.split(",").map((part) => part.trim()));
  // Registry order, not the URL's: the file's layout does not depend on how
  // the link was assembled.
  return allowed.filter((value) => asked.has(value));
}

/**
 * Reads the export's query string. Anything missing, unknown or not allowed
 * for the viewer falls back to the defaults rather than failing: a link that
 * lost a parameter still downloads the Line-up sheet.
 */
export function parseLineupExportParams(
  params: {
    formato?: string | null;
    columnas?: string | null;
    estados?: string | null;
    externos?: string | null;
  },
  { isAdmin }: { isAdmin: boolean },
): LineupExportOptions {
  const format = LINEUP_EXPORT_FORMATS.find(
    (value) => value === params.formato,
  );
  const allowedKeys = availableLineupColumns(isAdmin).map(
    (column) => column.key,
  );
  const columns = parseList(params.columnas, allowedKeys);
  const statuses = parseList(params.estados, LINEUP_EXPORT_STATUSES);
  return {
    format: format ?? DEFAULT_LINEUP_EXPORT_OPTIONS.format,
    columns: columns?.length ? columns : DEFAULT_LINEUP_EXPORT_COLUMNS,
    statuses: statuses?.length ? statuses : [...LINEUP_EXPORT_STATUSES],
    includeExternals: params.externos !== "0",
  };
}

export function lineupExportPath(
  festivalId: number,
  options: LineupExportOptions,
): string {
  const search = new URLSearchParams({
    formato: options.format,
    columnas: options.columns.join(","),
    estados: options.statuses.join(","),
    externos: options.includeExternals ? "1" : "0",
  });
  return `/dashboard/festivals/${festivalId}/participants/export?${search}`;
}
