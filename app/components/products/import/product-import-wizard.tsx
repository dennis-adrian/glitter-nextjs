"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import ColumnsStep from "@/app/components/products/import/columns-step";
import ImagesStep, {
  type RejectedImage,
} from "@/app/components/products/import/images-step";
import ImportRunPanel from "@/app/components/products/import/import-run-panel";
import ImportStepIndicator from "@/app/components/products/import/import-step-indicator";
import ReviewStep from "@/app/components/products/import/review-step";
import SpreadsheetStep from "@/app/components/products/import/spreadsheet-step";
import { useProductImportRun } from "@/app/components/products/import/use-product-import-run";
import { reviewProductImport } from "@/app/lib/products/import/actions";
import {
  assignColumn,
  buildImportRows,
  recognizeHeaders,
  type ColumnMapping,
} from "@/app/lib/products/import/columns";
import {
  decodeCsvBytes,
  parseCsv,
  toCsv,
  type CsvDelimiter,
} from "@/app/lib/products/import/csv";
import {
  MAX_IMPORT_IMAGE_BYTES,
  MAX_IMPORT_IMAGE_FILES,
  MAX_IMPORT_PAYLOAD_BYTES,
  MAX_IMPORT_ROWS,
  type ImportOptions,
  type ImportReview,
  type ImportRowInput,
} from "@/app/lib/products/import/definitions";
import { downloadTextFile } from "@/app/lib/products/import/download";
import type { ProductCategoryWithCount } from "@/app/lib/product_categories/definitions";

type Sheet = {
  fileName: string;
  delimiter: CsvDelimiter;
  headers: string[];
  records: string[][];
  lines: number[];
};

const DEFAULT_OPTIONS: ImportOptions = {
  createHidden: true,
  updateExisting: false,
};

function readSheet(fileName: string, text: string): Sheet | string {
  const { records, lines, delimiter } = parseCsv(text);
  if (records.length === 0) return "El archivo está vacío.";
  const [headers, ...rows] = records;
  if (rows.length === 0) {
    return "La planilla solo tiene la fila de encabezados: sumá al menos un producto.";
  }
  if (rows.length > MAX_IMPORT_ROWS) {
    return `La planilla tiene ${rows.length} filas y el máximo es ${MAX_IMPORT_ROWS}. Partila en varios archivos.`;
  }
  const width = Math.max(...records.map((record) => record.length));
  return {
    fileName,
    delimiter,
    headers: Array.from({ length: width }, (_, index) => headers[index] ?? ""),
    records: rows,
    lines: lines.slice(1),
  };
}

