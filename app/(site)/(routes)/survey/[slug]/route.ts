import { type NextRequest, NextResponse } from "next/server";

import { resolveSurveyDestination } from "@/app/lib/surveys/queries";

/**
 * `/survey/{slug}`: sends a visitor on to that survey's form
 * (docs/IMPLEMENTATION-comunicados.md §L8). The email's button points here,
 * on Glitter's own domain, instead of at the form. Public by design:
 * nothing in the request chooses where it leads. An admin registers each
 * destination, and only on the hosts the code allows (`SURVEY_HOSTS`), so
 * this is not an open redirect. An unknown slug goes home.
 *
 * Temporary and never cached, so a form can be replaced after the email
 * went out.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  const destination = await resolveSurveyDestination(slug);
  const response = NextResponse.redirect(
    destination ?? new URL("/", request.url),
    302,
  );
  response.headers.set("Cache-Control", "no-store");
  return response;
}
