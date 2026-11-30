import { slugifyName } from "@/app/lib/products/slug";

import type { ImageFileMatch, ImageMatchResult } from "./definitions";

/**
 * Pairs image files with products by file name: `totebag-negra.jpg` goes
 * with the slug `totebag-negra`, and `totebag-negra-2.jpg` is a further image
 * of the same product. A name is read the way a slug is made, so
 * `Totebag Negra.JPG` matches too.
 *
 * An exact slug wins over the numbered reading: with a product whose slug is
 * `totebag-2`, the file `totebag-2.jpg` is its main image, not the second
 * image of `totebag`.
 */
export function matchImageFiles(
  fileNames: readonly string[],
  slugs: Iterable<string>,
): ImageMatchResult {
  const known = new Set(slugs);
  const matched: ImageFileMatch[] = [];
  const unmatched: string[] = [];

  for (const fileName of fileNames) {
    const match = matchOne(fileName, known);
    if (match) matched.push(match);
    else unmatched.push(fileName);
  }

  matched.sort(
    (a, b) =>
      a.slug.localeCompare(b.slug) ||
      a.position - b.position ||
      a.fileName.localeCompare(b.fileName),
  );
  return { matched, unmatched };
}

function matchOne(fileName: string, known: Set<string>): ImageFileMatch | null {
  const key = slugifyName(fileName.replace(/\.[^./\\]+$/, ""));
  if (!key) return null;
  if (known.has(key)) return { fileName, slug: key, position: 1 };

  const numbered = /^(.+)-(\d{1,3})$/.exec(key);
  if (!numbered) return null;
  const position = Number(numbered[2]);
  if (position < 1 || !known.has(numbered[1])) return null;
  return { fileName, slug: numbered[1], position };
}
