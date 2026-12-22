import { type NextRequest, NextResponse } from "next/server";

import { surveyDestination } from "@/app/lib/surveys/destinations";

/**
 * `/survey/{slug}`: sends a visitor on to that survey's form
 * (docs/IMPLEMENTATION-comunicados.md §L8). The email's button points here,
 * on Glitter's own domain, instead of at the form. Public by design: the
 * destinations are a fixed list in code, so nothing in the request can
 * choose where it leads. An unknown slug goes home.
 *
 * Temporary and never cached, so a form can be replaced after the email
 * went out.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  const destination = surveyDestination(slug);
  const response = NextResponse.redirect(
    destination ?? new URL("/", request.url),
    302,
  );
  response.headers.set("Cache-Control", "no-store");
  return response;
}
