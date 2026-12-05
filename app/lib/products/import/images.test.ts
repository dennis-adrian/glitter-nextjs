import { describe, expect, it } from "vitest";

import { matchImageFiles } from "./images";

const slugs = ["totebag-negra", "pin-gato", "totebag-2"];

describe("matchImageFiles", () => {
  it("matches a file to the slug it is named after", () => {
    expect(matchImageFiles(["totebag-negra.jpg"], slugs).matched).toEqual([
      { fileName: "totebag-negra.jpg", slug: "totebag-negra", position: 1 },
    ]);
  });

  it("reads a numbered file as a further image, main first", () => {
    const { matched } = matchImageFiles(
      ["totebag-negra-3.png", "totebag-negra-2.jpg", "totebag-negra.jpg"],
      slugs,
    );
    expect(matched.map((match) => [match.fileName, match.position])).toEqual([
      ["totebag-negra.jpg", 1],
      ["totebag-negra-2.jpg", 2],
      ["totebag-negra-3.png", 3],
    ]);
  });

  it("reads names the way slugs are made", () => {
    const { matched, unmatched } = matchImageFiles(
      ["Totebag Negra.JPG", "PIN_GATO 2.webp"],
      slugs,
    );
    expect(unmatched).toEqual([]);
    expect(matched).toEqual([
      { fileName: "PIN_GATO 2.webp", slug: "pin-gato", position: 2 },
      { fileName: "Totebag Negra.JPG", slug: "totebag-negra", position: 1 },
    ]);
  });

  it("prefers an exact slug over the numbered reading", () => {
    expect(matchImageFiles(["totebag-2.jpg"], slugs).matched).toEqual([
      { fileName: "totebag-2.jpg", slug: "totebag-2", position: 1 },
    ]);
  });

  it("lists the files no row asks for", () => {
    const { matched, unmatched } = matchImageFiles(
      ["otra-cosa.jpg", "totebag-negra-b.jpg", ".jpg", "pin-gato.jpg"],
      slugs,
    );
    expect(matched).toHaveLength(1);
    expect(unmatched).toEqual(["otra-cosa.jpg", "totebag-negra-b.jpg", ".jpg"]);
  });

  it("only cuts the last extension", () => {
    expect(matchImageFiles(["pin-gato.final.jpg"], slugs).unmatched).toEqual([
      "pin-gato.final.jpg",
    ]);
  });
});
