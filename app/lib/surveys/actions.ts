"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { loggableError } from "@/app/lib/errors/loggable-error";
import { isUniqueViolationOn } from "@/app/lib/errors/postgres";
import {
  SURVEYS_ADMIN_PATH,
  SurveyLinkFormSchema,
  type SurveyLinkActionResult,
  type SurveyLinkRow,
} from "@/app/lib/surveys/definitions";
import {
  parseSurveyUrl,
  SURVEY_URL_MESSAGES,
} from "@/app/lib/surveys/destinations";
import { fetchSurveyLinks } from "@/app/lib/surveys/queries";
import { getCurrentUserProfile, requireAdmin } from "@/app/lib/users/helpers";
import { db } from "@/db";
import { surveyLinks } from "@/db/schema";

/**
 * What an admin can change at `/dashboard/surveys`. Admins only: a link here
 * decides where a Glitter address sends visitors.
 */

const UNAUTHORIZED: SurveyLinkActionResult = {
  success: false,
  message: "No autorizado",
};
const INVALID: SurveyLinkActionResult = {
  success: false,
  message: "Datos inválidos",
};
const FAILED: SurveyLinkActionResult = {
  success: false,
  message: "No pudimos guardar el cambio. Probá de nuevo.",
};
const GONE: SurveyLinkActionResult = {
  success: false,
  message: "Ese enlace ya no existe. Recargá la página.",
};

const IdSchema = z.object({ id: z.number().int().positive() });

/** The page's list. Turns away anyone who is not an admin. */
export async function listSurveyLinksForAdmin(): Promise<SurveyLinkRow[]> {
  const profile = await getCurrentUserProfile();
  if (!profile) redirect("/sign_in");
  if (profile.role !== "admin") redirect("/dashboard");
  return fetchSurveyLinks();
}

function refusedUrl(input: string): SurveyLinkActionResult | { url: string } {
  const parsed = parseSurveyUrl(input);
  if (parsed.ok) return { url: parsed.url };
  return {
    success: false,
    field: "url",
    message: SURVEY_URL_MESSAGES[parsed.problem],
  };
}

export async function createSurveyLink(
  input: unknown,
): Promise<SurveyLinkActionResult> {
  if (!(await requireAdmin())) return UNAUTHORIZED;
  const parsed = SurveyLinkFormSchema.safeParse(input);
  if (!parsed.success) return INVALID;
  const checked = refusedUrl(parsed.data.url);
  if (!("url" in checked)) return checked;

  try {
    await db
      .insert(surveyLinks)
      .values({ slug: parsed.data.slug, url: checked.url });
  } catch (error) {
    if (
      isUniqueViolationOn(error, (name) => name === "survey_links_slug_unique")
    ) {
      return {
        success: false,
        field: "slug",
        message:
          "Ya hay un enlace con ese nombre. Editalo o elegí otro nombre.",
      };
    }
    console.error("survey link: create failed", loggableError(error));
    return FAILED;
  }
  revalidatePath(SURVEYS_ADMIN_PATH);
  return { success: true, message: "Enlace creado." };
}

/** Points a link at another form. Its slug stays: sent emails carry it. */
export async function updateSurveyLinkUrl(
  input: unknown,
): Promise<SurveyLinkActionResult> {
  if (!(await requireAdmin())) return UNAUTHORIZED;
  const parsed = IdSchema.extend({
    url: SurveyLinkFormSchema.shape.url,
  }).safeParse(input);
  if (!parsed.success) return INVALID;
  const checked = refusedUrl(parsed.data.url);
  if (!("url" in checked)) return checked;

  try {
    const updated = await db
      .update(surveyLinks)
      .set({ url: checked.url, updatedAt: new Date() })
      .where(eq(surveyLinks.id, parsed.data.id))
      .returning({ id: surveyLinks.id });
    if (updated.length === 0) return GONE;
  } catch (error) {
    console.error("survey link: update failed", loggableError(error));
    return FAILED;
  }
  revalidatePath(SURVEYS_ADMIN_PATH);
  return { success: true, message: "Enlace actualizado." };
}

export async function deleteSurveyLink(
  input: unknown,
): Promise<SurveyLinkActionResult> {
  if (!(await requireAdmin())) return UNAUTHORIZED;
  const parsed = IdSchema.safeParse(input);
  if (!parsed.success) return INVALID;

  try {
    const deleted = await db
      .delete(surveyLinks)
      .where(eq(surveyLinks.id, parsed.data.id))
      .returning({ id: surveyLinks.id });
    if (deleted.length === 0) return GONE;
  } catch (error) {
    console.error("survey link: delete failed", loggableError(error));
    return FAILED;
  }
  revalidatePath(SURVEYS_ADMIN_PATH);
  return { success: true, message: "Enlace eliminado." };
}