export default function ProductImportWizard({
  categories,
}: {
  categories: ProductCategoryWithCount[];
}) {
  const [step, setStep] = useState(0);
  const [reachable, setReachable] = useState(0);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [rejected, setRejected] = useState<RejectedImage[]>([]);
  const [options, setOptions] = useState<ImportOptions>(DEFAULT_OPTIONS);
  const [review, setReview] = useState<ImportReview | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [isChecking, startChecking] = useTransition();
  const latestRequest = useRef(0);
  const importRun = useProductImportRun();

  const rows = useMemo<ImportRowInput[]>(
    () => (sheet ? buildImportRows(sheet.records, sheet.lines, mapping) : []),
    [sheet, mapping],
  );
  const samples = useMemo(
    () =>
      sheet
        ? sheet.headers.map(
            (_, column) =>
              sheet.records.find((record) => record[column])?.[column] ?? "",
          )
        : [],
    [sheet],
  );

  /** Asks the server what the rows would do. Resolves to whether it answered. */
  function refreshReview(next: {
    rows?: ImportRowInput[];
    files?: File[];
    options?: ImportOptions;
  }): Promise<boolean> {
    const payload = {
      rows: next.rows ?? rows,
      options: next.options ?? options,
      imageFileNames: (next.files ?? files).map((file) => file.name),
    };
    if (
      new Blob([JSON.stringify(payload)]).size > MAX_IMPORT_PAYLOAD_BYTES
    ) {
      setReviewError(
        "La planilla es demasiado pesada para revisarla de una vez. Partila en varios archivos o acortá las descripciones.",
      );
      return Promise.resolve(false);
    }

    const request = ++latestRequest.current;
    return new Promise((resolve) => {
      startChecking(async () => {
        let ok = false;
        try {
          const result = await reviewProductImport(payload);
          // A newer request is on its way: this answer is already stale.
          if (request !== latestRequest.current) return resolve(false);
          if (result.success) {
            setReview(result.review);
            setReviewError(null);
            ok = true;
          } else {
            setReviewError(result.message);
          }
        } catch {
          if (request === latestRequest.current) {
            setReviewError(
              "No pudimos revisar la planilla. Revisá tu conexión y probá de nuevo.",
            );
          }
        }
        resolve(ok);
      });
    });
  }

  async function handleSheetFile(file: File) {
    if (/\.(xlsx?|ods|numbers)$/i.test(file.name)) {
      setSheetError(
        "Ese archivo es una planilla de Excel o similar. Guardala como CSV y subí ese archivo.",
      );
      return;
    }
    try {
      const text = decodeCsvBytes(new Uint8Array(await file.arrayBuffer()));
      const parsed = readSheet(file.name, text);
      if (typeof parsed === "string") {
        setSheetError(parsed);
        return;
      }
      latestRequest.current += 1;
      setSheet(parsed);
      setMapping(recognizeHeaders(parsed.headers));
      setSheetError(null);
      setReview(null);
      setReviewError(null);
      setReachable(1);
    } catch {
      setSheetError("No pudimos leer el archivo.");
    }
  }

  function handleAddFiles(added: File[]) {
    const nextRejected: RejectedImage[] = [];
    const byName = new Map(files.map((file) => [file.name, file]));
    for (const file of added) {
      if (!file.type.startsWith("image/")) {
        nextRejected.push({ name: file.name, reason: "no es una imagen." });
      } else if (file.size > MAX_IMPORT_IMAGE_BYTES) {
        nextRejected.push({ name: file.name, reason: "pesa más de 4 MB." });
      } else if (
        !byName.has(file.name) &&
        byName.size >= MAX_IMPORT_IMAGE_FILES
      ) {
        nextRejected.push({
          name: file.name,
          reason: `ya hay ${MAX_IMPORT_IMAGE_FILES} fotos, que es el máximo.`,
        });
      } else {
        // The same name again replaces the earlier file.
        byName.set(file.name, file);
      }
    }
    const nextFiles = [...byName.values()];
    setRejected(nextRejected);
    setFiles(nextFiles);
    void refreshReview({ files: nextFiles });
  }

  function handleRemoveFiles(names: string[] | "all") {
    const nextFiles =
      names === "all" ? [] : files.filter((file) => !names.includes(file.name));
    setFiles(nextFiles);
    setRejected([]);
    void refreshReview({ files: nextFiles });
  }

  function handleDownloadErrors() {
    if (!sheet || !review) return;
    const errorsByLine = new Map(
      review.rows
        .filter((row) => row.outcome === "error")
        .map((row) => [row.line, row.errors.join(" ")]),
    );
    const records = sheet.records.flatMap((record, index) => {
      const error = errorsByLine.get(sheet.lines[index]);
      if (error === undefined) return [];
      const cells = sheet.headers.map((_, column) => record[column] ?? "");
      return [[...cells, error]];
    });
    downloadTextFile(
      `${sheet.fileName.replace(/\.[^.]+$/, "")}-errores.csv`,
      toCsv([[...sheet.headers, "error"], ...records], sheet.delimiter),
    );
  }

  async function handleConfirm() {
    if (!review) return;
    const failure = await importRun.run({ rows, options, files, review });
    if (!failure) return;
    toast.error(failure.message);
    setReviewError(failure.message);
    if (failure.review) setReview(failure.review);
  }

  function handleRestart() {
    latestRequest.current += 1;
    importRun.reset();
    setStep(0);
    setReachable(0);
    setSheet(null);
    setMapping([]);
    setFiles([]);
    setRejected([]);
    setOptions(DEFAULT_OPTIONS);
    setReview(null);
    setReviewError(null);
  }

  if (importRun.progress || importRun.summary) {
    return (
      <ImportRunPanel
        progress={importRun.progress}
        summary={importRun.summary}
        onRestart={handleRestart}
      />
    );
  }

  return (
    <div className="space-y-6">
      <ImportStepIndicator
        current={step}
        reachable={reachable}
        onSelect={setStep}
      />

      {step === 0 ? (
        <SpreadsheetStep
          sheet={
            sheet
              ? {
                  fileName: sheet.fileName,
                  rowCount: sheet.records.length,
                  recognized: mapping.filter((field) => field !== null).length,
                }
              : null
          }
          error={sheetError}
          categories={categories}
          onFile={handleSheetFile}
          onContinue={() => setStep(1)}
        />
      ) : null}

      {step === 1 && sheet ? (
        <ColumnsStep
          headers={sheet.headers}
          samples={samples}
          mapping={mapping}
          error={reviewError}
          isChecking={isChecking}
          onAssign={(column, field) => {
            setMapping(assignColumn(mapping, column, field));
            // The review on screen was made with the old columns.
            setReview(null);
            setReachable(1);
          }}
          onBack={() => setStep(0)}
          onContinue={async () => {
            if (await refreshReview({})) {
              setReachable(3);
              setStep(2);
            }
          }}
        />
      ) : null}

      {step === 2 ? (
        <ImagesStep
          fileCount={files.length}
          rejected={rejected}
          review={review}
          isChecking={isChecking}
          onAddFiles={handleAddFiles}
          onRemoveFile={(name) => handleRemoveFiles([name])}
          onClear={() => handleRemoveFiles("all")}
          onBack={() => setStep(1)}
          onContinue={() => setStep(3)}
        />
      ) : null}

      {step === 3 ? (
        <ReviewStep
          review={review}
          options={options}
          error={reviewError}
          isChecking={isChecking}
          onOptionsChange={(nextOptions) => {
            setOptions(nextOptions);
            // Hiding new products changes no row's outcome.
            if (nextOptions.updateExisting !== options.updateExisting) {
              void refreshReview({ options: nextOptions });
            }
          }}
          onDownloadErrors={handleDownloadErrors}
          onBack={() => setStep(2)}
          onConfirm={handleConfirm}
        />
      ) : null}
    </div>
  );
}
