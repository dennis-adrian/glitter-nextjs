// @vitest-environment node

import { describe, expect, it, vi } from "vitest";

import { serializeLineupXlsx } from "@/app/lib/festivals/lineup-export/xlsx";

vi.mock("server-only", () => ({}));

describe("serializeLineupXlsx", () => {
  it("returns a zip container, as an .xlsx is", async () => {
    const file = await serializeLineupXlsx({
      columns: [
        { key: "numero", header: "#", width: 6 },
        { key: "participante", header: "Participante", width: 32 },
      ],
      rows: [[1, "Patuju"]],
    });
    expect(file.subarray(0, 2).toString("latin1")).toBe("PK");
    expect(file.length).toBeGreaterThan(500);
  });
});
