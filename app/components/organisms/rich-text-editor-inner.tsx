"use client";

import { filterSuggestionItems, markdownToHTML } from "@blocknote/core";
import {
  BasicTextStyleButton,
  BlockTypeSelect,
  blockTypeSelectItems,
  CreateLinkButton,
  DragHandleMenu,
  FilePanelController,
  FormattingToolbar,
  FormattingToolbarController,
  useBlockNoteEditor,
  getDefaultReactSlashMenuItems,
  RemoveBlockItem,
  SideMenu,
  SideMenuController,
  SuggestionMenuController,
  useCreateBlockNote,
  useDictionary,
  type SideMenuProps,
} from "@blocknote/react";
import { BlockNoteView } from "@blocknote/shadcn";
import { es } from "@blocknote/core/locales";
import type { Block } from "@blocknote/core";
import { useTheme } from "next-themes";
import { toast } from "sonner";

import "@blocknote/shadcn/style.css";

import AnnouncementFilePanel from "@/app/components/comunicados/admin/announcement-file-panel";
import AnnouncementToolbar, {
  clampHeadingLevels,
  tabWouldNestTooDeep,
  type AnnouncementEditor,
} from "@/app/components/comunicados/admin/announcement-toolbar";
import { COMUNICADO_IMAGE_TYPE_MESSAGE } from "@/app/components/comunicados/admin/use-comunicado-image-upload";
import { useMediaQuery } from "@/app/hooks/use-media-query";
import {
  allowedHeadingLevels,
  schemaForVariant,
  type EditorVariant,
} from "@/app/lib/rich-text/schemas";
import { cn } from "@/app/lib/utils";

type RichTextEditorInnerProps = {
  variant: EditorVariant;
  initialContent?: unknown;
  onChange?: (json: unknown, html: string) => void;
  placeholder?: string;
  editable?: boolean;
  uploadFile?: (file: File, blockId?: string) => Promise<string>;
  className?: string;
  /**
   * "basic" offers only what the compact sanitizer keeps: block type, bold,
   * italic and link. Underline, strike, colours and alignment are saved in
   * the document but dropped from the HTML, so a surface that promises the
   * reader sees what the admin sees must not offer them.
   */
  formatting?: "full" | "basic";
};

function BasicFormattingToolbar() {
  const editor = useBlockNoteEditor();
  return (
    <FormattingToolbar>
      <BlockTypeSelect
        key="blockTypeSelect"
        // A toggle heading exports as `<details>`, which the sanitizer drops.
        items={blockTypeSelectItems(editor.dictionary).filter(
          (item) => !item.props?.isToggleable,
        )}
      />
      <BasicTextStyleButton basicTextStyle="bold" key="boldStyleButton" />
      <BasicTextStyleButton basicTextStyle="italic" key="italicStyleButton" />
      <CreateLinkButton key="createLinkButton" />
    </FormattingToolbar>
  );
}

/** Whether the key press is BlockNote's shortcut for underline, strike or code. */
function isDroppedStyleShortcut(event: React.KeyboardEvent) {
  if (!(event.metaKey || event.ctrlKey)) return false;
  const key = event.key.toLowerCase();
  return event.shiftKey
    ? key === "s" || key === "x"
    : key === "u" || key === "e";
}

/**
 * A comunicado's upload as BlockNote calls it. A paste or a drop (C4) first
 * inserts an image and passes its id, and BlockNote 0.54 shows "Loading..."
 * in it from then on (`createFileBlockWrapper`). After a refusal, which the
 * upload has already toasted, the image turns back into an empty line
 * instead. The upload panel passes no id and shows the refusal itself.
 */
function announcementUploadFile(
  uploadFile: (file: File, blockId?: string) => Promise<string>,
) {
  return async (file: File, blockId?: string) => {
    try {
      return await uploadFile(file, blockId);
    } catch (failure) {
      if (!blockId) throw failure;
      return { type: "paragraph" };
    }
  };
}

/** What BlockNote 0.54 reads a paste or a drop as, first found first. */
const PASTE_FORMATS = [
  "vscode-editor-data",
  "blocknote/html",
  "text/markdown",
  "text/html",
  "text/plain",
  "Files",
] as const;

/** A Markdown table row; BlockNote reads plain text with one as Markdown. */
const MARKDOWN_TABLE_ROW = /^\s*\|(.+\|)+\s*$/m;

type PasteData = Pick<DataTransfer, "types" | "getData" | "items">;

function pasteFormat(data: PasteData) {
  return PASTE_FORMATS.find((format) => data.types.includes(format));
}

