"use client";

import { XIcon } from "lucide-react";

import FileDropArea from "@/app/components/products/import/file-drop-area";
import { Button } from "@/app/components/ui/button";
import type { ImportReview } from "@/app/lib/products/import/definitions";

export type RejectedImage = { name: string; reason: string };

type ImagesStepProps = {
  fileCount: number;
  rejected: RejectedImage[];
  review: ImportReview | null;
  isChecking: boolean;
  onAddFiles: (files: File[]) => void;
  onRemoveFile: (name: string) => void;
  onClear: () => void;
  onBack: () => void;
  onContinue: () => void;
};

function plural(count: number, one: string, many: string) {
  return count === 1 ? `1 ${one}` : `${count} ${many}`;
}

export default function ImagesStep({
  fileCount,
  rejected,
  review,
  isChecking,
  onAddFiles,
  onRemoveFile,
  onClear,
  onBack,
  onContinue,
}: ImagesStepProps) {
  const matched = review?.images.matched.length ?? 0;
  const unmatched = review?.images.unmatched ?? [];
  const urlCopies =
    review?.rows.filter((row) => row.copiesImageUrl).length ?? 0;

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h3 className="text-lg font-semibold">Sumá las fotos</h3>
        <p className="text-sm text-muted-foreground">
          Opcional. Podés importar sin fotos y agregarlas después desde cada
          producto.
        </p>
      </div>

      <FileDropArea
        accept="image/*"
        multiple
        title="Arrastrá las fotos acá"
        hint={
          <>
            Las emparejamos por nombre de archivo:{" "}
            <span className="font-mono wrap-anywhere">totebag-negra.jpg</span>{" "}
            va con la fila cuyo slug es{" "}
            <span className="font-mono wrap-anywhere">totebag-negra</span>. Para
            más fotos del mismo producto:{" "}
            <span className="font-mono wrap-anywhere">totebag-negra-2.jpg</span>
            . La primera queda como principal. Hasta 4 MB cada una.
          </>
        }
        buttonLabel="Elegir archivos"
        onFiles={onAddFiles}
      />

      {fileCount > 0 ? (
        <div className="space-y-3 rounded-xl border p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="min-w-0 font-medium break-words">
              {plural(fileCount, "foto elegida", "fotos elegidas")}
              {isChecking
                ? " · emparejando…"
                : review
                  ? ` · ${plural(matched, "emparejada", "emparejadas")} con ${plural(review.productsWithFiles, "producto", "productos")} · ${unmatched.length} sin producto`
                  : ""}
            </p>
            <Button type="button" variant="ghost" size="sm" onClick={onClear}>
              Quitar todas
            </Button>
          </div>
          {unmatched.length > 0 ? (
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">
                Estas no coinciden con el slug de ninguna fila que se vaya a
                importar, así que no se suben. Renombralas o quitalas.
              </p>
              <ul className="divide-y rounded-lg border text-sm">
                {unmatched.map((name) => (
                  <li
                    key={name}
                    className="flex items-center justify-between gap-2 px-3 py-1.5"
                  >
                    <span className="min-w-0 wrap-anywhere">{name}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8 shrink-0"
                      aria-label={`Quitar ${name}`}
                      onClick={() => onRemoveFile(name)}
                    >
                      <XIcon className="size-4" aria-hidden />
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}

      {rejected.length > 0 ? (
        <div role="alert" className="space-y-1 text-sm text-destructive">
          <p>No pudimos tomar estos archivos:</p>
          <ul className="list-disc pl-5">
            {rejected.map((file) => (
              <li key={file.name} className="wrap-anywhere">
                {file.name}: {file.reason}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <p className="text-sm break-words text-muted-foreground">
        También vale una columna{" "}
        <span className="font-mono">imagen_url</span> con enlaces: copiamos cada
        imagen a nuestro almacenamiento al importar.
        {urlCopies > 0
          ? ` En esta planilla hay ${plural(urlCopies, "enlace", "enlaces")} para copiar.`
          : ""}{" "}
        Si una fila tiene fotos subidas, se usan esas y no el enlace.
      </p>

      <div className="flex flex-wrap justify-between gap-3">
        <Button type="button" variant="outline" onClick={onBack}>
          Volver
        </Button>
        <Button type="button" disabled={isChecking} onClick={onContinue}>
          {isChecking
            ? "Revisando…"
            : fileCount > 0
              ? "Continuar"
              : "Continuar sin fotos"}
        </Button>
      </div>
    </div>
  );
}
