import { isFeatureEnabled } from "@/app/lib/feature_flags/helpers";
import {
  buildMentorshipBasesPdf,
  MENTORSHIP_BASES_PDF_FILENAME,
} from "@/app/lib/mentorship/bases-pdf";

/**
 * "Descargar bases (PDF)": built on request from the same sections the bases
 * page renders. Behind the program's flag, like the page.
 */
export async function GET() {
  if (!(await isFeatureEnabled("mentorship_program"))) {
    return new Response(null, { status: 404 });
  }

  const pdf = await buildMentorshipBasesPdf();
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${MENTORSHIP_BASES_PDF_FILENAME}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
