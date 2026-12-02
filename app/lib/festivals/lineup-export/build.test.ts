import { describe, expect, it } from "vitest";

import {
  buildLineupTable,
  instagramUrl,
  lineupExportFilename,
  serializeLineupCsv,
  type LineupPerson,
  type LineupReservation,
  type LineupStand,
} from "@/app/lib/festivals/lineup-export/build";
import {
  DEFAULT_LINEUP_EXPORT_COLUMNS,
  LINEUP_EXPORT_STATUSES,
} from "@/app/lib/festivals/lineup-export/definitions";

const SECTOR_A = { id: 20, name: "Galería", order: 1 };
const SECTOR_B = { id: 10, name: "Patio", order: 2 };

function stand(
  label: string,
  standNumber: number,
  overrides: Partial<LineupStand> = {},
): LineupStand {
  return {
    label,
    standNumber,
    standCategory: "illustration",
    sector: SECTOR_A,
    ...overrides,
  };
}

function person(
  name: string,
  overrides: Partial<LineupPerson> = {},
): LineupPerson {
  return {
    kind: "profile",
    name,
    fullName: `${name} Apellido`,
    category: "illustration",
    categoryLabel: null,
    imageUrl: `https://utfs.io/f/${name}`,
    subcategories: [],
    participationType: "standard",
    instagram: null,
    otherSocials: [],
    email: `${name}@example.com`,
    phone: "70000000",
    isOwner: false,
    ...overrides,
  };
}

function reservation(
  id: number,
  stands: LineupStand[],
  people: LineupPerson[],
  status: LineupReservation["status"] = "accepted",
): LineupReservation {
  return { id, status, stands, people };
}

const ALL = {
  columns: DEFAULT_LINEUP_EXPORT_COLUMNS,
  statuses: LINEUP_EXPORT_STATUSES,
  includeExternals: true,
};

