import { describe, expect, it } from "vitest";

import {
  MENTORSHIP_BASES,
  MENTORSHIP_BASES_SUMMARY,
  MENTORSHIP_BASES_VERSION_LINE,
  MENTORSHIP_TERMS_VERSION,
  mentorshipBasesHeading,
  mentorshipLandingContent,
} from "@/app/lib/mentorship/content";
import {
  MENTORSHIP_COMMITMENTS,
  MENTORSHIP_COPY,
  MENTORSHIP_STEPS,
} from "@/app/lib/mentorship/definitions";

const landing = mentorshipLandingContent({
  period: "entre el 5 y el 20 de diciembre de 2026",
  resultsOn: "8 de enero de 2027",
  places: "2 personas",
  festival: "el primer festival Glitter del 2027",
});

/** Every string of the program's public copy, wherever it sits. */
function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  if (typeof value === "object" && value !== null) {
    return Object.values(value).flatMap(strings);
  }
  return [];
}

const ALL_COPY = strings([
  MENTORSHIP_BASES,
  MENTORSHIP_BASES_SUMMARY,
  landing,
  MENTORSHIP_COPY,
  MENTORSHIP_COMMITMENTS,
  MENTORSHIP_STEPS,
]);

describe("the bases", () => {
  it("has thirteen sections with unique anchors", () => {
    expect(MENTORSHIP_BASES).toHaveLength(13);
    expect(new Set(MENTORSHIP_BASES.map((section) => section.id)).size).toBe(
      13,
    );
  });

  it("numbers each heading by its position", () => {
    expect(mentorshipBasesHeading(0)).toBe("1. Objetivo");
    expect(mentorshipBasesHeading(9)).toBe("10. Baja del programa");
    expect(mentorshipBasesHeading(12)).toBe("13. Cambios y casos no previstos");
  });

  it("states its version", () => {
    expect(MENTORSHIP_BASES_VERSION_LINE).toContain(
      `Versión ${MENTORSHIP_TERMS_VERSION}`,
    );
  });

  it("sums up in five points", () => {
    expect(MENTORSHIP_BASES_SUMMARY.points).toHaveLength(5);
  });
});

describe("the landing copy", () => {
  it("takes the round's dates, places and festival from the round", () => {
    expect(landing.steps.items[0]!.text).toBe(
      "Completás el formulario entre el 5 y el 20 de diciembre de 2026.",
    );
    expect(landing.steps.items[1]!.title).toBe("Elegimos a 2 personas");
    expect(landing.selection.process).toContain("El 8 de enero de 2027");
    expect(landing.hero.lead).toContain("el primer festival Glitter del 2027.");
    expect(
      landing.faq.items.find((item) => item.question.includes("festival"))!
        .answer,
    ).toMatch(/^En el primer festival Glitter del 2027, en Santa Cruz/);
  });
});

describe("the program's copy", () => {
  // The same backstop app/emails/voseo.test.ts keeps for emails: forms that
  // can only be tuteo, and capitalised ones that can only be a command.
  const TUTEO =
    /(?<!\p{L})(tienes|puedes|quieres|debes|necesitas|vives|eres|sabes|postulas|haz|a ti)(?!\p{L})/giu;
  const TUTEO_IMPERATIVE =
    /(?<!\p{L})(Postula|Completa|Revisa|Elige|Ingresa|Escribe|Marca|Pega|Lee|Sigue|Espera|Ten|Vuelve)(?!\p{L})/gu;

  it("is written in voseo", () => {
    for (const text of ALL_COPY) {
      expect(text.match(TUTEO), text).toBeNull();
      expect(text.match(TUTEO_IMPERATIVE), text).toBeNull();
    }
  });

  it("never uses the masculine alone for the people of the program", () => {
    const MASCULINE_ALONE =
      /(?<!\p{L})(tutor|ilustrador|ilustradores|listo|seleccionado|dado|amigo|otro ilustrador)(?![\p{L}/])/giu;
    for (const text of ALL_COPY) {
      // The hero question spells both genders out, on purpose.
      const checked = text.replace("ilustrador o ilustradora", "");
      expect(checked.match(MASCULINE_ALONE), text).toBeNull();
    }
  });
});
