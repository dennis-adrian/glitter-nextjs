import { readFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * The app's two typefaces for generated share images. The site loads them
 * through next/font, which a generated image cannot use, so the files live in
 * assets/fonts (Latin subset, one weight each).
 */
export const OG_DISPLAY_FONT = "Gabarito";
export const OG_BODY_FONT = "Figtree";

const font = (file: string) =>
  readFile(join(process.cwd(), "assets/fonts", file));

export async function loadOgFonts() {
  const [display, body] = await Promise.all([
    font("gabarito-latin-800-normal.woff"),
    font("figtree-latin-500-normal.woff"),
  ]);
  return [
    {
      name: OG_DISPLAY_FONT,
      data: display,
      weight: 800 as const,
      style: "normal" as const,
    },
    {
      name: OG_BODY_FONT,
      data: body,
      weight: 500 as const,
      style: "normal" as const,
    },
  ];
}
