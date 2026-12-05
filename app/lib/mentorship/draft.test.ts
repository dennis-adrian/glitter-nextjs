import { describe, expect, it } from "vitest";

import {
  clearMentorshipDraft,
  mentorshipDraftKey,
  readMentorshipDraft,
  writeMentorshipDraft,
} from "@/app/lib/mentorship/draft";

function memoryStorage() {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
}

describe("the application draft", () => {
  it("restores the step and the answers, without the honeypot", () => {
    const storage = memoryStorage();
    writeMentorshipDraft(storage, 7, {
      step: 1,
      values: {
        fullName: "Camila Rojas",
        department: "Tarija",
        weeklyHours: "2_4",
        termsAccepted: true,
        website: "https://spam.example",
      },
    });

    expect(storage.items.get(mentorshipDraftKey(7))).not.toContain("spam");
    expect(readMentorshipDraft(storage, 7)).toEqual({
      step: 1,
      values: {
        fullName: "Camila Rojas",
        department: "Tarija",
        weeklyHours: "2_4",
        termsAccepted: true,
      },
    });
  });

  it("drops an acceptance given for another version of the bases or the data note", () => {
    const storage = memoryStorage();
    const accepted = {
      step: 2,
      values: {
        city: "Sucre",
        termsAccepted: true,
        dataConsent: true,
        imageConsent: true,
      },
    };
    const old = { termsVersion: "v1", privacyNoticeVersion: "p1" };
    writeMentorshipDraft(storage, 7, accepted, old);

    expect(readMentorshipDraft(storage, 7, old)?.values).toEqual(
      accepted.values,
    );
    // New bases: the answers stay, that one acceptance has to be given again.
    expect(
      readMentorshipDraft(storage, 7, { ...old, termsVersion: "v2" })?.values,
    ).toEqual({ city: "Sucre", dataConsent: true, imageConsent: true });
    expect(
      readMentorshipDraft(storage, 7, { ...old, privacyNoticeVersion: "p2" })
        ?.values,
    ).toEqual({ city: "Sucre", termsAccepted: true, imageConsent: true });
  });

  it("keeps each round's draft apart", () => {
    const storage = memoryStorage();
    writeMentorshipDraft(storage, 7, { step: 0, values: { city: "Sucre" } });
    expect(readMentorshipDraft(storage, 8)).toBeNull();
  });

  it("drops what the form can no longer show", () => {
    const storage = memoryStorage();
    storage.setItem(
      mentorshipDraftKey(7),
      JSON.stringify({
        version: 2,
        step: 99,
        values: {
          fullName: 42,
          department: "Atlántida",
          referralSource: "radio",
          merchBudget: "yes",
          dataConsent: "yes",
          motivation: "x".repeat(2001),
          unknown: "field",
        },
      }),
    );

    expect(readMentorshipDraft(storage, 7)).toEqual({
      step: 2,
      values: { merchBudget: "yes" },
    });
  });

  it("keeps the rows of networks still offered, and none from a line of text", () => {
    const storage = memoryStorage();
    writeMentorshipDraft(storage, 7, {
      step: 1,
      values: {
        socialLinks: [
          { platform: "tiktok", profile: "@cami", extra: true },
          { platform: "behance", profile: "cami" },
          { platform: "instagram" },
          "instagram.com/cami",
        ],
      },
    });
    expect(readMentorshipDraft(storage, 7)?.values).toEqual({
      socialLinks: [{ platform: "tiktok", profile: "@cami" }],
    });

    writeMentorshipDraft(storage, 7, {
      step: 1,
      values: { socialLinks: "behance.net/cami" },
    });
    expect(readMentorshipDraft(storage, 7)?.values).toEqual({});
  });

  it("ignores a draft of another version or one that is not JSON", () => {
    const storage = memoryStorage();
    storage.setItem(mentorshipDraftKey(7), JSON.stringify({ version: 0 }));
    expect(readMentorshipDraft(storage, 7)).toBeNull();
    storage.setItem(mentorshipDraftKey(7), "{");
    expect(readMentorshipDraft(storage, 7)).toBeNull();
  });

  it("says whether the draft was saved", () => {
    const values = { fullName: "Camila Rojas" };
    expect(writeMentorshipDraft(memoryStorage(), 7, { step: 0, values })).toBe(
      true,
    );
    expect(writeMentorshipDraft(null, 7, { step: 0, values })).toBe(false);
    const full = {
      ...memoryStorage(),
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    };
    expect(writeMentorshipDraft(full, 7, { step: 0, values })).toBe(false);
  });

  it("survives storage that throws or is missing", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("full");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readMentorshipDraft(broken, 7)).toBeNull();
    expect(() =>
      writeMentorshipDraft(broken, 7, { step: 0, values: {} }),
    ).not.toThrow();
    expect(() => clearMentorshipDraft(broken, 7)).not.toThrow();
    expect(readMentorshipDraft(null, 7)).toBeNull();
  });

  it("clears on success", () => {
    const storage = memoryStorage();
    writeMentorshipDraft(storage, 7, { step: 2, values: { city: "Oruro" } });
    clearMentorshipDraft(storage, 7);
    expect(readMentorshipDraft(storage, 7)).toBeNull();
  });
});
