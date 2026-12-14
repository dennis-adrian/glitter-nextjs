import { describe, expect, it } from "vitest";

import {
  descriptionBlocksToPlainText,
  normalizeDescriptionBlocks,
  plainTextToDescriptionBlocks,
} from "@/app/lib/products/description";

describe("plainTextToDescriptionBlocks", () => {
  it("turns bullet lines from the old textarea into list items", () => {
    const blocks = plainTextToDescriptionBlocks(
      "Incluye:\n• Portada + 12 meses ilustrados\n\n- Tamaño carta\nPre-venta",
    );

    expect(blocks.map((block) => [block.type, block.content[0].text])).toEqual([
      ["paragraph", "Incluye:"],
      ["bulletListItem", "Portada + 12 meses ilustrados"],
      ["bulletListItem", "Tamaño carta"],
      ["paragraph", "Pre-venta"],
    ]);
  });

  it("returns no blocks for an empty description", () => {
    expect(plainTextToDescriptionBlocks(null)).toEqual([]);
    expect(plainTextToDescriptionBlocks("  \n ")).toEqual([]);
  });
});

describe("descriptionBlocksToPlainText", () => {
  it("round-trips a description typed as plain text", () => {
    const text = "Incluye:\n• Portada\n• Tamaño carta";
    expect(
      descriptionBlocksToPlainText(plainTextToDescriptionBlocks(text)),
    ).toBe(text);
  });

  it("reads styled text, links, numbered lists and nested blocks", () => {
    expect(
      descriptionBlocksToPlainText([
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Hecho por ", styles: {} },
            {
              type: "link",
              href: "https://example.com",
              content: [{ type: "text", text: "Glitter", styles: {} }],
            },
          ],
          children: [],
        },
        { type: "paragraph", content: [], children: [] },
        {
          type: "numberedListItem",
          content: [{ type: "text", text: "Uno", styles: { bold: true } }],
          children: [
            {
              type: "bulletListItem",
              content: [{ type: "text", text: "Detalle", styles: {} }],
            },
          ],
        },
        {
          type: "numberedListItem",
          content: [{ type: "text", text: "Dos", styles: {} }],
        },
      ]),
    ).toBe("Hecho por Glitter\n1. Uno\n  • Detalle\n2. Dos");
  });

  it("returns an empty string for anything that is not a document", () => {
    expect(descriptionBlocksToPlainText(null)).toBe("");
    expect(descriptionBlocksToPlainText("texto")).toBe("");
  });
});

describe("normalizeDescriptionBlocks", () => {
  it("keeps bold and italic and drops what the store does not render", () => {
    expect(
      normalizeDescriptionBlocks([
        {
          type: "heading",
          props: { level: 2, textColor: "red", isToggleable: true },
          content: [
            {
              type: "text",
              text: "Hola",
              styles: { bold: true, underline: true, textColor: "blue" },
            },
            {
              type: "link",
              href: "https://example.com",
              content: [
                { type: "text", text: "sitio", styles: { strike: true } },
              ],
            },
          ],
          children: [
            {
              type: "paragraph",
              props: { textAlignment: "center" },
              content: [
                { type: "text", text: "hijo", styles: { italic: true } },
              ],
            },
          ],
        },
      ]),
    ).toEqual([
      {
        type: "heading",
        props: { level: 2 },
        content: [
          { type: "text", text: "Hola", styles: { bold: true } },
          {
            type: "link",
            href: "https://example.com",
            content: [{ type: "text", text: "sitio", styles: {} }],
          },
        ],
        children: [
          {
            type: "paragraph",
            props: {},
            content: [{ type: "text", text: "hijo", styles: { italic: true } }],
          },
        ],
      },
    ]);
  });
});
