import { describe, expect, it } from "vitest";

import {
  birthdateBounds,
  countVolunteerListFilters,
  foldForSearch,
  hasVolunteerListFilters,
  NO_VOLUNTEER_LIST_FILTERS,
  parseVolunteerListFilters,
  parseVolunteerPeopleSort,
  parseVolunteerReviewSort,
  searchWords,
  SEARCH_FOLD_FROM,
  SEARCH_FOLD_TO,
  volunteerFilterChips,
  volunteerFilterOptions,
  volunteerListQuery,
  withListQuery,
} from "@/app/lib/volunteers/admin-list-filters";
import {
  volunteerPeopleHref,
  volunteerPersonHref,
  volunteerReviewHref,
} from "@/app/lib/volunteers/admin-tasks";

const none = NO_VOLUNTEER_LIST_FILTERS;

describe("volunteer list filters", () => {
  it("reads the order, falling back to each list's default", () => {
    expect(parseVolunteerReviewSort("menores")).toBe("menores");
    expect(parseVolunteerReviewSort("sin-turnos")).toBe("antiguas");
    expect(parseVolunteerReviewSort(["nombre"])).toBe("antiguas");
    expect(parseVolunteerPeopleSort("nombre")).toBe("nombre");
    expect(parseVolunteerPeopleSort("antiguas")).toBe("sin-turnos");
  });

  it("reads filters from a query string or a page's search params", () => {
    const expected = {
      query: "ana mamani",
      ageMin: 18,
      ageMax: 25,
      link: "si",
      image: "no",
      roleIds: [2, 7],
      shiftIds: [4],
      skills: ["photography", "own_camera"],
      assigned: null,
    };
    expect(
      parseVolunteerListFilters(
        new URLSearchParams(
          "q=+ana++mamani+&edadMin=25&edadMax=18&enlace=si&imagen=no&rol=7,2,7,x,0&turno=4&habilidad=own_camera,nope,photography&asignados=sin",
        ),
      ),
    ).toEqual(expected);
    expect(
      parseVolunteerListFilters(
        {
          q: ["ana mamani", "otra"],
          edadMin: "18",
          edadMax: "25",
          enlace: "si",
          imagen: "no",
          rol: "2,7",
          turno: "4",
          habilidad: "photography,own_camera",
          asignados: "sin",
        },
        { people: true },
      ),
    ).toEqual({ ...expected, assigned: "sin" });
  });

  it("leaves off whatever the URL names wrong", () => {
    expect(
      parseVolunteerListFilters(
        new URLSearchParams(
          "edadMin=-3&edadMax=999&enlace=quizas&imagen=&rol=99999999999&turno=1.5&habilidad=&q=",
        ),
      ),
    ).toEqual(none);
    expect(parseVolunteerListFilters({})).toEqual(none);
    expect(
      parseVolunteerListFilters(new URLSearchParams(`q=${"a".repeat(200)}`))
        .query,
    ).toHaveLength(80);
  });

  it("writes the same query string it reads", () => {
    const filters = {
      ...none,
      query: "josé",
      ageMin: 20,
      roleIds: [3, 5],
      skills: ["events" as const],
    };
    const query = volunteerListQuery("turnos", "antiguas", filters);
    expect(query).toBe(
      "orden=turnos&q=jos%C3%A9&edadMin=20&rol=3,5&habilidad=events",
    );
    expect(parseVolunteerListFilters(new URLSearchParams(query))).toEqual(
      filters,
    );
    expect(volunteerListQuery("antiguas", "antiguas", none)).toBe("");
    expect(withListQuery("/x", "")).toBe("/x");
    expect(withListQuery("/x?a=1", "q=b")).toBe("/x?a=1&q=b");
  });

  it("carries the filters in Revisar's and Por persona's links", () => {
    const filters = { ...none, link: "si" as const };
    expect(volunteerReviewHref(3, "antiguas", 9, filters)).toBe(
      "/dashboard/festivals/3/volunteers/9?enlace=si",
    );
    expect(volunteerReviewHref(3, "nombre", undefined, filters)).toBe(
      "/dashboard/festivals/3/volunteers?orden=nombre&enlace=si",
    );
    expect(volunteerPeopleHref(3, "sin-turnos")).toBe(
      "/dashboard/festivals/3/volunteers/asignar/personas",
    );
    expect(volunteerPeopleHref(3, "nombre", filters)).toBe(
      "/dashboard/festivals/3/volunteers/asignar/personas?orden=nombre&enlace=si",
    );
    // A person opened from "Por persona" remembers that list; from a shift
    // there is no list to remember.
    expect(
      volunteerPersonHref(3, 9, { kind: "personas" }, "todas", "enlace=si"),
    ).toBe(
      "/dashboard/festivals/3/volunteers/9?desde=personas&grupo=todas&enlace=si",
    );
    expect(
      volunteerPersonHref(3, 9, { kind: "turno", shiftId: 4 }, null, "q=a"),
    ).toBe("/dashboard/festivals/3/volunteers/9?desde=turno-4");
  });

  it("counts what is on and names it, each chip with the filters without it", () => {
    const filters = {
      ...none,
      query: "ana",
      ageMin: 18,
      ageMax: 25,
      image: "si" as const,
      roleIds: [2, 99],
      shiftIds: [4],
      skills: ["own_camera" as const],
    };
    expect(countVolunteerListFilters(filters)).toBe(6);
    expect(countVolunteerListFilters({ ...none, query: "ana" })).toBe(0);
    expect(hasVolunteerListFilters({ ...none, query: "ana" })).toBe(true);
    expect(hasVolunteerListFilters(none)).toBe(false);

    const chips = volunteerFilterChips(filters, {
      roles: [{ id: 2, label: "Fotografía" }],
      shifts: [{ id: 4, label: "Sáb 19 · 10:00–14:00", detail: "Festival" }],
    });
    expect(chips.map((chip) => chip.label)).toEqual([
      "18 a 25 años",
      "Autorizó su imagen",
      "Fotografía",
      "Rol que ya no está",
      "Sáb 19 · 10:00–14:00",
      "Tiene cámara propia o iPhone",
    ]);
    expect(chips[0]!.without).toEqual({
      ...filters,
      ageMin: null,
      ageMax: null,
    });
    expect(chips[3]!.without.roleIds).toEqual([2]);
    expect(
      volunteerFilterChips(
        { ...none, ageMin: 30 },
        { roles: [], shifts: [] },
      )[0]!.label,
    ).toBe("Desde 30 años");
    expect(
      volunteerFilterChips(
        { ...none, ageMax: 30 },
        { roles: [], shifts: [] },
      )[0]!.label,
    ).toBe("Hasta 30 años");
  });

  it("offers the call's active roles and shifts, shifts in time order", () => {
    const at = (iso: string) => new Date(`${iso}:00-04:00`);
    expect(
      volunteerFilterOptions({
        roles: [
          { id: 1, name: "Fotografía", isActive: true },
          { id: 2, name: "Viejo", isActive: false },
        ],
        shifts: [
          {
            id: 8,
            label: "Festival",
            startsAt: at("2026-12-19T10:00"),
            endsAt: at("2026-12-19T14:00"),
            isActive: true,
          },
          {
            id: 9,
            label: "Montaje",
            startsAt: at("2026-12-18T15:00"),
            endsAt: at("2026-12-18T19:00"),
            isActive: true,
          },
          {
            id: 10,
            label: "Baja",
            startsAt: at("2026-12-18T08:00"),
            endsAt: at("2026-12-18T09:00"),
            isActive: false,
          },
        ],
      }),
    ).toEqual({
      roles: [{ id: 1, label: "Fotografía" }],
      shifts: [
        { id: 9, label: "Vie 18 · 15:00–19:00", detail: "Montaje" },
        { id: 8, label: "Sáb 19 · 10:00–14:00", detail: "Festival" },
      ],
    });
  });

  it("turns an age range into birth dates, in whole years on La Paz's day", () => {
    const today = new Date("2026-12-02T15:00:00Z");
    expect(birthdateBounds({ ageMin: 18, ageMax: 25 }, today)).toEqual({
      bornOnOrBefore: "2008-12-02",
      bornAfter: "2000-12-02",
    });
    expect(birthdateBounds({ ageMin: null, ageMax: null }, today)).toEqual({
      bornOnOrBefore: null,
      bornAfter: null,
    });
    // 02:00 UTC is still the day before in La Paz.
    expect(
      birthdateBounds(
        { ageMin: 18, ageMax: null },
        new Date("2026-12-02T02:00:00Z"),
      ).bornOnOrBefore,
    ).toBe("2008-12-01");
  });

  it("folds accents and case the same way for the words and the columns", () => {
    expect(foldForSearch("MARÍA Güemes Ñandú")).toBe("maria guemes ñandu");
    expect(searchWords("  Mejía   MARÍA ")).toEqual(["mejia", "maria"]);
    expect(searchWords("a b c d e f g h")).toHaveLength(6);
    expect(SEARCH_FOLD_FROM).toHaveLength(SEARCH_FOLD_TO.length);
  });
});
