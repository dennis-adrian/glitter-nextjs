import { describe, expect, it } from "vitest";

import {
  MENTORSHIP_BASES_VERSION_LINE,
  MENTORSHIP_TERMS_VERSION,
  mentorshipBases,
  mentorshipBasesSummary,
  mentorshipLandingContent,
} from "@/app/lib/mentorship/content";
import {
  MENTORSHIP_COMMITMENTS,
  MENTORSHIP_COPY,
  MENTORSHIP_STEPS,
} from "@/app/lib/mentorship/definitions";

const facts = {
  period: "entre el 5 y el 20 de diciembre de 2026",
  range: "del 5 al 20 de diciembre de 2026",
  resultsOn: "8 de enero de 2027",
  places: "2 personas",
  seats: "2 cupos",
  festival: "el primer festival Glitter del 2027",
};
const landing = mentorshipLandingContent(facts);
const bases = mentorshipBases(facts);
const summary = mentorshipBasesSummary(facts);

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
  bases,
  summary,
  landing,
  MENTORSHIP_COPY,
  MENTORSHIP_COMMITMENTS,
  MENTORSHIP_STEPS,
]);

describe("the bases", () => {
  it("has thirteen sections with unique anchors", () => {
    expect(bases).toHaveLength(13);
    expect(new Set(bases.map((section) => section.id)).size).toBe(13);
  });

  it("numbers each heading by its position", () => {
    expect(bases[0]!.heading).toBe("1. Objetivo");
    expect(bases[9]!.heading).toBe("10. Baja del programa");
    expect(bases[12]!.heading).toBe("13. Cambios y casos no previstos");
  });

  it("states its version", () => {
    expect(MENTORSHIP_BASES_VERSION_LINE).toContain(
      `Versión ${MENTORSHIP_TERMS_VERSION}`,
    );
  });

  it("sums up in five points", () => {
    expect(summary).toHaveLength(5);
  });

  it("says in the summary that generative AI has no period to catch up", () => {
    expect(summary[4]!.text).toContain(
      "tenés 7 días para ponerte al día. El uso de inteligencia artificial generativa es motivo de baja directa, sin ese plazo.",
    );
  });

  it("takes the round's dates, places and festival from the round", () => {
    const other = mentorshipBases({
      range: "del 1 al 15 de junio de 2027",
      seats: "3 cupos",
      resultsOn: "30 de junio de 2027",
      festival: "Glitter v13",
    });
    const text = JSON.stringify(other);
    expect(text).toContain(
      "Las postulaciones se reciben del 1 al 15 de junio de 2027. Hay 3 cupos.",
    );
    expect(text).toContain("El 30 de junio de 2027 avisamos el resultado");
    expect(text).toContain("Un espacio en Glitter v13, sin costo.");
    expect(text).not.toMatch(/diciembre de 2026|enero de 2027|del 2027/);
    expect(
      JSON.stringify(mentorshipBasesSummary({ festival: "Glitter v13" })),
    ).toContain("un espacio sin costo en Glitter v13 y rejillas");
  });

  it("reads as approved for the first round", () => {
    const text = JSON.stringify(bases);
    expect(text).toContain(
      "Las postulaciones se reciben del 5 al 20 de diciembre de 2026. Hay 2 cupos.",
    );
    expect(text).toContain(
      "Un espacio en el primer festival Glitter del 2027, sin costo.",
    );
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
