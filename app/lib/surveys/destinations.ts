/**
 * Where each `/survey/{slug}` link goes (docs/IMPLEMENTATION-comunicados.md
 * §L8). A survey lives on an outside form; the email links to Glitter's own
 * domain and the site sends the visitor on, so the message carries no
 * outside address and the form can change after it went out.
 *
 * An admin registers them at `/dashboard/surveys` (`survey_links`). The
 * entries here are the ones that shipped in code before that screen existed:
 * they keep working, and a stored link of the same slug wins over them.
 */
export const SURVEY_DESTINATIONS: Readonly<Record<string, string>> = {
  "calurosa-navidad-2026":
    "https://docs.google.com/forms/d/e/1FAIpQLScIKOK9R1O201h9mZFpWNbboxLuAjvlPZa91Ug-C9dZyGxPyQ/viewform",
};

/** Lowercase words joined by hyphens: nothing to encode, nothing to guess. */
export const SURVEY_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const SURVEY_SLUG_MAX = 80;
export const SURVEY_URL_MAX = 2000;

/**
 * The only hosts `/survey/{slug}` sends anyone to. An admin picks the
 * address, so without this list the route would forward a visitor who
 * trusts a Glitter link to any site at all. Adding a form service is a
 * change here, reviewed like any other.
 */
export const SURVEY_HOSTS = ["docs.google.com", "forms.gle"] as const;

/** The address of a survey on this site, as a comunicado's button takes it. */
export function surveyPath(slug: string) {
  return `/survey/${slug}`;
}

export function isSurveySlug(slug: string) {
  return slug.length <= SURVEY_SLUG_MAX && SURVEY_SLUG_PATTERN.test(slug);
}

export type SurveyUrlProblem =
  | "unreadable"
  | "too_long"
  | "not_https"
  | "host"
  | "not_a_form"
  | "editor";

export const SURVEY_URL_MESSAGES: Record<SurveyUrlProblem, string> = {
  unreadable: "Pegá el enlace completo del formulario, con https://.",
  too_long: "El enlace es demasiado largo.",
  not_https: "El enlace tiene que empezar con https://.",
  host: "Por ahora solo aceptamos formularios de Google (docs.google.com o forms.gle).",
  not_a_form:
    "Ese enlace de Google no es de un formulario. Copialo desde «Enviar» en Google Forms.",
  editor:
    "Ese es el enlace para editar el formulario, y quien lo abra no va a poder responder. Copiá el de «Enviar» en Google Forms.",
};

/**
 * The form's address as stored, or why it is refused: https, no user or
 * port, on one of `SURVEY_HOSTS`, on Google Docs only its forms, and never a
 * form's editor.
 */
export function parseSurveyUrl(
  input: string,
): { ok: true; url: string } | { ok: false; problem: SurveyUrlProblem } {
  const value = input.trim();
  if (value.length > SURVEY_URL_MAX) return { ok: false, problem: "too_long" };
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return { ok: false, problem: "unreadable" };
  }
  if (parsed.protocol !== "https:") return { ok: false, problem: "not_https" };
  if (
    parsed.username ||
    parsed.password ||
    parsed.port ||
    !(SURVEY_HOSTS as readonly string[]).includes(parsed.hostname)
  ) {
    return { ok: false, problem: "host" };
  }
  if (
    parsed.hostname === "docs.google.com" &&
    !parsed.pathname.startsWith("/forms/")
  ) {
    return { ok: false, problem: "not_a_form" };
  }
  if (parsed.pathname === "/" || parsed.pathname === "/forms/") {
    return { ok: false, problem: "not_a_form" };
  }
  // The address bar's link while building the form: it asks to sign in.
  if (
    parsed.hostname === "docs.google.com" &&
    /\/edit\/?$/.test(parsed.pathname)
  ) {
    return { ok: false, problem: "editor" };
  }
  // What is stored is the normalized address, which encoding can lengthen.
  if (parsed.href.length > SURVEY_URL_MAX) {
    return { ok: false, problem: "too_long" };
  }
  return { ok: true, url: parsed.href };
}

/** Whether the route may send a visitor to `url`. */
export function isSurveyDestination(url: string) {
  return parseSurveyUrl(url).ok;
}

/**
 * The form a slug leads to in the code's own list, or null: an unknown
 * slug, or an entry the route may not send anyone to, goes nowhere outside
 * the site.
 */
export function surveyDestination(
  slug: string,
  destinations: Readonly<Record<string, string>> = SURVEY_DESTINATIONS,
): string | null {
  if (!isSurveySlug(slug)) return null;
  if (!Object.hasOwn(destinations, slug)) return null;
  const url = destinations[slug]!;
  return isSurveyDestination(url) ? url : null;
}
