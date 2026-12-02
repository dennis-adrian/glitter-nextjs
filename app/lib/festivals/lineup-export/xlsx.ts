import "server-only";

import writeExcelFile from "write-excel-file/node";

import type { LineupTable } from "@/app/lib/festivals/lineup-export/build";

/**
 * The line-up as a one-sheet workbook: a bold, frozen header over the rows.
 * Text is written as string cells, never as formulas, so a name that starts
 * with "=" stays a name without the quote the CSV needs.
 */
export async function serializeLineupXlsx(table: LineupTable): Promise<Buffer> {
  const header = table.columns.map((column) => ({
    value: column.header,
    fontWeight: "bold" as const,
  }));
  const rows = table.rows.map((row) =>
    row.map((cell) =>
      typeof cell === "number"
        ? { value: cell, type: Number }
        : { value: cell, type: String },
    ),
  );
  return writeExcelFile([header, ...rows], {
    sheet: "Lista Line-up",
    columns: table.columns.map((column) => ({ width: column.width })),
    stickyRowsCount: 1,
  }).toBuffer();
}
