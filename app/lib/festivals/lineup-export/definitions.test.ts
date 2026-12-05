import { describe, expect, it } from "vitest";

import {
  availableLineupColumns,
  DEFAULT_LINEUP_EXPORT_COLUMNS,
  DEFAULT_LINEUP_EXPORT_OPTIONS,
  lineupExportPath,
  parseLineupExportParams,
} from "@/app/lib/festivals/lineup-export/definitions";

describe("parseLineupExportParams", () => {
  it("defaults to the Line-up sheet as .xlsx", () => {
    expect(parseLineupExportParams({}, { isAdmin: false })).toEqual(
      DEFAULT_LINEUP_EXPORT_OPTIONS,
    );
    expect(DEFAULT_LINEUP_EXPORT_COLUMNS).toEqual([
      "numero",
      "participante",
      "espacio",
      "categoria",
      "foto",
      "observaciones",
    ]);
  });

  it("round-trips what the dialog builds", () => {
    const options = {
      format: "csv" as const,
      columns: ["participante" as const, "sector" as const, "correo" as const],
      statuses: ["accepted" as const],
      includeExternals: false,
    };
    const search = new URL(lineupExportPath(9, options), "https://x.test")
      .searchParams;
    expect(
      parseLineupExportParams(
        {
          formato: search.get("formato"),
          columnas: search.get("columnas"),
          estados: search.get("estados"),
          externos: search.get("externos"),
        },
        { isAdmin: true },
      ),
    ).toEqual(options);
  });

  it("drops contact columns for a festival admin, whatever the URL asks", () => {
    const params = { columnas: "participante,correo,telefono" };
    expect(parseLineupExportParams(params, { isAdmin: false }).columns).toEqual(
      ["participante", "correo", "telefono"].slice(0, 1),
    );
    expect(parseLineupExportParams(params, { isAdmin: true }).columns).toEqual([
      "participante",
      "correo",
      "telefono",
    ]);
    expect(
      parseLineupExportParams({ columnas: "correo" }, { isAdmin: false })
        .columns,
    ).toEqual(DEFAULT_LINEUP_EXPORT_COLUMNS);
  });

  it("ignores unknown values instead of failing", () => {
    expect(
      parseLineupExportParams(
        { formato: "pdf", columnas: "nope", estados: "cancelled,rejected" },
        { isAdmin: true },
      ),
    ).toEqual(DEFAULT_LINEUP_EXPORT_OPTIONS);
  });
});

describe("availableLineupColumns", () => {
  it("hides contact columns from festival admins", () => {
    const keys = availableLineupColumns(false).map((column) => column.key);
    expect(keys).not.toContain("correo");
    expect(keys).not.toContain("telefono");
    expect(availableLineupColumns(true).map((column) => column.key)).toEqual(
      expect.arrayContaining(["correo", "telefono"]),
    );
  });
});
