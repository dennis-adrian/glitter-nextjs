// @vitest-environment node
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";

import {
  buildMentorshipBasesPdf,
  MENTORSHIP_BASES_PDF_FILENAME,
  wrapPdfText,
} from "@/app/lib/mentorship/bases-pdf";
import { MENTORSHIP_TERMS_VERSION } from "@/app/lib/mentorship/content";

describe("buildMentorshipBasesPdf", () => {
  it("builds a PDF of the bases that names its version", async () => {
    const bytes = await buildMentorshipBasesPdf({
      range: "del 5 al 20 de diciembre de 2026",
      seats: "2 cupos",
      resultsOn: "8 de enero de 2027",
      festival: "el primer festival Glitter del 2027",
    });

    expect(Buffer.from(bytes.slice(0, 5)).toString("latin1")).toBe("%PDF-");
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(2);
    expect(pdf.getTitle()).toContain("Bases de la convocatoria");
    expect(pdf.getSubject()).toContain(MENTORSHIP_TERMS_VERSION);
    expect(MENTORSHIP_BASES_PDF_FILENAME).toBe(
      `bases-programa-de-apadrinamiento-glitter-${MENTORSHIP_TERMS_VERSION}.pdf`,
    );
  });
});

describe("wrapPdfText", () => {
  const measure = (text: string) => text.length;

  it("breaks between words, never past the width", () => {
    expect(wrapPdfText("uno dos tres cuatro", measure, 8)).toEqual([
      "uno dos",
      "tres",
      "cuatro",
    ]);
  });

  it("keeps a word longer than the line on a line of its own", () => {
    expect(wrapPdfText("a larguísima b", measure, 5)).toEqual([
      "a",
      "larguísima",
      "b",
    ]);
  });
});
