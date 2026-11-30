"use client";

import { Button } from "@/app/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/app/components/ui/select";
import {
  missingRequiredFields,
  recognizeHeader,
  type ColumnMapping,
} from "@/app/lib/products/import/columns";
import {
  IMPORT_FIELD_LABELS,
  IMPORT_FIELDS,
  type ImportField,
} from "@/app/lib/products/import/definitions";

const IGNORE = "__ignore__";

type ColumnsStepProps = {
  headers: string[];
  /** The first filled cell of each column, to recognize it by eye. */
  samples: string[];
  mapping: ColumnMapping;
  error: string | null;
  isChecking: boolean;
  onAssign: (column: number, field: ImportField | null) => void;
  onBack: () => void;
  onContinue: () => void;
};

export default function ColumnsStep({
  headers,
  samples,
  mapping,
  error,
  isChecking,
  onAssign,
  onBack,
  onContinue,
}: ColumnsStepProps) {
  const missing = missingRequiredFields(mapping);
  const blockedReason =
    missing.length > 0
      ? `Falta indicar qué columna es ${missing
          .map((field) => IMPORT_FIELD_LABELS[field].toLowerCase())
          .join(" y cuál es ")}.`
      : null;

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h3 className="text-lg font-semibold">Revisá las columnas</h3>
        <p className="text-sm text-muted-foreground">
          Así leímos los encabezados de tu planilla. Cambiá el campo de una
          columna o ignorala; cada campo sale de una sola columna.
        </p>
      </div>

      <ul className="divide-y rounded-xl border">
        {headers.map((header, column) => {
          const field = mapping[column] ?? null;
          const recognized = recognizeHeader(header) !== null;
          return (
            <li
              key={column}
              className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_14rem] sm:items-center"
            >
              <div className="min-w-0 space-y-1">
                <p className="font-medium wrap-anywhere">
                  {header || `Columna ${column + 1} (sin encabezado)`}
                </p>
                <p className="line-clamp-2 text-sm break-words text-muted-foreground">
                  {samples[column]
                    ? `Ejemplo: ${samples[column]}`
                    : "Sin datos en esta columna."}
                </p>
                {!recognized ? (
                  <p className="text-sm text-muted-foreground">
                    No reconocimos este encabezado.
                  </p>
                ) : null}
              </div>
              <Select
                value={field ?? IGNORE}
                onValueChange={(value) =>
                  onAssign(
                    column,
                    value === IGNORE ? null : (value as ImportField),
                  )
                }
              >
                <SelectTrigger
                  aria-label={`Campo para la columna ${header || column + 1}`}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={IGNORE}>Ignorar columna</SelectItem>
                  {IMPORT_FIELDS.map((option) => (
                    <SelectItem key={option} value={option}>
                      {IMPORT_FIELD_LABELS[option]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </li>
          );
        })}
      </ul>

      {blockedReason || error ? (
        <p role="alert" className="text-sm break-words text-destructive">
          {blockedReason ?? error}
        </p>
      ) : null}

      <div className="flex flex-wrap justify-between gap-3">
        <Button type="button" variant="outline" onClick={onBack}>
          Volver
        </Button>
        <Button
          type="button"
          disabled={blockedReason !== null || isChecking}
          onClick={onContinue}
        >
          {isChecking ? "Revisando…" : "Continuar"}
        </Button>
      </div>
    </div>
  );
}
