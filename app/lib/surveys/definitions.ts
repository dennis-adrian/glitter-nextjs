import { z } from "zod";

import {
  SURVEY_SLUG_MAX,
  SURVEY_SLUG_PATTERN,
  SURVEY_URL_MAX,
} from "@/app/lib/surveys/destinations";

export const SURVEYS_ADMIN_PATH = "/dashboard/surveys";

/**
 * A survey link as the dashboard lists it. `stored` ones are rows an admin
 * can edit; `builtin` ones come from the code's list (no row, so no id) and
 * are replaced by storing a link with the same slug.
 */
export type SurveyLinkRow = {
  id: number | null;
  slug: string;
  url: string;
  source: "stored" | "builtin";
  /** False when the route refuses the address and sends visitors home. */
  allowed: boolean;
  updatedAt: Date | null;
};

export type SurveyLinkField = "slug" | "url";

export type SurveyLinkActionResult =
  | { success: true; message: string }
  | { success: false; message: string; field?: SurveyLinkField };

export const SURVEY_SLUG_MESSAGE =
  "Usá minúsculas, números y guiones, sin espacios ni tildes. Por ejemplo: calurosa-navidad-2026.";

/** What the dashboard's form submits; the server reads it again. */
export const SurveyLinkFormSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(1, "Escribí un nombre para el enlace.")
    .max(SURVEY_SLUG_MAX, `Como máximo ${SURVEY_SLUG_MAX} caracteres.`)
    .regex(SURVEY_SLUG_PATTERN, SURVEY_SLUG_MESSAGE),
  url: z
    .string()
    .trim()
    .min(1, "Pegá el enlace del formulario.")
    .max(SURVEY_URL_MAX, "El enlace es demasiado largo."),
});

export type SurveyLinkFormValues = z.infer<typeof SurveyLinkFormSchema>;
