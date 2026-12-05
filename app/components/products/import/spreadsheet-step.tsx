"use client";

import { DownloadIcon, FileSpreadsheetIcon } from "lucide-react";

import FileDropArea from "@/app/components/products/import/file-drop-area";
import { Button } from "@/app/components/ui/button";
import {
  IMPORT_FIELD_HEADERS,
  IMPORT_FIELD_HELP,
  IMPORT_FIELDS,
  MAX_IMPORT_ROWS,
} from "@/app/lib/products/import/definitions";
import { downloadTextFile } from "@/app/lib/products/import/download";
import {
  buildExampleCsv,
  EXAMPLE_FILE_NAME,
} from "@/app/lib/products/import/example";
import type { ProductCategoryWithCount } from "@/app/lib/product_categories/definitions";
import { STORE_CATEGORY_BADGE_LABELS } from "@/app/lib/store/category";

type SpreadsheetStepProps = {
  sheet: { fileName: string; rowCount: number; recognized: number } | null;
  error: string | null;
  categories: ProductCategoryWithCount[];
  onFile: (file: File) => void;
  onContinue: () => void;
};

export default function SpreadsheetStep({
  sheet,
  error,
  categories,
  onFile,
  onContinue,
}: SpreadsheetStepProps) {
  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h3 className="text-lg font-semibold">Subí tu planilla</h3>
        <p className="text-sm text-muted-foreground">
          Un archivo CSV con un producto por fila, hasta {MAX_IMPORT_ROWS}{" "}
          filas. Desde Excel o Google Sheets, guardalo o descargalo como CSV.
        </p>
      </div>

      {sheet ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border p-4">
          <FileSpreadsheetIcon
            className="size-6 shrink-0 text-muted-foreground"
            aria-hidden
          />
          <div className="min-w-0 flex-1">
            <p className="font-medium wrap-anywhere">{sheet.fileName}</p>
            <p className="text-sm text-muted-foreground">
              {sheet.rowCount === 1 ? "1 fila" : `${sheet.rowCount} filas`} ·{" "}
              {sheet.recognized === 1
                ? "1 columna reconocida"
                : `${sheet.recognized} columnas reconocidas`}
            </p>
          </div>
        </div>
      ) : null}

      <FileDropArea
        accept=".csv,text/csv,text/plain"
        title={sheet ? "Cambiar de planilla" : "Arrastrá el archivo CSV acá"}
        hint="Separado por comas o por punto y coma."
        buttonLabel={sheet ? "Elegir otro archivo" : "Elegir archivo"}
        onFiles={(files) => onFile(files[0])}
      />

      {error ? (
        <p role="alert" className="text-sm break-words text-destructive">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          type="button"
          variant="ghost"
          onClick={() => downloadTextFile(EXAMPLE_FILE_NAME, buildExampleCsv())}
        >
          <DownloadIcon className="mr-2 size-4" aria-hidden />
          Descargar planilla de ejemplo
        </Button>
        <Button type="button" disabled={!sheet} onClick={onContinue}>
          Continuar
        </Button>
      </div>

      <details className="rounded-xl border p-4 text-sm">
        <summary className="cursor-pointer font-medium">
          Qué columnas podés usar
        </summary>
        <dl className="mt-3 space-y-2">
          {IMPORT_FIELDS.map((field) => (
            <div key={field} className="flex flex-wrap gap-x-2">
              <dt className="font-mono font-medium">
                {IMPORT_FIELD_HEADERS[field]}
              </dt>
              <dd className="min-w-0 break-words text-muted-foreground">
                {IMPORT_FIELD_HELP[field]}
              </dd>
            </div>
          ))}
        </dl>
      </details>

      <details className="rounded-xl border p-4 text-sm">
        <summary className="cursor-pointer font-medium">
          Categorías que podés escribir en la columna categoria
        </summary>
        {categories.length === 0 ? (
          <p className="mt-3 text-muted-foreground">
            Todavía no hay categorías de productos. Dejá la columna vacía y
            asignalas después.
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            {(["merch", "supplies"] as const).map((section) => {
              const names = categories
                .filter((category) => category.storeCategory === section)
                .map((category) => category.name);
              return (
                <div key={section}>
                  <p className="font-medium">
                    {STORE_CATEGORY_BADGE_LABELS[section]}
                  </p>
                  <p className="break-words text-muted-foreground">
                    {names.length > 0
                      ? names.join(", ")
                      : "Sin categorías todavía."}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </details>

      <p className="text-sm break-words text-muted-foreground">
        La importación crea productos simples. Las variantes y opciones, las
        colecciones y los descuentos todavía no se importan: cargalos después
        desde cada producto.
      </p>
    </div>
  );
}
