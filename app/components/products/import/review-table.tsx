"use client";

import { Badge, type BadgeVariant } from "@/app/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/app/components/ui/table";
import {
  formatBs,
  type ImportOutcome,
  type ReviewedRow,
} from "@/app/lib/products/import/definitions";
import { STORE_CATEGORY_BADGE_LABELS } from "@/app/lib/store/category";

export const OUTCOME_LABELS: Record<ImportOutcome, string> = {
  new: "Nuevo",
  update: "Se actualiza",
  unchanged: "Sin cambios",
  error: "Error",
};

const OUTCOME_BADGES: Record<ImportOutcome, BadgeVariant> = {
  new: "green",
  update: "amber",
  unchanged: "outline",
  error: "red",
};

function photos(row: ReviewedRow): string {
  if (row.fileCount > 0) {
    return row.fileCount === 1 ? "1 foto" : `${row.fileCount} fotos`;
  }
  return row.copiesImageUrl ? "Enlace" : "Sin foto";
}

export default function ReviewTable({ rows }: { rows: ReviewedRow[] }) {
  return (
    <Table className="min-w-[46rem]" wrapperClassName="rounded-xl border">
      <TableHeader>
        <TableRow>
          <TableHead className="w-14">Fila</TableHead>
          <TableHead>Producto</TableHead>
          <TableHead>Categoría</TableHead>
          <TableHead className="text-right">Precio</TableHead>
          <TableHead className="text-right">Stock</TableHead>
          <TableHead>Fotos</TableHead>
          <TableHead className="w-[38%]">Resultado</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.line} className="align-top">
            <TableCell className="text-muted-foreground">{row.line}</TableCell>
            <TableCell className="max-w-[14rem]">
              <p className="font-medium break-words">
                {row.name || "Sin nombre"}
              </p>
              {row.slug ? (
                <p className="font-mono text-xs wrap-anywhere text-muted-foreground">
                  {row.slug}
                </p>
              ) : null}
            </TableCell>
            <TableCell className="max-w-[10rem] break-words">
              {row.storeCategory
                ? STORE_CATEGORY_BADGE_LABELS[row.storeCategory]
                : ""}
              {row.categoryName ? (
                <span className="block text-xs text-muted-foreground">
                  {row.categoryName}
                </span>
              ) : null}
            </TableCell>
            <TableCell className="text-right whitespace-nowrap">
              {row.price !== null ? formatBs(row.price) : "—"}
            </TableCell>
            <TableCell className="text-right">
              {row.outcome === "error" ? "—" : (row.stock ?? 0)}
            </TableCell>
            <TableCell className="whitespace-nowrap">
              {row.outcome === "error" ? "—" : photos(row)}
            </TableCell>
            <TableCell>
              <Badge variant={OUTCOME_BADGES[row.outcome]}>
                {OUTCOME_LABELS[row.outcome]}
              </Badge>
              {row.errors.length + row.changes.length + row.warnings.length >
              0 ? (
                <ul className="mt-1.5 space-y-0.5 text-xs break-words">
                  {row.errors.map((message) => (
                    <li key={message} className="text-destructive">
                      {message}
                    </li>
                  ))}
                  {row.changes.map((message) => (
                    <li key={message}>{message}</li>
                  ))}
                  {row.warnings.map((message) => (
                    <li key={message} className="text-muted-foreground">
                      Aviso: {message}
                    </li>
                  ))}
                </ul>
              ) : null}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
