import {
  PDFDocument,
  type PDFFont,
  type PDFPage,
  StandardFonts,
  rgb,
} from "pdf-lib";

import {
  MENTORSHIP_BASES_TITLE,
  MENTORSHIP_BASES_VERSION_LINE,
  MENTORSHIP_PROGRAM_NAME,
  MENTORSHIP_TERMS_VERSION,
  type MentorshipBasesFacts,
  mentorshipBases,
} from "@/app/lib/mentorship/content";

/**
 * The downloadable copy of the bases, laid out from the same sections the
 * bases page renders, so the page and the file cannot disagree.
 *
 * The standard PDF fonts cover Spanish (WinAnsi), so nothing is embedded and
 * the file stays a few kilobytes.
 */

export const MENTORSHIP_BASES_PDF_FILENAME = `bases-programa-de-apadrinamiento-glitter-${MENTORSHIP_TERMS_VERSION}.pdf`;

// A4, in points.
const PAGE = { width: 595.28, height: 841.89 };
const MARGIN = { x: 64, top: 72, bottom: 64 };
const CONTENT_WIDTH = PAGE.width - MARGIN.x * 2;

const INK = rgb(0.16, 0, 0.36);
const BODY = rgb(0.05, 0.09, 0.14);
const MUTED = rgb(0.41, 0.45, 0.51);

const STYLE = {
  title: { size: 24, lineHeight: 30 },
  meta: { size: 9.5, lineHeight: 14 },
  heading: { size: 14, lineHeight: 20 },
  body: { size: 10.5, lineHeight: 16 },
} as const;

/** Breaks `text` into lines no wider than `maxWidth`. */
export function wrapPdfText(
  text: string,
  measure: (candidate: string) => number,
  maxWidth: number,
): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && measure(candidate) > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export async function buildMentorshipBasesPdf(
  facts: MentorshipBasesFacts,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${MENTORSHIP_BASES_TITLE} · ${MENTORSHIP_PROGRAM_NAME}`);
  pdf.setAuthor("Productora Glitter");
  pdf.setSubject(MENTORSHIP_BASES_VERSION_LINE);
  pdf.setLanguage("es");

  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  let page: PDFPage = pdf.addPage([PAGE.width, PAGE.height]);
  let y = PAGE.height - MARGIN.top;

  /** Moves to a new page when `height` no longer fits on this one. */
  const need = (height: number) => {
    if (y - height >= MARGIN.bottom) return;
    page = pdf.addPage([PAGE.width, PAGE.height]);
    y = PAGE.height - MARGIN.top;
  };

  const write = (
    text: string,
    options: {
      font: PDFFont;
      style: { size: number; lineHeight: number };
      color?: ReturnType<typeof rgb>;
      indent?: number;
      bullet?: boolean;
    },
  ) => {
    const { font, style, color = BODY, indent = 0, bullet = false } = options;
    const lines = wrapPdfText(
      text,
      (candidate) => font.widthOfTextAtSize(candidate, style.size),
      CONTENT_WIDTH - indent,
    );
    lines.forEach((line, index) => {
      need(style.lineHeight);
      y -= style.lineHeight;
      if (bullet && index === 0) {
        page.drawText("•", {
          x: MARGIN.x + indent - 12,
          y,
          size: style.size,
          font,
          color,
        });
      }
      page.drawText(line, {
        x: MARGIN.x + indent,
        y,
        size: style.size,
        font,
        color,
      });
    });
  };

  write(MENTORSHIP_BASES_TITLE, { font: bold, style: STYLE.title, color: INK });
  y -= 6;
  write(MENTORSHIP_BASES_VERSION_LINE, {
    font: regular,
    style: STYLE.meta,
    color: MUTED,
  });
  y -= 10;

  mentorshipBases(facts).forEach((section) => {
    y -= 14;
    // A heading never sits alone at the foot of a page.
    need(STYLE.heading.lineHeight + STYLE.body.lineHeight * 2);
    write(section.heading, {
      font: bold,
      style: STYLE.heading,
      color: INK,
    });
    for (const block of section.blocks) {
      y -= 6;
      if (block.type === "paragraph") {
        write(block.text, { font: regular, style: STYLE.body });
      } else {
        block.items.forEach((item, itemIndex) => {
          if (itemIndex > 0) y -= 3;
          write(item, {
            font: regular,
            style: STYLE.body,
            indent: 16,
            bullet: true,
          });
        });
      }
    }
  });

  const pages = pdf.getPages();
  pages.forEach((current, index) => {
    current.drawText(
      `${MENTORSHIP_PROGRAM_NAME} · Versión ${MENTORSHIP_TERMS_VERSION} · Página ${index + 1} de ${pages.length}`,
      { x: MARGIN.x, y: 36, size: 8.5, font: regular, color: MUTED },
    );
  });

  return pdf.save();
}