/**
 * Whether BlockNote would take a paste or a drop as files, and one is not an
 * image. It inserts what its image block does not accept as a "file" block,
 * which a comunicado does not have: the insert throws after the event was
 * taken, and the admin is told nothing. A copy that also carries text (Word
 * adds a picture of the selection) is pasted as text, and passes.
 */
function carriesNonImageFile(data: PasteData | null) {
  if (!data || pasteFormat(data) !== "Files") return false;
  return Array.from(data.items ?? []).some((item) => {
    const file = item.getAsFile();
    return file !== null && !(file.type && item.type.startsWith("image/"));
  });
}

/**
 * A comunicado has no tables, and BlockNote runs a pasted one's cells
 * together ("Mesa 110:00Mesa 211:00"): each row becomes a line, its cells
 * apart.
 */
function tablesAsLines(html: string) {
  const page = new DOMParser().parseFromString(html, "text/html");
  // Outermost first: a nested table's text goes with its cell.
  let table = page.querySelector("table");
  while (table) {
    const lines = page.createDocumentFragment();
    for (const row of Array.from(table.rows)) {
      const line = Array.from(row.cells)
        .map((cell) => (cell.textContent ?? "").replace(/\s+/g, " ").trim())
        .filter(Boolean)
        .join(" · ");
      if (!line) continue;
      const paragraph = page.createElement("p");
      paragraph.textContent = line;
      lines.appendChild(paragraph);
    }
    table.replaceWith(lines);
    table = page.querySelector("table");
  }
  return page.body.innerHTML;
}

/**
 * The HTML BlockNote would paste, with its tables as lines; null when it
 * holds no table, or BlockNote pastes no HTML (files, its own blocks, VS
 * Code). It reads the clipboard as BlockNote does: plain text, and plain
 * text with a Markdown table next to HTML, as Markdown.
 */
function pasteWithTablesAsLines(data: PasteData) {
  const format = pasteFormat(data);
  const plain = data.getData("text/plain");
  const html =
    format === "text/markdown"
      ? markdownToHTML(data.getData("text/markdown"))
      : format === "text/html"
        ? MARKDOWN_TABLE_ROW.test(plain)
          ? markdownToHTML(plain)
          : data.getData("text/html")
        : format === "text/plain" && plain.includes("|")
          ? markdownToHTML(plain)
          : null;
  return html && /<table[\s>]/i.test(html) ? tablesAsLines(html) : null;
}

function allowSlashItem(
  item: { title: string; aliases?: string[] },
  variant: EditorVariant,
) {
  const aliases = new Set(
    (item.aliases ?? []).map((alias) => alias.toLowerCase()),
  );
  if (aliases.has("collapsable")) return false;

  const headingLevel = aliases.has("h1")
    ? 1
    : aliases.has("h2")
      ? 2
      : aliases.has("h3")
        ? 3
        : aliases.has("h4")
          ? 4
          : aliases.has("h5")
            ? 5
            : aliases.has("h6")
              ? 6
              : null;

  if (headingLevel != null) {
    return allowedHeadingLevels(variant).includes(headingLevel);
  }

  return true;
}

/**
 * The block menu without "Colores": a comunicado resets colours on save, so
 * offering them would only lose the admin's work.
 */
function AnnouncementDragHandleMenu() {
  const dictionary = useDictionary();
  return (
    <DragHandleMenu>
      <RemoveBlockItem>
        {dictionary.drag_handle.delete_menuitem}
      </RemoveBlockItem>
    </DragHandleMenu>
  );
}

function AnnouncementSideMenu(props: SideMenuProps) {
  return <SideMenu {...props} dragHandleMenu={AnnouncementDragHandleMenu} />;
}

