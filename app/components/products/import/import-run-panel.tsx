"use client";

import Link from "next/link";

import { Button } from "@/app/components/ui/button";
import { Progress } from "@/app/components/ui/progress";
import type {
  ImportRunProgress,
  ImportRunSummary,
} from "@/app/components/products/import/use-product-import-run";

type ImportRunPanelProps = {
  progress: ImportRunProgress | null;
  summary: ImportRunSummary | null;
  onRestart: () => void;
};

const PHASE_LABELS: Record<ImportRunProgress["phase"], string> = {
  products: "Guardando los productos…",
  urls: "Copiando las imágenes de los enlaces…",
  files: "Subiendo las fotos…",
};

function plural(count: number, one: string, many: string) {
  return count === 1 ? `1 ${one}` : `${count} ${many}`;
}

/** What the import is doing, and then what it did. */
export default function ImportRunPanel({
  progress,
  summary,
  onRestart,
}: ImportRunPanelProps) {
  if (!summary) {
    const percent =
      progress && progress.total > 0
        ? Math.round((progress.done / progress.total) * 100)
        : 0;
    return (
      <div className="space-y-3 rounded-xl border p-6" aria-live="polite">
        <p className="font-medium">
          {progress ? PHASE_LABELS[progress.phase] : "Importando…"}
        </p>
        {progress && progress.phase !== "products" ? (
          <>
            <Progress value={percent} />
            <p className="text-sm text-muted-foreground">
              {progress.done} de {progress.total}
            </p>
          </>
        ) : null}
        <p className="text-sm text-muted-foreground">
          No cierres esta pestaña hasta que termine.
        </p>
      </div>
    );
  }

  const images = summary.attachedFiles + summary.copiedUrls;
  return (
    <div className="space-y-5">
      <div className="space-y-2 rounded-xl border p-6">
        <h3 className="text-lg font-semibold">Importación terminada</h3>
        <ul className="space-y-1 text-sm">
          <li>
            {plural(summary.created, "producto creado", "productos creados")}
          </li>
          <li>
            {plural(
              summary.updated,
              "producto actualizado",
              "productos actualizados",
            )}
          </li>
          <li>{plural(images, "foto asociada", "fotos asociadas")}</li>
        </ul>
        {summary.createdHidden && summary.created > 0 ? (
          <p className="text-sm break-words text-muted-foreground">
            Los productos nuevos quedaron ocultos. Revisalos y publicalos cuando
            estén listos.
          </p>
        ) : null}
      </div>

      {summary.warnings.length > 0 ? (
        <div className="space-y-2 rounded-xl border p-4">
          <p className="font-medium">
            {plural(
              summary.warnings.length,
              "imagen no se pudo asociar",
              "imágenes no se pudieron asociar",
            )}
          </p>
          <p className="text-sm text-muted-foreground">
            Los productos se importaron igual. Subí estas fotos desde cada
            producto.
          </p>
          <ul className="divide-y text-sm">
            {summary.warnings.map((warning, index) => (
              <li key={index} className="py-1.5 break-words">
                <span className="font-medium wrap-anywhere">
                  {warning.subject}
                </span>
                : {warning.message}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-3">
        <Button asChild>
          <Link href="/dashboard/store/products">Ver productos</Link>
        </Button>
        <Button type="button" variant="outline" onClick={onRestart}>
          Importar otra planilla
        </Button>
      </div>
    </div>
  );
}
