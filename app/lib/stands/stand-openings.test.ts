// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  describeStandOpening,
  openedStands,
  type StandSnapshot,
  standOpeningTriggers,
  subcategoriesLoosened,
} from "@/app/lib/stands/stand-openings";

function stand(values: Partial<StandSnapshot> = {}): StandSnapshot {
  return {
    id: 1,
    status: "available",
    standCategory: "illustration",
    subcategoryIds: [],
    ...values,
  };
}

describe("standOpeningTriggers", () => {
  it("counts enabling a disabled stand", () => {
    expect(
      standOpeningTriggers(stand({ status: "disabled" }), stand()),
    ).toEqual(["enabled"]);
  });

  it("counts a category change, only when the stand ends available", () => {
    expect(
      standOpeningTriggers(
        stand({ standCategory: "gastronomy" }),
        stand({ standCategory: "entrepreneurship" }),
      ),
    ).toEqual(["category_changed"]);
    expect(
      standOpeningTriggers(
        stand({ standCategory: "gastronomy", status: "disabled" }),
        stand({ standCategory: "entrepreneurship", status: "disabled" }),
      ),
    ).toEqual([]);
  });

  it("counts a new stand only when it can be reserved", () => {
    expect(standOpeningTriggers(null, stand())).toEqual(["created"]);
    expect(standOpeningTriggers(null, stand({ status: "disabled" }))).toEqual(
      [],
    );
    expect(
      standOpeningTriggers(null, stand({ standCategory: "none" })),
    ).toEqual([]);
  });

  it("ignores stands freed or left alone, and categories nobody has", () => {
    for (const status of ["held", "reserved", "confirmed"]) {
      expect(standOpeningTriggers(stand({ status }), stand())).toEqual([]);
    }
    expect(standOpeningTriggers(stand(), stand())).toEqual([]);
    expect(
      standOpeningTriggers(
        stand({ status: "disabled" }),
        stand({ standCategory: "new_artist" }),
      ),
    ).toEqual([]);
    expect(
      standOpeningTriggers(stand(), stand({ status: "disabled" })),
    ).toEqual([]);
  });

  it("counts loosened subcategory limits, not tightened ones", () => {
    expect(subcategoriesLoosened([1], [])).toBe(true);
    expect(subcategoriesLoosened([1], [1, 2])).toBe(true);
    expect(subcategoriesLoosened([1, 2], [2])).toBe(false);
    expect(subcategoriesLoosened([], [3])).toBe(false);
    expect(subcategoriesLoosened([], [])).toBe(false);
    expect(
      standOpeningTriggers(
        stand({ subcategoryIds: [4] }),
        stand({ subcategoryIds: [] }),
      ),
    ).toEqual(["subcategories_loosened"]);
  });

  it("keeps every reason a save had", () => {
    expect(
      standOpeningTriggers(
        stand({
          status: "disabled",
          standCategory: "gastronomy",
          subcategoryIds: [1],
        }),
        stand({ subcategoryIds: [] }),
      ),
    ).toEqual(["enabled", "category_changed", "subcategories_loosened"]);
  });
});

describe("openedStands", () => {
  it("lists what the save opened, with labels as admins read them", () => {
    const before = new Map([
      [1, stand({ id: 1, status: "disabled" })],
      [2, stand({ id: 2 })],
    ]);
    expect(
      openedStands(before, [
        { ...stand({ id: 2 }), label: "A", standNumber: 2 },
        { ...stand({ id: 1 }), label: "A", standNumber: 1 },
        {
          ...stand({ id: 9, standCategory: "gastronomy" }),
          label: null,
          standNumber: 9,
        },
      ]),
    ).toEqual([
      { id: 1, label: "A1", category: "illustration", triggers: ["enabled"] },
      { id: 9, label: "9", category: "gastronomy", triggers: ["created"] },
    ]);
  });
});

describe("describeStandOpening", () => {
  it("groups stands by what happened to them", () => {
    expect(
      describeStandOpening([
        { label: "A1", triggers: ["enabled"] },
        { label: "A2", triggers: ["enabled", "category_changed"] },
        { label: "B3", triggers: ["category_changed"] },
      ]),
    ).toBe("Habilitó A1 y A2 · Cambió de categoría A2 y B3");
  });

  it("stays short on a large bulk save", () => {
    const stands = Array.from({ length: 9 }, (_, i) => ({
      label: `S${i + 1}`,
      triggers: ["enabled" as const],
    }));
    expect(describeStandOpening(stands)).toBe(
      "Habilitó S1, S2, S3, S4, S5, S6 y 3 más",
    );
  });
});