export default function RichTextEditorInner({
  variant,
  initialContent,
  onChange,
  placeholder,
  editable = true,
  uploadFile,
  className,
  formatting = "full",
}: RichTextEditorInnerProps) {
  const isBasic = formatting === "basic";
  const { resolvedTheme } = useTheme();
  const isAnnouncement = variant === "announcement";
  // Comunicados offer "/" on desktop only, as the blog does; phones format
  // with the toolbar.
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const showSlashMenu = !isAnnouncement || isDesktop;
  const editor = useCreateBlockNote({
    schema: schemaForVariant(variant) as never,
    dictionary: {
      ...es,
      placeholders: {
        ...es.placeholders,
        emptyDocument: placeholder ?? es.placeholders.default,
      },
    },
    initialContent:
      Array.isArray(initialContent) && initialContent.length > 0
        ? (initialContent as Block[])
        : undefined,
    // Comunicados upload JPEG and PNG images from their own panel, or a
    // paste or a drop (C4).
    uploadFile:
      variant === "article"
        ? uploadFile
        : isAnnouncement && uploadFile
          ? announcementUploadFile(uploadFile)
          : undefined,
    pasteHandler: isAnnouncement
      ? ({ event, editor: pastedInto, defaultPasteHandler }) => {
          if (uploadFile && carriesNonImageFile(event.clipboardData)) {
            toast.error(COMUNICADO_IMAGE_TYPE_MESSAGE);
            return true;
          }
          const lines = event.clipboardData
            ? pasteWithTablesAsLines(event.clipboardData)
            : null;
          if (lines !== null) {
            pastedInto.pasteHTML(lines);
            return true;
          }
          return defaultPasteHandler();
        }
      : undefined,
  });

  const view = (
    <BlockNoteView
      editor={editor}
      editable={editable}
      theme={resolvedTheme === "dark" ? "dark" : "light"}
      slashMenu={false}
      // Comunicados format from `AnnouncementToolbar` alone.
      formattingToolbar={!isAnnouncement && !isBasic}
      sideMenu={!isAnnouncement && !isBasic}
      // Its default has an "Embed" tab, which would take any site's image.
      filePanel={!isAnnouncement}
      onChange={async () => {
        // A pasted or dropped h1 or h4–h6 lands with its own level:
        // comunicados show it as the Título or Subtítulo it will be saved as.
        if (isAnnouncement && editable) {
          clampHeadingLevels(editor as unknown as AnnouncementEditor);
        }
        const html = await editor.blocksToHTMLLossy(editor.document);
        onChange?.(editor.document, html);
      }}
    >
      {showSlashMenu && (
        <SuggestionMenuController
          triggerCharacter="/"
          getItems={async (query) =>
            filterSuggestionItems(
              getDefaultReactSlashMenuItems(editor).filter(
                (item) =>
                  allowSlashItem(item, variant) &&
                  // Toggle lists and headings: see `BasicFormattingToolbar`.
                  !(
                    isBasic &&
                    /toggle/i.test((item as { key?: string }).key ?? "")
                  ),
              ),
              query,
            )
          }
        />
      )}
      {/* Without "Colores", which neither keeps. */}
      {(isAnnouncement || isBasic) && (
        <SideMenuController sideMenu={AnnouncementSideMenu} />
      )}
      {isBasic && (
        <FormattingToolbarController
          formattingToolbar={BasicFormattingToolbar}
        />
      )}
      {isAnnouncement && (
        <FilePanelController filePanel={AnnouncementFilePanel} />
      )}
    </BlockNoteView>
  );

  if (!isAnnouncement) {
    return (
      <div
        className={cn(
          "min-h-[220px] rounded-md border bg-background px-2 py-1",
          className,
        )}
        onKeyDownCapture={
          isBasic
            ? (event) => {
                if (!isDroppedStyleShortcut(event)) return;
                event.preventDefault();
                event.stopPropagation();
              }
            : undefined
        }
      >
        {view}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "min-h-[220px] rounded-md border bg-background",
        // A comunicado keeps no image size (C2.5): a resize handle would
        // only lose the admin's work, as "Colores" would.
        "[&_.bn-resize-handle]:!hidden",
        className,
      )}
      // Ahead of BlockNote, which would fail on a file that is not an image.
      onDropCapture={(event) => {
        if (!editable || !uploadFile) return;
        if (!editor.domElement?.contains(event.target as Node)) return;
        if (!carriesNonImageFile(event.dataTransfer)) return;
        event.preventDefault();
        event.stopPropagation();
        toast.error(COMUNICADO_IMAGE_TYPE_MESSAGE);
      }}
      // Tab nests the block under the one above. A comunicado's lists stop at
      // two levels, so past that Tab does nothing instead of nesting a level
      // every rendering would lift.
      onKeyDownCapture={(event) => {
        if (event.key !== "Tab" || event.shiftKey) return;
        // Only inside the text: Tab on the toolbar moves focus as usual.
        if (!editor.domElement?.contains(event.target as Node)) return;
        if (tabWouldNestTooDeep(editor as unknown as AnnouncementEditor)) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
    >
      <AnnouncementToolbar
        // The editor was made from `announcementEditorSchema`; the variant
        // switch above types it as any schema.
        editor={editor as unknown as AnnouncementEditor}
        readOnly={!editable}
      />
      <div className="px-2 py-1">{view}</div>
    </div>
  );
}
