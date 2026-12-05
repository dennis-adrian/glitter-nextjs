import { describe, expect, it } from "vitest";

import { MENTORSHIP_DEFAULT_FESTIVAL } from "@/app/lib/mentorship/content";
import type { MentorshipCall } from "@/app/lib/mentorship/definitions";
import {
  formatMentorshipPeriod,
  formatMentorshipPlaces,
  mentorshipCallState,
  mentorshipCallView,
  mentorshipToday,
} from "@/app/lib/mentorship/format";

/** The first round: 5 to 20 December 2026, on La Paz's clock (UTC−4). */
const call: MentorshipCall = {
  id: 1,
  title: "Programa de Apadrinamiento 2027",
  places: 2,
  applicationsOpenAt: new Date("2026-12-05T04:00:00.000Z"),
  applicationsCloseAt: new Date("2026-12-21T03:59:59.000Z"),
  resultsOn: "2027-01-08",
  festivalName: null,
  termsVersion: "2026-12-v1",
};

describe("mentorshipCallState", () => {
  it.each([
    ["2026-12-05T03:59:59.000Z", "upcoming"],
    ["2026-12-05T04:00:00.000Z", "open"],
    ["2026-12-21T03:59:59.000Z", "open"],
    ["2026-12-21T04:00:00.000Z", "closed"],
  ] as const)("is %s → %s", (now, state) => {
    expect(mentorshipCallState(call, new Date(now))).toBe(state);
  });
});

describe("mentorshipCallView", () => {
  it("labels the main button by the round's dates", () => {
    expect(
      mentorshipCallView(call, new Date("2026-12-01T12:00:00.000Z")).applyLabel,
    ).toBe("Postulá desde el 5 de diciembre");
    expect(
      mentorshipCallView(call, new Date("2026-12-10T12:00:00.000Z")).applyLabel,
    ).toBe("Postulá hasta el 20 de diciembre");
    expect(
      mentorshipCallView(call, new Date("2026-12-22T12:00:00.000Z")).applyLabel,
    ).toBe("Convocatoria cerrada");
  });

  it("reads every date on La Paz's calendar", () => {
    const view = mentorshipCallView(call, new Date("2026-12-10T12:00:00.000Z"));
    expect(view).toMatchObject({
      opensOn: "5 de diciembre",
      // 03:59 UTC on the 21st is still the 20th in La Paz.
      closesOn: "20 de diciembre",
      closesOnLong: "20 de diciembre de 2026",
      period: "entre el 5 y el 20 de diciembre de 2026",
      range: "del 5 al 20 de diciembre de 2026",
      seats: "2 cupos",
      resultsOn: "8 de enero de 2027",
      places: "2 personas",
    });
  });

  it("names the festival generically until the round has one", () => {
    expect(mentorshipCallView(call).festival).toBe(MENTORSHIP_DEFAULT_FESTIVAL);
    expect(
      mentorshipCallView({ ...call, festivalName: "Glitter v12" }).festival,
    ).toBe("Glitter v12");
  });
});

describe("formatMentorshipPeriod", () => {
  it("names both months when the round crosses one", () => {
    expect(
      formatMentorshipPeriod(
        new Date("2026-11-28T04:00:00.000Z"),
        new Date("2026-12-06T03:59:59.000Z"),
      ),
    ).toBe("entre el 28 de noviembre y el 5 de diciembre de 2026");
  });

  it("names both years when the round crosses one", () => {
    expect(
      formatMentorshipPeriod(
        new Date("2026-12-20T04:00:00.000Z"),
        new Date("2027-01-11T03:59:59.000Z"),
      ),
    ).toBe("entre el 20 de diciembre de 2026 y el 10 de enero de 2027");
  });
});

describe("mentorshipToday", () => {
  it("is La Paz's date, which trails UTC for four hours", () => {
    expect(mentorshipToday(new Date("2026-12-11T03:30:00.000Z"))).toBe(
      "2026-12-10",
    );
    expect(mentorshipToday(new Date("2026-12-11T04:00:00.000Z"))).toBe(
      "2026-12-11",
    );
  });
});

describe("formatMentorshipPlaces", () => {
  it("agrees in number", () => {
    expect(formatMentorshipPlaces(1)).toBe("1 persona");
    expect(formatMentorshipPlaces(2)).toBe("2 personas");
  });
});
