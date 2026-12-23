/**
 * Where each `/survey/{slug}` link goes (docs/IMPLEMENTATION-comunicados.md
 * §L8). A survey lives on an outside form; the email links to Glitter's own
 * domain and the site sends the visitor on, so the message carries no
 * outside address and the form can change after it went out.
 *
 * One entry per survey, added in code: `slug` is what the comunicado's
 * button names (`/survey/calurosa-navidad-2026`), `url` the form.
 */
export const SURVEY_DESTINATIONS: Readonly<Record<string, string>> = {
  "calurosa-navidad-2026":
    "https://docs.google.com/forms/d/e/1FAIpQLScIKOK9R1O201h9mZFpWNbboxLuAjvlPZa91Ug-C9dZyGxPyQ/viewform",
};

/** Lowercase words joined by hyphens: nothing to encode, nothing to guess. */
export const SURVEY_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** A destination has to be an https address with a host. */
export function isSurveyDestination(url: string) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname.includes(".");
  } catch {
    return false;
  }
}

/**
 * The form a slug leads to, or null: an unknown slug, or an entry that is
 * not an https address, goes nowhere outside the site.
 */
export function surveyDestination(
  slug: string,
  destinations: Readonly<Record<string, string>> = SURVEY_DESTINATIONS,
): string | null {
  if (!SURVEY_SLUG_PATTERN.test(slug)) return null;
  if (!Object.hasOwn(destinations, slug)) return null;
  const url = destinations[slug]!;
  return isSurveyDestination(url) ? url : null;
}
