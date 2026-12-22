import { describe, expect, it } from "vitest";

import {
  isSurveyDestination,
  SURVEY_DESTINATIONS,
  SURVEY_SLUG_PATTERN,
  surveyDestination,
} from "@/app/lib/surveys/destinations";

describe("surveyDestination", () => {
  const destinations = { "calurosa-navidad": "https://forms.example/abc" };

  it("returns the form of a known slug", () => {
    expect(surveyDestination("calurosa-navidad", destinations)).toBe(
      "https://forms.example/abc",
    );
  });

  it("returns null for an unknown or malformed slug", () => {
    expect(surveyDestination("otra", destinations)).toBeNull();
    expect(surveyDestination("Calurosa-Navidad", destinations)).toBeNull();
    expect(surveyDestination("../x", destinations)).toBeNull();
    expect(surveyDestination("toString", destinations)).toBeNull();
    expect(surveyDestination("constructor", {})).toBeNull();
  });

  it("refuses an entry that is not an https address", () => {
    expect(surveyDestination("a", { a: "http://forms.example/x" })).toBeNull();
    expect(surveyDestination("a", { a: "javascript:alert(1)" })).toBeNull();
    expect(surveyDestination("a", { a: "/dashboard" })).toBeNull();
    expect(isSurveyDestination("https://localhost/x")).toBe(false);
  });

  it("holds only valid entries", () => {
    for (const [slug, url] of Object.entries(SURVEY_DESTINATIONS)) {
      expect(slug).toMatch(SURVEY_SLUG_PATTERN);
      expect(isSurveyDestination(url), slug).toBe(true);
    }
  });
});
