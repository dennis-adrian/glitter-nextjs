import { describe, expect, it } from "vitest";

import {
  isSurveyDestination,
  isSurveySlug,
  parseSurveyUrl,
  SURVEY_DESTINATIONS,
  SURVEY_SLUG_MAX,
  surveyDestination,
  surveyPath,
} from "@/app/lib/surveys/destinations";

const FORM = "https://docs.google.com/forms/d/e/abc/viewform";

describe("parseSurveyUrl", () => {
  it("takes a Google form, long or short, trimmed", () => {
    expect(parseSurveyUrl(`  ${FORM}  `)).toEqual({ ok: true, url: FORM });
    expect(parseSurveyUrl("https://forms.gle/p9nWnymHR3CRkDTw8")).toEqual({
      ok: true,
      url: "https://forms.gle/p9nWnymHR3CRkDTw8",
    });
  });

  it.each([
    ["", "unreadable"],
    ["docs.google.com/forms/d/e/abc/viewform", "unreadable"],
    ["/dashboard", "unreadable"],
    ["http://docs.google.com/forms/d/e/abc/viewform", "not_https"],
    ["javascript:alert(1)", "not_https"],
    ["https://forms.example/abc", "host"],
    ["https://docs.google.com.evil.example/forms/d/e/abc", "host"],
    ["https://evil.example/docs.google.com/forms/", "host"],
    ["https://docs.google.com@evil.example/forms/d/e/abc", "host"],
    ["https://user:pass@docs.google.com/forms/d/e/abc", "host"],
    ["https://docs.google.com:8443/forms/d/e/abc", "host"],
    ["https://DOCS.google.com.:443/forms/d/e/abc", "host"],
    ["https://docs.google.com/document/d/abc/edit", "not_a_form"],
    ["https://docs.google.com/forms/", "not_a_form"],
    ["https://forms.gle/", "not_a_form"],
    [`${FORM}?x=${"a".repeat(2000)}`, "too_long"],
    // Under the limit as typed, over it once the spaces are encoded.
    [`${FORM}?x=${" a".repeat(900)}`, "too_long"],
    ["https://docs.google.com/forms/d/abc123/edit", "editor"],
    ["https://docs.google.com/forms/d/abc123/edit/", "editor"],
    [
      "https://docs.google.com/forms/d/abc123/edit?usp=sharing#responses",
      "editor",
    ],
  ])("refuses %s as %s", (input, problem) => {
    expect(parseSurveyUrl(input)).toEqual({ ok: false, problem });
    expect(isSurveyDestination(input)).toBe(false);
  });
});

describe("parseSurveyUrl on a form's own links", () => {
  it("keeps taking the links Google Forms gives to share", () => {
    for (const url of [
      "https://docs.google.com/forms/d/e/1FAIpQLSc-edit/viewform",
      "https://docs.google.com/forms/d/e/abc/viewform?usp=sf_link",
      "https://docs.google.com/forms/d/abc123/viewform",
      "https://forms.gle/edit",
    ]) {
      expect(parseSurveyUrl(url), url).toEqual({ ok: true, url });
    }
  });
});

describe("survey slugs", () => {
  it("are lowercase words joined by hyphens, up to the limit", () => {
    expect(isSurveySlug("calurosa-navidad-2026")).toBe(true);
    expect(isSurveySlug("a".repeat(SURVEY_SLUG_MAX))).toBe(true);
    expect(isSurveySlug("a".repeat(SURVEY_SLUG_MAX + 1))).toBe(false);
    for (const slug of ["", "Calurosa", "a--b", "-a", "a-", "a b", "../x"]) {
      expect(isSurveySlug(slug), slug).toBe(false);
    }
    expect(surveyPath("calurosa-navidad-2026")).toBe(
      "/survey/calurosa-navidad-2026",
    );
  });
});

describe("surveyDestination", () => {
  const destinations = { "calurosa-navidad": FORM };

  it("returns the form of a known slug", () => {
    expect(surveyDestination("calurosa-navidad", destinations)).toBe(FORM);
  });

  it("returns null for an unknown or malformed slug", () => {
    expect(surveyDestination("otra", destinations)).toBeNull();
    expect(surveyDestination("Calurosa-Navidad", destinations)).toBeNull();
    expect(surveyDestination("../x", destinations)).toBeNull();
    expect(surveyDestination("toString", destinations)).toBeNull();
    expect(surveyDestination("constructor", {})).toBeNull();
  });

  it("refuses an entry the route may not send anyone to", () => {
    expect(surveyDestination("a", { a: "http://forms.gle/x" })).toBeNull();
    expect(surveyDestination("a", { a: "https://forms.example/x" })).toBeNull();
    expect(surveyDestination("a", { a: "/dashboard" })).toBeNull();
  });

  it("holds only valid entries", () => {
    for (const [slug, url] of Object.entries(SURVEY_DESTINATIONS)) {
      expect(isSurveySlug(slug), slug).toBe(true);
      expect(isSurveyDestination(url), slug).toBe(true);
    }
  });
});
