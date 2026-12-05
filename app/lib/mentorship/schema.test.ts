import { describe, expect, it } from "vitest";

import {
  MENTORSHIP_COMMITMENT_NAMES,
  MENTORSHIP_COPY,
} from "@/app/lib/mentorship/definitions";
import {
  buildMentorshipApplicationSchema,
  buildMentorshipSectionSchema,
  isMentorshipAgeEligible,
  MENTORSHIP_DEPARTMENT_VALUES,
  type MentorshipSchemaContext,
  normalizeMentorshipUrl,
} from "@/app/lib/mentorship/schema";

const TODAY = "2026-12-10";

const context: MentorshipSchemaContext = {
  today: TODAY,
  applicationsOpenAt: new Date("2026-12-05T04:00:00.000Z"),
  applicationsCloseAt: new Date("2026-12-21T03:59:59.000Z"),
  now: () => new Date("2026-12-10T15:00:00.000Z"),
};

function application(overrides: Record<string, unknown> = {}) {
  return {
    fullName: "Camila Rojas Vaca",
    artistName: "Cami Dibuja",
    email: "camila@example.test",
    phone: "+59170000000",
    birthdate: "2003-03-14",
    department: "Cochabamba",
    city: "Cochabamba",
    portfolioUrl: "https://instagram.com/camidibuja",
    socialLinks: "",
    artDescription: "Ilustración digital de animales y plantas de Bolivia.",
    productIdeas: "Stickers, prints A5 y llaveros.",
    motivation: "Nunca me animé a feriar porque no sé cuánto producir.",
    salesExperience: "",
    weeklyHours: "4_6",
    merchBudget: "not_yet",
    referralSource: "instagram",
    neverExhibited: true,
    travelCommitment: true,
    authorshipDeclaration: true,
    sessionsCommitment: true,
    imageConsent: true,
    dataConsent: true,
    termsAccepted: true,
    website: "",
    ...overrides,
  };
}

function parse(overrides: Record<string, unknown> = {}, ctx = context) {
  return buildMentorshipApplicationSchema(ctx).safeParse(
    application(overrides),
  );
}

function messagesFor(
  result: ReturnType<typeof parse>,
  field: string,
): string[] {
  if (result.success) return [];
  return result.error.issues
    .filter((issue) => issue.path[0] === field)
    .map((issue) => issue.message);
}

