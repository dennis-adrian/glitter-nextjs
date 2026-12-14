/*
 * A product's description is a BlockNote document (the "compact" variant:
 * paragraphs, two heading levels, lists, quotes, bold, italic, links). The
 * plain-text column is derived from it, and products written before the
 * editor only have the plain text.
 */

export const MAX_PRODUCT_DESCRIPTION_LENGTH = 2000;

type DescriptionBlock = {
  type: string;
  content: { type: "text"; text: string; styles: Record<string, never> }[];
};

const BULLET_LINE = /^\s*[•·▪◦*-]\s+(.*)$/;

/**
 * Editor content for a description that was typed as plain text: one
 * paragraph per line, and a line that starts with a bullet character becomes
 * a list item, since that is how lists were written in the old textarea.
 */
export function plainTextToDescriptionBlocks(
  text: string | null | undefined,
): DescriptionBlock[] {
  return (text ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => {
      const bullet = BULLET_LINE.exec(line);
      return {
        type: bullet ? "bulletListItem" : "paragraph",
        content: [
          {
            type: "text" as const,
            text: bullet ? bullet[1] : line,
            styles: {},
          },
        ],
      };
    });
}

type WalkableInline = { type?: unknown; text?: unknown; content?: unknown };
type WalkableBlock = {
  type?: unknown;
  content?: unknown;
  children?: unknown;
};

function inlineText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return (content as WalkableInline[])
    .map((node) =>
      typeof node?.text === "string" ? node.text : inlineText(node?.content),
    )
    .join("");
}

/**
 * The description as plain text: one line per block, list items marked the
 * way the old textarea had them, so a card or a search result reads the same
 * as before.
 */
export function descriptionBlocksToPlainText(blocks: unknown): string {
  const lines: string[] = [];

  function walk(nodes: unknown, depth: number) {
    if (!Array.isArray(nodes)) return;
    let position = 0;
    for (const node of nodes as WalkableBlock[]) {
      const text = inlineText(node?.content).trim();
      position = node?.type === "numberedListItem" ? position + 1 : 0;
      if (text) {
        const marker =
          node?.type === "bulletListItem"
            ? "• "
            : node?.type === "numberedListItem"
              ? `${position}. `
              : "";
        lines.push(`${"  ".repeat(depth)}${marker}${text}`);
      }
      walk(node?.children, depth + 1);
    }
  }

  walk(blocks, 0);
  return lines.join("\n");
}