describe("buildLineupTable", () => {
  it("writes the Line-up sheet's six columns by default", () => {
    const table = buildLineupTable(
      { reservations: [reservation(1, [stand("A", 1)], [person("Patuju")])] },
      ALL,
    );
    expect(table.columns.map((column) => column.header)).toEqual([
      "#",
      "Participante",
      "Espacio",
      "Categoría",
      "URL foto de perfil",
      "Observaciones",
    ]);
    expect(table.rows).toEqual([
      [1, "Patuju", "A1", "Ilustración", "https://utfs.io/f/Patuju", ""],
    ]);
  });

  it("orders by sector, then stand letter and number, numerically", () => {
    const table = buildLineupTable(
      {
        reservations: [
          reservation(1, [stand("G", 2, { sector: SECTOR_B })], [person("g2")]),
          reservation(2, [stand("A", 10)], [person("a10")]),
          reservation(3, [stand("B", 1)], [person("b1")]),
          reservation(4, [stand("A", 2)], [person("a2")]),
          reservation(5, [stand("Z", 1, { sector: null })], [person("z1")]),
          reservation(6, [stand("C", 1, { sector: SECTOR_B })], [person("c1")]),
        ],
      },
      { ...ALL, columns: ["numero", "participante", "espacio"] },
    );
    expect(table.rows).toEqual([
      [1, "a2", "A2"],
      [2, "a10", "A10"],
      [3, "b1", "B1"],
      [4, "c1", "C1"],
      [5, "g2", "G2"],
      [6, "z1", "Z1"],
    ]);
  });

  it("gives each person of a shared stand a row, owner first", () => {
    const table = buildLineupTable(
      {
        reservations: [
          reservation(
            1,
            [stand("A", 10)],
            [person("shayquiet"), person("heyiizzy", { isOwner: true })],
          ),
        ],
      },
      { ...ALL, columns: ["numero", "participante", "espacio"] },
    );
    expect(table.rows).toEqual([
      [1, "heyiizzy", "A10"],
      [2, "shayquiet", "A10"],
    ]);
  });

  it("joins a two-stand reservation as 'A5 - A6' and places it by its first stand", () => {
    const table = buildLineupTable(
      {
        reservations: [
          reservation(1, [stand("A", 7)], [person("Neya")]),
          reservation(2, [stand("A", 6), stand("A", 5)], [person("Pandora")]),
        ],
      },
      { ...ALL, columns: ["participante", "espacio"] },
    );
    expect(table.rows).toEqual([
      ["Pandora", "A5 - A6"],
      ["Neya", "A7"],
    ]);
  });

  it("notes reservations that are not confirmed yet", () => {
    const table = buildLineupTable(
      {
        reservations: [
          reservation(1, [stand("G", 18)], [person("MILO")], "pending"),
          reservation(
            2,
            [stand("G", 19)],
            [person("Alquimia")],
            "verification_payment",
          ),
        ],
      },
      { ...ALL, columns: ["participante", "observaciones", "estado"] },
    );
    expect(table.rows).toEqual([
      ["MILO", "Esta reserva está pendiente de pago", "Pendiente de pago"],
      [
        "Alquimia",
        "El pago de esta reserva está en verificación",
        "Verificación de pago",
      ],
    ]);
  });

  it("filters by status and renumbers", () => {
    const table = buildLineupTable(
      {
        reservations: [
          reservation(1, [stand("A", 1)], [person("pendiente")], "pending"),
          reservation(2, [stand("A", 2)], [person("confirmada")]),
        ],
      },
      { ...ALL, statuses: ["accepted"], columns: ["numero", "participante"] },
    );
    expect(table.rows).toEqual([[1, "confirmada"]]);
  });

  it("lists externals with their own category, and drops them on request", () => {
    const external = person("Alcaldía", {
      kind: "external",
      category: null,
      categoryLabel: "Entidad pública",
      fullName: "",
    });
    const data = {
      reservations: [reservation(1, [stand("Z", 901)], [external])],
    };
    const columns = ["participante", "categoria", "categoria_clave"] as const;
    expect(buildLineupTable(data, { ...ALL, columns }).rows).toEqual([
      ["Alcaldía", "Entidad pública", ""],
    ]);
    expect(
      buildLineupTable(data, { ...ALL, columns, includeExternals: false }).rows,
    ).toEqual([]);
  });

  it("falls back to the stand's category for a profile without one", () => {
    const table = buildLineupTable(
      {
        reservations: [
          reservation(
            1,
            [stand("G", 1, { standCategory: "gastronomy" })],
            [person("sin", { category: "none" })],
          ),
          reservation(
            2,
            [stand("A", 1)],
            [person("nuevo", { category: "new_artist" })],
          ),
          reservation(
            3,
            [stand("C", 1)],
            [person("emp", { category: "entrepreneurship" })],
          ),
        ],
      },
      { ...ALL, columns: ["participante", "categoria", "categoria_clave"] },
    );
    expect(table.rows).toEqual([
      ["nuevo", "Ilustración", "illustration"],
      ["emp", "Emprendimiento", "entrepreneurship"],
      ["sin", "Gastronomía", "gastronomy"],
    ]);
  });

  it("writes the optional columns in registry order whatever order is asked", () => {
    const table = buildLineupTable(
      {
        reservations: [
          reservation(
            7,
            [stand("A", 1)],
            [
              person("Ana", {
                subcategories: ["Stickers", "Prints"],
                instagram: "https://www.instagram.com/ana.dibuja",
                otherSocials: [{ type: "tiktok", username: "ana" }],
                participationType: "live_activity",
              }),
            ],
          ),
        ],
      },
      {
        ...ALL,
        columns: [
          "telefono",
          "correo",
          "otras_redes",
          "instagram",
          "nombre_completo",
          "tipo",
          "subcategorias",
          "reserva",
          "sector",
        ],
      },
    );
    expect(table.columns.map((column) => column.key)).toEqual([
      "sector",
      "reserva",
      "subcategorias",
      "tipo",
      "nombre_completo",
      "instagram",
      "otras_redes",
      "correo",
      "telefono",
    ]);
    expect(table.rows).toEqual([
      [
        "Galería",
        7,
        "Stickers, Prints",
        "Actividad en vivo",
        "Ana Apellido",
        "https://www.instagram.com/ana.dibuja",
        "TikTok: ana",
        "Ana@example.com",
        "70000000",
      ],
    ]);
  });

  it("leaves out a reservation with no active stand", () => {
    const table = buildLineupTable(
      { reservations: [reservation(1, [], [person("fantasma")])] },
      ALL,
    );
    expect(table.rows).toEqual([]);
  });
});

describe("serializeLineupCsv", () => {
  it("quotes cells and neutralises formulas", () => {
    const table = buildLineupTable(
      {
        reservations: [
          reservation(1, [stand("A", 1)], [person('=HYPERLINK("x")')]),
        ],
      },
      { ...ALL, columns: ["numero", "participante", "espacio"] },
    );
    expect(serializeLineupCsv(table)).toBe(
      '"#","Participante","Espacio"\n"1","\'=HYPERLINK(""x"")","A1"',
    );
  });
});

describe("lineupExportFilename", () => {
  it("slugs the festival name and dates the file in La Paz", () => {
    const today = new Date("2026-12-02T02:00:00Z");
    expect(
      lineupExportFilename(
        { id: 4, name: "Glitter 11ª Edición" },
        "xlsx",
        today,
      ),
    ).toBe("line-up-glitter-11-edicion-2026-12-01.xlsx");
    expect(lineupExportFilename({ id: 4, name: "¡¡!!" }, "csv", today)).toBe(
      "line-up-4-2026-12-01.csv",
    );
  });
});

describe("instagramUrl", () => {
  it("turns a handle into a profile link and keeps a link as it is", () => {
    expect(instagramUrl("patuju.art")).toBe(
      "https://www.instagram.com/patuju.art",
    );
    expect(instagramUrl(" @patuju.art ")).toBe(
      "https://www.instagram.com/patuju.art",
    );
    expect(instagramUrl("https://instagram.com/cafe")).toBe(
      "https://instagram.com/cafe",
    );
    expect(instagramUrl("instagram.com/cafe")).toBe(
      "https://instagram.com/cafe",
    );
    expect(instagramUrl("")).toBeNull();
    expect(instagramUrl("@")).toBeNull();
    expect(instagramUrl(null)).toBeNull();
  });
});
