import { formatMentorshipSeats as seats } from "@/app/lib/mentorship/format";
import type { MentorshipResultEmailKind } from "@/app/lib/mentorship/review";

/**
 * The words of the three result emails that depend on the round: how many
 * places it had, in the singular or the plural. Pure, so the templates, the
 * tests and the admin's preview say the same thing. Voseo, kind, and never
 * the masculine alone (docs/PRD-mentorship-program.md §8).
 */

export const MENTORSHIP_RESULT_SUBJECTS: Record<
  MentorshipResultEmailKind,
  string
> = {
  accepted: "¡Quedaste en el Programa de Apadrinamiento!",
  waitlist: "Quedaste en la lista de espera del Programa de Apadrinamiento",
  rejected: "Resultado de tu postulación al Programa de Apadrinamiento",
};

/** The not-selected email's second paragraph. */
export function mentorshipNotSelectedLine(places: number): string {
  return places === 1
    ? "En esta convocatoria teníamos 1 cupo y tu postulación no fue la seleccionada."
    : `En esta convocatoria teníamos ${seats(places)} y tu postulación no quedó entre las seleccionadas.`;
}

/** The waiting-list email's opening, after the greeting. */
export function mentorshipWaitlistLine(places: number): string {
  return places === 1
    ? "Tu postulación nos gustó, pero en esta convocatoria teníamos 1 cupo y no fuiste la persona seleccionada."
    : `Tu postulación nos gustó, pero en esta convocatoria teníamos ${seats(places)} y no quedaste entre las personas seleccionadas.`;
}

/** The waiting-list email's promise. */
export function mentorshipWaitlistOfferLine(places: number): string {
  return places === 1
    ? "Estás en la lista de espera. Si la persona seleccionada no puede participar, te escribimos a este correo para ofrecerte el cupo."
    : "Estás en la lista de espera. Si una persona seleccionada no puede participar, te escribimos a este correo para ofrecerte el cupo.";
}
