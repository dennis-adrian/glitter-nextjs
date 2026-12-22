import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/lib/surveys/destinations", async (original) => ({
  ...(await original<typeof import("@/app/lib/surveys/destinations")>()),
  SURVEY_DESTINATIONS: { "calurosa-navidad": "https://forms.example/abc" },
  surveyDestination: (slug: string) =>
    slug === "calurosa-navidad" ? "https://forms.example/abc" : null,
}));

import { GET } from "@/app/(site)/(routes)/survey/[slug]/route";

function visit(slug: string) {
  return GET(new NextRequest(`https://glitter.test/survey/${slug}`), {
    params: Promise.resolve({ slug }),
  });
}

describe("GET /survey/[slug]", () => {
  it("sends a known slug on to its form, uncached", async () => {
    const response = await visit("calurosa-navidad");
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("https://forms.example/abc");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("sends an unknown slug home, never outside the site", async () => {
    const response = await visit("otra");
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("https://glitter.test/");
  });
});
