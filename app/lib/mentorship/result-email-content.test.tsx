import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import MentorshipResultNotSelectedEmailTemplate from "@/app/emails/mentorship-result-not-selected";
import MentorshipResultSelectedEmailTemplate from "@/app/emails/mentorship-result-selected";
import MentorshipResultWaitlistEmailTemplate from "@/app/emails/mentorship-result-waitlist";
import {
  mentorshipNotSelectedLine,
  mentorshipWaitlistLine,
  mentorshipWaitlistOfferLine,
} from "@/app/lib/mentorship/result-email-content";

/**
 * The text a person reads in the email's body, without markup. The inbox
 * preview line and the title are left out: it repeats a sentence of the body, and would
 * pass for it.
 */
function textOf(element: React.ReactElement) {
  return (
    renderToStaticMarkup(element)
      .replace(/<!--.*?-->/g, "")
      // The head's title is the preview line as well.
      .replace(/<head[\s\S]*?<\/head>/, "")
      .replace(/<div[^>]*data-skip-in-text="true"[^>]*>[\s\S]*?<\/div>/g, "")
      .replace(/<[^>]+>/g, " ")
      .replace(/&#x27;/g, "'")
      .replace(/\s+/g, " ")
  );
}

describe("the result emails' places", () => {
  it("says one place in the singular", () => {
    expect(mentorshipNotSelectedLine(1)).toBe(
      "En esta convocatoria teníamos 1 cupo y tu postulación no fue la seleccionada.",
    );
    expect(mentorshipWaitlistLine(1)).toBe(
      "Tu postulación nos gustó, pero en esta convocatoria teníamos 1 cupo y no fuiste la persona seleccionada.",
    );
    expect(mentorshipWaitlistOfferLine(1)).toContain(
      "Si la persona seleccionada no puede participar",
    );
  });

  it("says several places as the mockups do", () => {
    expect(mentorshipNotSelectedLine(2)).toBe(
      "En esta convocatoria teníamos 2 cupos y tu postulación no quedó entre las seleccionadas.",
    );
    expect(mentorshipWaitlistLine(3)).toBe(
      "Tu postulación nos gustó, pero en esta convocatoria teníamos 3 cupos y no quedaste entre las personas seleccionadas.",
    );
    expect(mentorshipWaitlistOfferLine(2)).toContain(
      "Si una persona seleccionada no puede participar",
    );
  });
});

describe("the result email templates", () => {
  it("asks a selected person to confirm by replying, by the round's deadline", () => {
    const text = textOf(
      MentorshipResultSelectedEmailTemplate({
        firstName: "Camila",
        confirmBy: "15 de enero de 2027",
      }),
    );
    expect(text).toContain("¡Quedaste en el programa!");
    expect(text).toContain("Hola, Camila.");
    expect(text).toContain(
      "confirmá tu participación hasta el 15 de enero de 2027",
    );
    expect(text).toContain("Para confirmar, respondé a este correo.");
    expect(text).toContain("tutor/a");
    // No button and no page: the confirmation flow is a later phase.
    expect(text).not.toContain("Confirmar mi participación");
  });

  it("tells someone not selected, kindly, with the round's places", () => {
    const text = textOf(
      MentorshipResultNotSelectedEmailTemplate({
        firstName: "Camila",
        places: 1,
      }),
    );
    expect(text).toContain("Esta vez no quedaste");
    expect(text).toContain(
      "Hola, Camila. Gracias por postular y por mostrarnos tu trabajo.",
    );
    expect(
      text.match(/Gracias por postular y por mostrarnos tu trabajo\./g),
    ).toHaveLength(1);
    expect(text).toContain("teníamos 1 cupo");
    expect(text).not.toContain("cupos");
    expect(text).toContain(
      "Podés volver a postular en la próxima convocatoria.",
    );
  });

  it("tells someone on the waiting list what happens next", () => {
    const text = textOf(
      MentorshipResultWaitlistEmailTemplate({ firstName: "Camila", places: 2 }),
    );
    expect(text).toContain("Quedaste en la lista de espera");
    expect(text).toContain("teníamos 2 cupos");
    expect(text).toContain(
      "te escribimos a este correo para ofrecerte el cupo",
    );
    expect(text).toContain("Si el cupo no se libera, podés volver a postular");
  });
});
