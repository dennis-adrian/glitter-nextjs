import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const resolveSurveyDestination = vi.hoisted(() => vi.fn());

vi.mock("@/app/lib/surveys/queries", () => ({ resolveSurveyDestination }));

import { GET } from "@/app/(site)/(routes)/survey/[slug]/route";

const FORM = "https://docs.google.com/forms/d/e/abc/viewform";

function visit(slug: string, query = "") {
  return GET(new NextRequest(`https://glitter.test/survey/${slug}${query}`), {
    params: Promise.resolve({ slug }),
  });
}

describe("GET /survey/[slug]", () => {
  beforeEach(() => {
    resolveSurveyDestination.mockReset();
  });

  it("sends a known slug on to its form, uncached", async () => {
    resolveSurveyDestination.mockResolvedValue(FORM);
    const response = await visit("calurosa-navidad");
    expect(resolveSurveyDestination).toHaveBeenCalledWith("calurosa-navidad");
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(FORM);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("sends an unknown slug home, never where the request says", async () => {
    resolveSurveyDestination.mockResolvedValue(null);
    const response = await visit("otra", "?url=https://evil.example");
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("https://glitter.test/");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
