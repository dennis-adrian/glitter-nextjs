"use client";

import { useCallback, useEffect, useState } from "react";

import {
  attachImportedProductImages,
  copyImportedProductImageUrls,
  importProducts,
} from "@/app/lib/products/import/actions";
import type {
  ImportOptions,
  ImportReview,
  ImportRowInput,
} from "@/app/lib/products/import/definitions";
import { useUploadThing } from "@/app/vendors/uploadthing";

/** The `productImage` upload route takes this many files per request. */
const UPLOAD_BATCH = 10;
const URL_BATCH = 4;

export type ImportRunProgress = {
  phase: "products" | "urls" | "files";
  done: number;
  total: number;
};

export type ImportRunWarning = { subject: string; message: string };

export type ImportRunSummary = {
  created: number;
  updated: number;
  createdHidden: boolean;
  attachedFiles: number;
  copiedUrls: number;
  warnings: ImportRunWarning[];
};

export type ImportRunInput = {
  rows: ImportRowInput[];
  options: ImportOptions;
  files: File[];
  review: ImportReview;
};

/** Why the products were not written, and the fresh review when there is one. */
export type ImportRunFailure = { message: string; review?: ImportReview };

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let start = 0; start < items.length; start += size) {
    chunks.push(items.slice(start, start + size));
  }
  return chunks;
}

/**
 * Runs a confirmed import: the products first, in one server transaction,
 * then the images. An image that fails becomes a warning; the products stay.
 */
export function useProductImportRun() {
  const { startUpload } = useUploadThing("productImage");
  const [progress, setProgress] = useState<ImportRunProgress | null>(null);
  const [summary, setSummary] = useState<ImportRunSummary | null>(null);
  const isRunning = progress !== null && summary === null;

  useEffect(() => {
    if (!isRunning) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isRunning]);

  const run = useCallback(
    async (input: ImportRunInput): Promise<ImportRunFailure | null> => {
      setProgress({ phase: "products", done: 0, total: 1 });
      let imported: Awaited<ReturnType<typeof importProducts>>;
      try {
        imported = await importProducts({
          rows: input.rows,
          options: input.options,
          imageFileNames: input.files.map((file) => file.name),
          expected: {
            create: input.review.counts.new,
            update: input.review.counts.update,
          },
        });
      } catch {
        setProgress(null);
        return {
          message:
            "No pudimos confirmar la importación. Antes de reintentar, mirá la lista de productos por si llegó a guardarse.",
        };
      }
      if (!imported.success) {
        setProgress(null);
        return { message: imported.message, review: imported.review };
      }

      const warnings: ImportRunWarning[] = [];
      const nameById = new Map(
        imported.products.map((product) => [product.productId, product.name]),
      );

      const urlItems = imported.products.flatMap((product) =>
        product.imageUrl
          ? [{ productId: product.productId, url: product.imageUrl }]
          : [],
      );
      let copiedUrls = 0;
      let urlsDone = 0;
      for (const items of chunk(urlItems, URL_BATCH)) {
        setProgress({ phase: "urls", done: urlsDone, total: urlItems.length });
        const failed = new Map<number, string>();
        try {
          const response = await copyImportedProductImageUrls({ items });
          if (!response.success) {
            for (const item of items) {
              failed.set(
                item.productId,
                response.message ?? "No se pudo copiar la imagen.",
              );
            }
          }
          for (const result of response.results) {
            if (result.ok) copiedUrls += 1;
            else {
              failed.set(
                result.productId,
                result.reason ?? "No se pudo copiar la imagen.",
              );
            }
          }
        } catch {
          for (const item of items) {
            failed.set(
              item.productId,
              "No se pudo copiar la imagen del enlace.",
            );
          }
        }
        for (const [productId, message] of failed) {
          warnings.push({
            subject: nameById.get(productId) ?? "Producto",
            message,
          });
        }
        urlsDone += items.length;
      }

      // Already sorted by product and position, so each product's first file
      // reaches the server before its others and becomes the main image.
      const fileByName = new Map(input.files.map((file) => [file.name, file]));
      const toUpload = imported.images.matched.flatMap((match) => {
        const file = fileByName.get(match.fileName);
        return file ? [file] : [];
      });
      const slugs = imported.products.map((product) => product.slug);
      let attachedFiles = 0;
      let filesDone = 0;
      for (const files of chunk(toUpload, UPLOAD_BATCH)) {
        setProgress({
          phase: "files",
          done: filesDone,
          total: toUpload.length,
        });
        const names = files.map((file) => file.name);
        try {
          const uploaded = await startUpload(files);
          if (!uploaded || uploaded.length === 0) throw new Error("upload");
          const images = uploaded.map((file, index) => ({
            imageId: file.serverData.imageId,
            fileName: names.includes(file.name) ? file.name : names[index],
          }));
          const attached = await attachImportedProductImages({ slugs, images });
          attachedFiles += attached.attached;
          const missing = new Set([
            ...attached.failed,
            ...names.filter(
              (name) => !images.some((image) => image.fileName === name),
            ),
          ]);
          for (const name of missing) {
            warnings.push({
              subject: name,
              message: "Se subió pero no se pudo asociar al producto.",
            });
          }
        } catch {
          for (const name of names) {
            warnings.push({ subject: name, message: "No se pudo subir." });
          }
        }
        filesDone += files.length;
      }

      setSummary({
        created: imported.created,
        updated: imported.updated,
        createdHidden: input.options.createHidden,
        attachedFiles,
        copiedUrls,
        warnings,
      });
      return null;
    },
    [startUpload],
  );

  const reset = useCallback(() => {
    setProgress(null);
    setSummary(null);
  }, []);

  return { run, reset, progress, summary, isRunning };
}
