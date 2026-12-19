"use client";

import {
  ArrowDownIcon,
  ArrowUpIcon,
  EyeIcon,
  EyeOffIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { Label } from "@/app/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/app/components/ui/select";
import { Textarea } from "@/app/components/ui/textarea";
import { toastActionError } from "@/app/lib/errors/action-error";
import type { BaseProductContentSection } from "@/app/lib/products/definitions";
import {
  deleteProductContentSection,
  reorderProductContentSections,
  upsertProductContentSection,
} from "@/app/lib/rentals/content-section-actions";
import { cn } from "@/app/lib/utils";

type ProductContentSectionsEditorProps = {
  productId: number;
  sections: BaseProductContentSection[];
};

type SectionFormat = BaseProductContentSection["format"];
type SectionContext = BaseProductContentSection["displayContext"];

const FORMAT_LABELS: Record<SectionFormat, string> = {
  free_text: "Texto",
  bullet_list: "Lista",
};

const CONTEXT_LABELS: Record<SectionContext, string> = {
  all: "Compra y alquiler",
  purchase: "Solo compra",
  rental: "Solo alquiler",
};

type Draft = {
  /** The section being edited; null for a new one. */
  id: number | null;
  title: string;
  format: SectionFormat;
  displayContext: SectionContext;
  /** The text, or the list with one item per line. */
  body: string;
};

const EMPTY_DRAFT: Draft = {
  id: null,
  title: "",
  format: "bullet_list",
  displayContext: "all",
  body: "",
};

function sectionSummary(section: BaseProductContentSection): string {
  const count = section.items?.length ?? 0;
  const detail =
    section.format === "bullet_list"
      ? `${count} ${count === 1 ? "ítem" : "ítems"}`
      : null;
  return [
    FORMAT_LABELS[section.format],
    detail,
    section.displayContext === "all"
      ? null
      : CONTEXT_LABELS[section.displayContext],
    section.isVisible ? null : "Oculta",
  ]
    .filter(Boolean)
    .join(" · ");
}

const rowControlClasses =
  "size-9 shrink-0 text-muted-foreground hover:text-foreground";

/**
 * The collapsible sections under a product's description. Each change saves
 * on its own, apart from the product form around it.
 */
export default function ProductContentSectionsEditor({
  productId,
  sections: serverSections,
}: ProductContentSectionsEditorProps) {
  const router = useRouter();
  const [sections, setSections] = useState(serverSections);
  const [previousServerSections, setPreviousServerSections] =
    useState(serverSections);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [isPending, startTransition] = useTransition();

  // Fresh server data (after a save) replaces what is on screen.
  if (serverSections !== previousServerSections) {
    setPreviousServerSections(serverSections);
    setSections(serverSections);
  }

  function run(
    task: () => Promise<{ success: boolean; message: string }>,
    onSuccess?: () => void,
  ) {
    startTransition(async () => {
      try {
        const result = await task();
        if (!result.success) {
          toast.error(result.message);
          return;
        }
        onSuccess?.();
        // A refresh, not a reload: the product form keeps what was typed.
        router.refresh();
      } catch (error) {
        toastActionError(error, "No se pudo guardar la sección.");
      }
    });
  }

  function toInput(section: BaseProductContentSection) {
    return {
      id: section.id,
      productVariantId: section.productVariantId,
      title: section.title,
      format: section.format,
      body: section.body,
      items: section.items,
      displayContext: section.displayContext,
      isVisible: section.isVisible,
      sortOrder: section.sortOrder,
    };
  }

  function move(index: number, to: number) {
    if (to < 0 || to >= sections.length) return;
    const next = [...sections];
    const [moved] = next.splice(index, 1);
    next.splice(to, 0, moved);
    setSections(next);
    run(() =>
      reorderProductContentSections(
        productId,
        next.map((section) => section.id),
      ),
    );
  }

  function saveDraft() {
    if (!draft) return;
    const editing = sections.find((section) => section.id === draft.id);
    run(
      () =>
        upsertProductContentSection(productId, {
          ...(editing ? toInput(editing) : { sortOrder: sections.length }),
          title: draft.title,
          format: draft.format,
          displayContext: draft.displayContext,
          body: draft.format === "free_text" ? draft.body : null,
          items:
            draft.format === "bullet_list"
              ? draft.body.split("\n").map((line) => line.trim())
              : null,
        }),
      () => {
        toast.success("Sección guardada.");
        setDraft(null);
      },
    );
  }

  return (
    <section className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 sm:p-6">
      <div className="grid min-w-0 gap-1">
        <h3 className="text-base font-semibold">Secciones desplegables</h3>
        <p className="text-sm text-muted-foreground break-words">
          Aparecen debajo de la descripción como desplegables. Sirven para lo
          que no todos necesitan leer: medidas, cuidados, entregas. Se guardan
          al momento, aparte del resto del formulario.
        </p>
      </div>

      {sections.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {sections.map((section, index) => (
            <li
              key={section.id}
              className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 p-2 pl-3"
            >
              <div className="min-w-0 flex-1 basis-40">
                <p
                  className={cn(
                    "break-words text-sm font-medium",
                    !section.isVisible && "text-muted-foreground",
                  )}
                >
                  {section.title}
                </p>
                <p className="text-xs text-muted-foreground break-words">
                  {sectionSummary(section)}
                </p>
              </div>
              <div className="ml-auto flex shrink-0 items-center">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className={rowControlClasses}
                  disabled={isPending || index === 0}
                  aria-label={`Subir ${section.title}`}
                  onClick={() => move(index, index - 1)}
                >
                  <ArrowUpIcon className="size-4" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className={rowControlClasses}
                  disabled={isPending || index === sections.length - 1}
                  aria-label={`Bajar ${section.title}`}
                  onClick={() => move(index, index + 1)}
                >
                  <ArrowDownIcon className="size-4" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className={rowControlClasses}
                  disabled={isPending}
                  aria-label={
                    section.isVisible
                      ? `Ocultar ${section.title} en la tienda`
                      : `Mostrar ${section.title} en la tienda`
                  }
                  title={
                    section.isVisible
                      ? "Visible en la tienda"
                      : "Oculta en la tienda"
                  }
                  onClick={() =>
                    run(() =>
                      upsertProductContentSection(productId, {
                        ...toInput(section),
                        isVisible: !section.isVisible,
                      }),
                    )
                  }
                >
                  {section.isVisible ? (
                    <EyeIcon className="size-4" aria-hidden="true" />
                  ) : (
                    <EyeOffIcon className="size-4" aria-hidden="true" />
                  )}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className={rowControlClasses}
                  disabled={isPending}
                  aria-label={`Editar ${section.title}`}
                  onClick={() =>
                    setDraft({
                      id: section.id,
                      title: section.title,
                      format: section.format,
                      displayContext: section.displayContext,
                      body:
                        section.format === "bullet_list"
                          ? (section.items ?? []).join("\n")
                          : (section.body ?? ""),
                    })
                  }
                >
                  <PencilIcon className="size-4" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className={cn(rowControlClasses, "hover:text-destructive")}
                  disabled={isPending}
                  aria-label={`Eliminar ${section.title}`}
                  onClick={() =>
                    run(
                      () => deleteProductContentSection(section.id, productId),
                      () => {
                        setSections((current) =>
                          current.filter((entry) => entry.id !== section.id),
                        );
                        if (draft?.id === section.id) setDraft(null);
                        toast.success("Sección eliminada.");
                      },
                    )
                  }
                >
                  <Trash2Icon className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {draft ? (
        <div className="grid min-w-0 gap-3 rounded-lg border bg-muted/30 p-3 sm:p-4">
          <p className="text-sm font-medium">
            {draft.id === null ? "Nueva sección" : "Editar sección"}
          </p>
          <div className="grid gap-2">
            <Label htmlFor="section-title">Título</Label>
            <Input
              id="section-title"
              value={draft.title}
              placeholder="Ej: Medidas y materiales"
              onChange={(event) =>
                setDraft({ ...draft, title: event.target.value })
              }
              onKeyDown={(event) => {
                // Enter would submit the product form around this editor.
                if (event.key === "Enter") event.preventDefault();
              }}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid min-w-0 gap-2">
              <Label htmlFor="section-format">Formato</Label>
              <Select
                value={draft.format}
                onValueChange={(value) =>
                  setDraft({ ...draft, format: value as SectionFormat })
                }
              >
                <SelectTrigger id="section-format">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="bullet_list">Lista</SelectItem>
                  <SelectItem value="free_text">Texto</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid min-w-0 gap-2">
              <Label htmlFor="section-context">Se muestra en</Label>
              <Select
                value={draft.displayContext}
                onValueChange={(value) =>
                  setDraft({
                    ...draft,
                    displayContext: value as SectionContext,
                  })
                }
              >
                <SelectTrigger id="section-context">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(CONTEXT_LABELS) as SectionContext[]).map(
                    (context) => (
                      <SelectItem key={context} value={context}>
                        {CONTEXT_LABELS[context]}
                      </SelectItem>
                    ),
                  )}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="section-body">
              {draft.format === "bullet_list"
                ? "Ítems, uno por línea"
                : "Contenido"}
            </Label>
            <Textarea
              id="section-body"
              rows={4}
              value={draft.body}
              onChange={(event) =>
                setDraft({ ...draft, body: event.target.value })
              }
            />
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isPending}
              onClick={() => setDraft(null)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isPending}
              onClick={saveDraft}
            >
              Guardar sección
            </Button>
          </div>
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-fit"
          onClick={() => setDraft(EMPTY_DRAFT)}
        >
          <PlusIcon className="mr-1.5 size-4" aria-hidden="true" />
          Agregar sección
        </Button>
      )}
    </section>
  );
}
