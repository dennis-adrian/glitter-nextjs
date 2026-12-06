import { describe, expect, it } from "vitest";

import {
  ageAtApplication,
  formatMentorshipApplicationCount,
  formatMentorshipBirthdate,
  formatMentorshipDateTime,
  formatMentorshipShortDate,
  MENTORSHIP_APPLICATION_STATUSES,
  MENTORSHIP_MERCH_BUDGET_ADMIN_LABELS,
  MENTORSHIP_REFERRAL_ADMIN_LABELS,
  MENTORSHIP_STATUS_FILTER_LABELS,
  MENTORSHIP_STATUS_LABELS,
  MENTORSHIP_WEEKLY_HOURS_ADMIN_LABELS,
  mentorshipApplicationAdminPath,
  mentorshipCallAdminPath,
  mentorshipLinkText,
} from "@/app/lib/mentorship/admin-definitions";
import {
  MENTORSHIP_MERCH_BUDGET_VALUES,
  MENTORSHIP_REFERRAL_VALUES,
  MENTORSHIP_WEEKLY_HOURS_VALUES,
} from "@/app/lib/mentorship/definitions";
import {
  mentorshipApplicationStatusEnum,
  mentorshipMerchBudgetEnum,
  mentorshipReferralSourceEnum,
  mentorshipWeeklyHoursEnum,
} from "@/db/schema";

describe("mentorship admin definitions", () => {
  it("labels every value the database enums hold", () => {
    expect([...MENTORSHIP_APPLICATION_STATUSES].sort()).toEqual(
      [...mentorshipApplicationStatusEnum.enumValues].sort(),
    );
    for (const status of mentorshipApplicationStatusEnum.enumValues) {
      expect(MENTORSHIP_STATUS_LABELS[status]).toBeTruthy();
      expect(MENTORSHIP_STATUS_FILTER_LABELS[status]).toBeTruthy();
    }
    for (const value of mentorshipReferralSourceEnum.enumValues) {
      expect(MENTORSHIP_REFERRAL_VALUES).toContain(value);
      expect(MENTORSHIP_REFERRAL_ADMIN_LABELS[value]).toBeTruthy();
    }
    for (const value of mentorshipWeeklyHoursEnum.enumValues) {
      expect(MENTORSHIP_WEEKLY_HOURS_VALUES).toContain(value);
      expect(MENTORSHIP_WEEKLY_HOURS_ADMIN_LABELS[value]).toBeTruthy();
    }
    for (const value of mentorshipMerchBudgetEnum.enumValues) {
      expect(MENTORSHIP_MERCH_BUDGET_VALUES).toContain(value);
      expect(MENTORSHIP_MERCH_BUDGET_ADMIN_LABELS[value]).toBeTruthy();
    }
  });

  it("builds the section's paths", () => {
    expect(mentorshipCallAdminPath(3)).toBe("/dashboard/apadrinamiento/3");
    expect(mentorshipApplicationAdminPath(3, 41)).toBe(
      "/dashboard/apadrinamiento/3/41",
    );
  });

  it("counts whole years on the La Paz day the application arrived", () => {
    // 03:59 UTC on the 14th is still the 13th in La Paz: the day before
    // the 18th birthday.
    expect(
      ageAtApplication("2008-12-14", new Date("2026-12-14T03:59:00.000Z")),
    ).toBe(17);
    expect(
      ageAtApplication("2008-12-14", new Date("2026-12-14T04:00:00.000Z")),
    ).toBe(18);
    expect(
      ageAtApplication("2003-03-14", new Date("2026-12-06T15:00:00.000Z")),
    ).toBe(23);
  });

  it("gives no age for a birth date it cannot read, or one in the future", () => {
    const applied = new Date("2026-12-06T15:00:00.000Z");
    expect(ageAtApplication("", applied)).toBeNull();
    expect(ageAtApplication("not-a-date", applied)).toBeNull();
    expect(ageAtApplication("2030-01-01", applied)).toBeNull();
  });

  it("says dates on La Paz's clock", () => {
    const instant = new Date("2026-12-06T02:32:00.000Z");
    expect(formatMentorshipShortDate(instant)).toBe("5 dic 2026");
    expect(formatMentorshipDateTime(instant)).toBe(
      "5 de diciembre de 2026, 22:32",
    );
    expect(formatMentorshipBirthdate("2003-03-04")).toBe("04/03/2003");
    expect(formatMentorshipBirthdate("nope")).toBe("nope");
  });

  it("counts applications in words", () => {
    expect(formatMentorshipApplicationCount(0)).toBe("0 postulaciones");
    expect(formatMentorshipApplicationCount(1)).toBe("1 postulación");
    expect(formatMentorshipApplicationCount(240)).toBe("240 postulaciones");
  });

  it("shortens a link to what tells it apart", () => {
    expect(mentorshipLinkText("https://www.instagram.com/camidibuja/")).toBe(
      "instagram.com/camidibuja",
    );
    expect(mentorshipLinkText("http://behance.net/cami")).toBe(
      "behance.net/cami",
    );
  });
});
