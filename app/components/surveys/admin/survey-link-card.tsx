"use client";

import { CheckIcon, CopyIcon, PencilIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/app/components/ui/button";
import type { SurveyLinkRow } from "@/app/lib/surveys/definitions";
import { surveyPath } from "@/app/lib/surveys/destinations";

export const SURVEY_BUILTIN_NOTE =
  "Viene incluido en el sitio, así que no se puede eliminar. Podés cambiar a qué formulario lleva.";
export const SURVEY_REFUSED_NOTE =
  "Este formulario ya no está permitido: quien abre el enlace llega al inicio del sitio. Cambialo por uno de Google Forms.";

type Props = {
  link: SurveyLinkRow;
  onEdit: () => void;
  onDelete: () => void;
};

/** One survey link: its Glitter address to copy, and where it leads. */
export default function SurveyLinkCard({ link, onEdit, onDelete }: Props) {
  const [copied, setCopied] = useState(false);
  const path = surveyPath(link.slug);

  async function copy() {
    try {
      await navigator.clipboard.writeText(path);
      setCopied(true);
      toast.success("Dirección copiada");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("No se pudo copiar. Seleccioná la dirección a mano.");
    }
  }

  return (
    <li className="grid gap-3 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-start gap-2">
        <code className="min-w-0 flex-1 basis-40 rounded bg-muted px-2 py-1.5 text-sm wrap-anywhere">
          {path}
        </code>
        <Button type="button" variant="outline" size="sm" onClick={copy}>
          {copied ? (
            <CheckIcon className="mr-1 h-4 w-4" aria-hidden />
          ) : (
            <CopyIcon className="mr-1 h-4 w-4" aria-hidden />
          )}
          {copied ? "Copiada" : "Copiar"}
        </Button>
      </div>

      <div className="min-w-0 text-sm">
        <p className="text-muted-foreground">Lleva a</p>
        <a
          href={link.url}
          target="_blank"
          rel="noreferrer"
          className="underline underline-offset-2 wrap-anywhere"
        >
          {link.url}
        </a>
      </div>

      {link.allowed ? null : (
        <p role="alert" className="text-sm text-destructive">
          {SURVEY_REFUSED_NOTE}
        </p>
      )}
      {link.source === "builtin" ? (
        <p className="text-sm text-muted-foreground">{SURVEY_BUILTIN_NOTE}</p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onEdit}>
          <PencilIcon className="mr-1 h-4 w-4" aria-hidden />
          Cambiar formulario
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={link.source === "builtin"}
          onClick={onDelete}
        >
          <Trash2Icon className="mr-1 h-4 w-4" aria-hidden />
          Eliminar
        </Button>
      </div>
    </li>
  );
}
