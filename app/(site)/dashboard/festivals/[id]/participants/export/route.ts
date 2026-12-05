import { z } from "zod";

import {
  buildLineupTable,
  lineupExportFilename,
  serializeLineupCsv,
} from "@/app/lib/festivals/lineup-export/build";
import { parseLineupExportParams } from "@/app/lib/festivals/lineup-export/definitions";
import { fetchLineupData } from "@/app/lib/festivals/lineup-export/queries";
import { serializeLineupXlsx } from "@/app/lib/festivals/lineup-export/xlsx";
import { requireAdminOrFestivalAdmin } from "@/app/lib/users/helpers";
import { db } from "@/db";

const POSTGRES_INT_MAX = 2_147_483_647;
const ParamsSchema = z.object({
  id: z.coerce.number().int().positive().max(POSTGRES_INT_MAX),
});

/**
 * The festival's line-up as CSV or .xlsx ("Exportar" on Participantes), with
 * the columns and reservation statuses chosen in the dialog (`?formato=`,
 * `?columnas=`, `?estados=`, `?externos=`). Admins and festival admins only;
 * the contact columns are dropped here for anyone who is not a full admin,
 * whatever the URL asks for. Never cached, and the rows are never logged.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const profile = await requireAdminOrFestivalAdmin();
  if (!profile) return new Response("No autorizado", { status: 401 });

  const parsed = ParamsSchema.safeParse(await params);
  if (!parsed.success) return new Response("No encontrado", { status: 404 });

  const data = await fetchLineupData(db, parsed.data.id);
  if (!data) return new Response("No encontrado", { status: 404 });

  const search = new URL(request.url).searchParams;
  const options = parseLineupExportParams(
    {
      formato: search.get("formato"),
      columnas: search.get("columnas"),
      estados: search.get("estados"),
      externos: search.get("externos"),
    },
    { isAdmin: profile.role === "admin" },
  );
  const table = buildLineupTable(data, options);
  const filename = lineupExportFilename(data.festival, options.format);
  const headers = {
    "Content-Disposition": `attachment; filename="${filename}"`,
    "Cache-Control": "private, no-store",
  };

  if (options.format === "xlsx") {
    const file = await serializeLineupXlsx(table);
    return new Response(new Uint8Array(file), {
      headers: {
        ...headers,
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      },
    });
  }
  // The BOM makes Excel read the file as UTF-8.
  return new Response(`﻿${serializeLineupCsv(table)}`, {
    headers: { ...headers, "Content-Type": "text/csv; charset=utf-8" },
  });
}
