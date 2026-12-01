"use client";

import { useState } from "react";
import { DownloadIcon } from "lucide-react";

import ReviewTable, {
  OUTCOME_LABELS,
} from "@/app/components/products/import/review-table";
import { Button } from "@/app/components/ui/button";
import { Label } from "@/app/components/ui/label";
import { Switch } from "@/app/components/ui/switch";
import type {
  ImportOptions,
  ImportOutcome,
  ImportReview,
} from "@/app/lib/products/import/definitions";

type Filter = "all" | ImportOutcome;

type ReviewStepProps = {
  review: ImportReview | null;
  options: ImportOptions;
  error: string | null;
  isChecking: boolean;
  onOptionsChange: (options: ImportOptions) => void;
  onDownloadErrors: () => void;
  onBack: () => void;
  onConfirm: () => void;
};

function confirmLabel(review: ImportReview): string {
  const { new: created, update: updated } = review.counts;
  const parts: string[] = [];
  if (created > 0) {
    parts.push(
      created === 1 ? "crear 1 producto" : `crear ${created} productos`,
    );
  }
  if (updated > 0) {
    parts.push(
      updated === 1
        ? "actualizar 1 producto"
        : `actualizar ${updated} productos`,
    );
  }
  const text = parts.join(" y ");
  return text ? text[0].toUpperCase() + text.slice(1) : "Importar";
}

export default function ReviewStep({
  review,
  options,
  error,
  isChecking,
  onOptionsChange,
  onDownloadErrors,
  onBack,
  onConfirm,
}: ReviewStepProps) {
  const [filter, setFilter] = useState<Filter>("all");
  const counts = review?.counts;
  const willWrite = counts ? counts.new + counts.update : 0;
  const disabledReason = isChecking
    ? null
    : !review
      ? "Todavía no pudimos revisar la planilla."
      : willWrite === 0
        ? counts && counts.error > 0
          ? "Ninguna fila se puede importar: corregí los errores y volvé a subir la planilla."
          : "No hay nada para importar: todas las filas ya están como en la planilla."
        : null;

  const filters: { key: Filter; label: string; count: number }[] = review
    ? [
        { key: "all", label: "Todas", count: review.rows.length },
        ...(["new", "update", "unchanged", "error"] as const)
          .map((key) => ({
            key,
            label: key === "error" ? "Con errores" : OUTCOME_LABELS[key],
            count: review.counts[key],
          }))
          .filter((item) => item.count > 0),
      ]
    : [];
  const visibleRows = review
    ? filter === "all"
      ? review.rows
      : review.rows.filter((row) => row.outcome === filter)
    : [];

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h3 className="text-lg font-semibold">Revisá antes de importar</h3>
        <p className="text-sm text-muted-foreground">
          Las filas con errores no se importan; las demás sí. Se crean productos
          simples, sin variantes, colecciones ni descuentos.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex items-start gap-3 rounded-xl border p-4">
          <Switch
            id="import-create-hidden"
            checked={options.createHidden}
            onCheckedChange={(createHidden) =>
              onOptionsChange({ ...options, createHidden })
            }
          />
          <div className="min-w-0 space-y-1">
            <Label htmlFor="import-create-hidden">Crear ocultos</Label>
            <p className="text-sm break-words text-muted-foreground">
              Los productos nuevos no se ven en la tienda hasta que los
              publiques. Si lo apagás, decide la columna visible (vacía es
              visible).
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3 rounded-xl border p-4">
          <Switch
            id="import-update-existing"
            checked={options.updateExisting}
            onCheckedChange={(updateExisting) =>
              onOptionsChange({ ...options, updateExisting })
            }
          />
          <div className="min-w-0 space-y-1">
            <Label htmlFor="import-update-existing">
              Actualizar los que ya existen
            </Label>
            <p className="text-sm break-words text-muted-foreground">
              Si el slug coincide, se actualiza ese producto con las celdas que
              tengan datos. Apagado, un slug que ya existe es un error.
            </p>
          </div>
        </div>
      </div>

      {error ? (
        <p role="alert" className="text-sm break-words text-destructive">
          {error}
        </p>
      ) : null}

      {review ? (
        <>
          <div className="flex flex-wrap gap-2">
            {filters.map((item) => (
              <Button
                key={item.key}
                type="button"
                size="sm"
                variant={filter === item.key ? "default" : "outline"}
                aria-pressed={filter === item.key}
                onClick={() => setFilter(item.key)}
              >
                {item.label} ({item.count})
              </Button>
            ))}
          </div>
          <div className={isChecking ? "opacity-60" : undefined}>
            <ReviewTable rows={visibleRows} />
          </div>
        </>
      ) : (
        <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">
          {isChecking ? "Revisando la planilla…" : "Sin revisión todavía."}
        </p>
      )}

      {disabledReason ? (
        <p className="text-sm break-words text-muted-foreground">
          {disabledReason}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button type="button" variant="outline" onClick={onBack}>
          Volver
        </Button>
        <div className="flex min-w-0 flex-wrap items-center justify-end gap-3">
          <Button
            type="button"
            variant="ghost"
            disabled={!counts || counts.error === 0}
            title={
              !counts || counts.error === 0
                ? "No hay filas con errores."
                : undefined
            }
            onClick={onDownloadErrors}
          >
            <DownloadIcon className="mr-2 size-4 shrink-0" aria-hidden />
            Descargar errores
          </Button>
          <Button
            type="button"
            wrap
            disabled={isChecking || disabledReason !== null}
            onClick={onConfirm}
          >
            {isChecking
              ? "Revisando…"
              : review && willWrite > 0
                ? confirmLabel(review)
                : "Importar"}
          </Button>
        </div>
      </div>
    </div>
  );
}