describe("buildMentorshipApplicationSchema", () => {
  it("accepts a complete application and normalizes it", () => {
    const result = parse({
      fullName: "  Camila Rojas Vaca ",
      email: "  Camila.Rojas@Example.TEST ",
      artistName: "   ",
      salesExperience: "",
      portfolioUrl: " instagram.com/camidibuja ",
      socialLinks: "behance.net/cami, https://tiktok.com/@cami",
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data).toMatchObject({
      fullName: "Camila Rojas Vaca",
      email: "camila.rojas@example.test",
      artistName: null,
      salesExperience: null,
      portfolioUrl: "https://instagram.com/camidibuja",
      socialLinks: ["https://behance.net/cami", "https://tiktok.com/@cami"],
    });
  });

  describe("age", () => {
    it("accepts someone who turns 18 on the day they apply", () => {
      expect(parse({ birthdate: "2008-12-10" }).success).toBe(true);
    });

    it("rejects someone who turns 18 the day after", () => {
      const result = parse({ birthdate: "2008-12-11" });
      expect(messagesFor(result, "birthdate")).toEqual([
        MENTORSHIP_COPY.underageTitle,
      ]);
    });

    it("counts the age on the day the context names, not on the clock", () => {
      const result = parse(
        { birthdate: "2008-12-11" },
        { ...context, today: "2026-12-11" },
      );
      expect(result.success).toBe(true);
    });

    it("counts a 29 February birthday from 28 February in a common year", () => {
      expect(isMentorshipAgeEligible("2008-02-29", "2026-02-27")).toBe(false);
      expect(isMentorshipAgeEligible("2008-02-29", "2026-02-28")).toBe(true);
    });

    it.each(["", "14/03/2003", "2003-02-31", "1899-12-31", "2026-12-11"])(
      "rejects the birthdate %j",
      (birthdate) => {
        expect(messagesFor(parse({ birthdate }), "birthdate")).not.toEqual([]);
      },
    );

    it("leaves the age out of the first step, which shows its own screen", () => {
      const step = buildMentorshipSectionSchema(context, "aboutYou");
      const { birthdate, ...rest } = application({ birthdate: "2010-01-01" });
      expect(step.safeParse({ ...rest, birthdate }).success).toBe(true);
    });
  });

  describe("required declarations", () => {
    it.each(MENTORSHIP_COMMITMENT_NAMES)(
      "rejects an unticked %s, on that checkbox",
      (name) => {
        const result = parse({ [name]: false });
        expect(result.success).toBe(false);
        expect(messagesFor(result, name)).toEqual([
          MENTORSHIP_COPY.commitmentRequired,
        ]);
        // No other checkbox is blamed.
        for (const other of MENTORSHIP_COMMITMENT_NAMES) {
          if (other !== name) expect(messagesFor(result, other)).toEqual([]);
        }
      },
    );

    it("rejects a declaration that is missing altogether", () => {
      const result = parse({ termsAccepted: undefined });
      expect(messagesFor(result, "termsAccepted")).toEqual([
        MENTORSHIP_COPY.commitmentRequired,
      ]);
    });

    it("reports every unticked checkbox of the last step at once", () => {
      const step = buildMentorshipSectionSchema(context, "commitments");
      const result = step.safeParse({
        neverExhibited: true,
        travelCommitment: false,
        authorshipDeclaration: false,
        sessionsCommitment: true,
        imageConsent: false,
        dataConsent: true,
        termsAccepted: true,
      });
      expect(result.success).toBe(false);
      if (result.success) return;
      expect(result.error.issues.map((issue) => issue.path[0])).toEqual([
        "travelCommitment",
        "authorshipDeclaration",
        "imageConsent",
      ]);
    });
  });

  describe("field lengths", () => {
    it.each([
      ["artDescription", 500],
      ["productIdeas", 500],
      ["motivation", 1000],
      ["salesExperience", 300],
    ])("accepts %s at %d characters and rejects one more", (field, max) => {
      expect(parse({ [field]: "a".repeat(max) }).success).toBe(true);
      expect(
        messagesFor(parse({ [field]: "a".repeat(max + 1) }), field),
      ).toEqual([MENTORSHIP_COPY.tooLong]);
    });

    it.each(["artDescription", "productIdeas", "motivation"])(
      "requires %s",
      (field) => {
        expect(messagesFor(parse({ [field]: "   " }), field)).toEqual([
          MENTORSHIP_COPY.answerRequired,
        ]);
      },
    );

    it("counts an emoji as one character, as the database does", () => {
      expect(parse({ salesExperience: "🎨".repeat(300) }).success).toBe(true);
      expect(
        messagesFor(
          parse({ salesExperience: "🎨".repeat(301) }),
          "salesExperience",
        ),
      ).toEqual([MENTORSHIP_COPY.tooLong]);
    });

    it.each(["fullName", "city", "motivation", "salesExperience"])(
      "rejects a NUL character in %s, which the database cannot store",
      (field) => {
        expect(
          messagesFor(parse({ [field]: "Cami\u0000la Rojas" }), field),
        ).toEqual([MENTORSHIP_COPY.textInvalid]);
      },
    );

    it("does not count the spaces around an answer", () => {
      expect(parse({ motivation: ` ${"a".repeat(1000)} ` }).success).toBe(true);
    });
  });

  describe("department", () => {
    it.each(MENTORSHIP_DEPARTMENT_VALUES)("accepts %s", (department) => {
      expect(parse({ department }).success).toBe(true);
    });

    it("covers the nine departments of Bolivia", () => {
      expect(MENTORSHIP_DEPARTMENT_VALUES).toHaveLength(9);
    });

    it.each(["", "Buenos Aires", "santa cruz"])("rejects %j", (department) => {
      expect(messagesFor(parse({ department }), "department")).toEqual([
        MENTORSHIP_COPY.departmentRequired,
      ]);
    });
  });

  describe("links", () => {
    it.each(["", "   "])("requires the portfolio (%j)", (portfolioUrl) => {
      expect(messagesFor(parse({ portfolioUrl }), "portfolioUrl")).toEqual([
        MENTORSHIP_COPY.portfolioRequired,
      ]);
    });

    it.each([
      "@camidibuja",
      "@cami.dibuja",
      "https://@cami.dibuja",
      "mi portafolio",
      "camidibuja",
    ])("rejects %j as a portfolio link", (portfolioUrl) => {
      expect(messagesFor(parse({ portfolioUrl }), "portfolioUrl")).toEqual([
        MENTORSHIP_COPY.linkInvalid,
      ]);
    });

    it.each([
      "mailto:cami@example.com",
      "cami:secreto@behance.net/cami",
      "https://cami@behance.net",
      "ftp://behance.net/cami",
      "javascript:alert(1)",
    ])("rejects %j: not a plain web link", (portfolioUrl) => {
      expect(messagesFor(parse({ portfolioUrl }), "portfolioUrl")).toEqual([
        MENTORSHIP_COPY.linkInvalid,
      ]);
      expect(
        messagesFor(parse({ socialLinks: portfolioUrl }), "socialLinks"),
      ).toEqual([MENTORSHIP_COPY.linkInvalid]);
    });

    it("completes a link pasted without its scheme", () => {
      expect(normalizeMentorshipUrl(" behance.net/cami ")).toBe(
        "https://behance.net/cami",
      );
      expect(normalizeMentorshipUrl("http://cami.art")).toBe("http://cami.art");
    });

    it("tells other networks apart by spaces, keeping a URL's own commas", () => {
      const result = parse({
        socialLinks:
          "behance.net/cami;  example.com/a,b;c?x=1,2\ntiktok.com/@cami,",
      });
      expect(result.success).toBe(true);
      if (!result.success) return;
      expect(result.data.socialLinks).toEqual([
        "https://behance.net/cami",
        "https://example.com/a,b;c?x=1,2",
        "https://tiktok.com/@cami",
      ]);
    });

    it("reports a bad link on the field itself, where the form shows it", () => {
      const result = parse({ socialLinks: "behance.net/cami @cami" });
      expect(result.success).toBe(false);
      if (result.success) return;
      expect(
        result.error.issues
          .filter((issue) => issue.path[0] === "socialLinks")
          .map((issue) => issue.path),
      ).toEqual([["socialLinks"]]);
    });

    it("rejects other networks that are not links, and more than five", () => {
      for (const socialLinks of ["@cami", "behance.net/cami @cami.dibuja"]) {
        expect(messagesFor(parse({ socialLinks }), "socialLinks")).toEqual([
          MENTORSHIP_COPY.linkInvalid,
        ]);
      }
      const six = Array.from({ length: 6 }, (_, i) => `a${i}.example.com`);
      expect(
        messagesFor(parse({ socialLinks: six.join(" ") }), "socialLinks"),
      ).toEqual([MENTORSHIP_COPY.tooManyLinks]);
    });
  });

  it.each(["weeklyHours", "merchBudget", "referralSource"])(
    "requires an offered option for %s",
    (field) => {
      expect(messagesFor(parse({ [field]: "" }), field)).toEqual([
        MENTORSHIP_COPY.optionRequired,
      ]);
      expect(messagesFor(parse({ [field]: "nope" }), field)).toEqual([
        MENTORSHIP_COPY.optionRequired,
      ]);
    },
  );

  it.each(["", "camila", "camila@", "@example.test"])(
    "rejects the email %j",
    (email) => {
      expect(messagesFor(parse({ email }), "email")).toEqual([
        MENTORSHIP_COPY.emailInvalid,
      ]);
    },
  );

  it("rejects a phone that is only the +591 the field starts with", () => {
    expect(messagesFor(parse({ phone: "+591" }), "phone")).toEqual([
      MENTORSHIP_COPY.phoneInvalid,
    ]);
  });

  describe("the round's dates", () => {
    it("rejects an application before the round opens", () => {
      const result = parse(
        {},
        { ...context, now: () => new Date("2026-12-05T03:59:59.000Z") },
      );
      expect(messagesFor(result, "root")).toEqual([MENTORSHIP_COPY.notOpen]);
    });

    it("accepts one at the closing instant and rejects it a second later", () => {
      expect(
        parse(
          {},
          { ...context, now: () => new Date("2026-12-21T03:59:59.000Z") },
        ).success,
      ).toBe(true);
      expect(
        parse(
          {},
          { ...context, now: () => new Date("2026-12-21T04:00:00.000Z") },
        ).success,
      ).toBe(false);
    });
  });
});
