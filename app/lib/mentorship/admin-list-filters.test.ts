import { describe, expect, it } from "vitest";

import {
  hasMentorshipListFilters,
  mentorshipListHref,
  mentorshipListQuery,
  NO_MENTORSHIP_LIST_FILTERS,
  parseMentorshipAdminId,
  parseMentorshipListFilters,
  withMentorshipListQuery,
} from "@/app/lib/mentorship/admin-list-filters";

const none = NO_MENTORSHIP_LIST_FILTERS;

describe("mentorship list filters", () => {
  it("is the plain list when the URL names nothing", () => {
    expect(parseMentorshipListFilters({})).toEqual(none);
    expect(parseMentorshipListFilters(new URLSearchParams())).toEqual(none);
    expect(none).toMatchObject({
      status: "all",
      direction: "desc",
      limit: 25,
      offset: 0,
    });
  });

  it("reads filters from a query string or a page's search params", () => {
    const expected = {
      status: "shortlisted",
      query: "cami rojas",
      departments: ["Cochabamba", "La Paz"],
      referralSources: ["instagram", "friend"],
      direction: "asc",
      limit: 50,
      offset: 100,
    };
    expect(
      parseMentorshipListFilters(
        new URLSearchParams(
          "status=shortlisted&query=+cami++rojas+&department=La+Paz&department=Cochabamba&referral=friend&referral=instagram&sort=createdAt&direction=asc&limit=50&offset=100",
        ),
      ),
    ).toEqual(expected);
    expect(
      parseMentorshipListFilters({
        status: ["shortlisted", "accepted"],
        query: "cami rojas",
        department: ["La Paz", "Cochabamba"],
        referral: "friend,instagram",
        sort: "createdAt",
        direction: "asc",
        limit: "50",
        offset: "100",
      }),
    ).toEqual(expected);
  });

  it("keeps a filter's values once each, in the form's order", () => {
    const filters = parseMentorshipListFilters(
      new URLSearchParams(
        "department=Tarija&department=Beni&department=Tarija&referral=other&referral=tiktok",
      ),
    );
    expect(filters.departments).toEqual(["Beni", "Tarija"]);
    expect(filters.referralSources).toEqual(["tiktok", "other"]);
  });

  it("falls back to the default for anything it does not know", () => {
    expect(
      parseMentorshipListFilters({
        status: "approved",
        department: ["Lima", "santa cruz", ""],
        referral: ["university", "'; drop table users; --"],
        sort: "fullName",
        direction: "asc",
        limit: "1000",
        offset: "-5",
      }),
    ).toEqual(none);
    // A cleared table filter leaves an empty parameter behind.
    expect(
      parseMentorshipListFilters({ department: "", referral: "" }),
    ).toEqual(none);
    expect(parseMentorshipListFilters({ direction: "asc" }).direction).toBe(
      "desc",
    );
    expect(
      parseMentorshipListFilters({ sort: "createdAt", direction: "up" })
        .direction,
    ).toBe("desc");
    for (const limit of ["0", "24", "2.5", "abc", ""]) {
      expect(parseMentorshipListFilters({ limit }).limit).toBe(25);
    }
    for (const offset of ["1.5", "abc", "99999999999", "2147483648"]) {
      expect(parseMentorshipListFilters({ offset }).offset).toBe(0);
    }
    expect(parseMentorshipListFilters({ offset: "2147483647" }).offset).toBe(
      2147483647,
    );
  });

  it("cuts an over-long search instead of dropping it", () => {
    const { query } = parseMentorshipListFilters({ query: "a".repeat(500) });
    expect(query).toBe("a".repeat(80));
    expect(
      parseMentorshipListFilters({ query: `${"a".repeat(79)} b` }).query,
    ).toBe("a".repeat(79));
  });

  it("writes only what differs from the plain list, and reads it back", () => {
    expect(mentorshipListQuery(none)).toBe("");
    expect(mentorshipListQuery({})).toBe("");

    const filters = {
      status: "waitlist" as const,
      query: "maría josé",
      departments: ["La Paz", "Potosí"],
      referralSources: ["illustrator" as const],
      direction: "asc" as const,
      limit: 100,
      offset: 200,
    };
    const query = mentorshipListQuery(filters);
    expect(query).toBe(
      "status=waitlist&query=mar%C3%ADa+jos%C3%A9&department=La+Paz&department=Potos%C3%AD&referral=illustrator&sort=createdAt&direction=asc&limit=100&offset=200",
    );
    expect(parseMentorshipListFilters(new URLSearchParams(query))).toEqual(
      filters,
    );
  });

  it("builds a path with or without a query", () => {
    expect(withMentorshipListQuery("/dashboard/apadrinamiento/3", "")).toBe(
      "/dashboard/apadrinamiento/3",
    );
    expect(
      withMentorshipListQuery(
        "/dashboard/apadrinamiento/3/9",
        "status=pending",
      ),
    ).toBe("/dashboard/apadrinamiento/3/9?status=pending");
  });

  it("starts over on the first page when the status or the order changes", () => {
    const filters = {
      ...none,
      query: "cami",
      departments: ["Oruro"],
      limit: 50,
      offset: 150,
    };
    expect(
      mentorshipListHref("/dashboard/apadrinamiento/3", filters, {
        status: "pending",
      }),
    ).toBe(
      "/dashboard/apadrinamiento/3?status=pending&query=cami&department=Oruro&limit=50",
    );
    expect(
      mentorshipListHref(
        "/dashboard/apadrinamiento/3",
        { ...filters, status: "pending" },
        { status: "all" },
      ),
    ).toBe("/dashboard/apadrinamiento/3?query=cami&department=Oruro&limit=50");
    expect(
      mentorshipListHref("/dashboard/apadrinamiento/3", none, {
        direction: "asc",
      }),
    ).toBe("/dashboard/apadrinamiento/3?sort=createdAt&direction=asc");
    expect(
      mentorshipListHref(
        "/dashboard/apadrinamiento/3",
        { ...none, direction: "asc" },
        { direction: "desc" },
      ),
    ).toBe("/dashboard/apadrinamiento/3");
  });

  it("knows whether the list is narrowed, the status aside", () => {
    expect(hasMentorshipListFilters(none)).toBe(false);
    expect(hasMentorshipListFilters({ ...none, status: "pending" })).toBe(
      false,
    );
    expect(hasMentorshipListFilters({ ...none, query: "cami" })).toBe(true);
    expect(hasMentorshipListFilters({ ...none, departments: ["Beni"] })).toBe(
      true,
    );
    expect(
      hasMentorshipListFilters({ ...none, referralSources: ["other"] }),
    ).toBe(true);
  });

  it("reads ids from the path, refusing what Postgres would", () => {
    expect(parseMentorshipAdminId("12")).toBe(12);
    expect(parseMentorshipAdminId("2147483647")).toBe(2147483647);
    for (const raw of ["0", "-1", "1.5", "abc", "", "2147483648", "1e3"]) {
      expect(parseMentorshipAdminId(raw)).toBeNull();
    }
    expect(parseMentorshipAdminId(undefined)).toBeNull();
  });
});
