import type { ReactNode } from "react";

import { TableCell } from "@/app/components/ui/table";
import { cn } from "@/lib/utils";

type SheetCellProps = {
  children?: ReactNode;
  /** The draft differs from what is saved. */
  changed?: boolean;
  error?: string;
  className?: string;
};

/** One cell of the sheet, marked when it holds an unsaved change or an error. */
export default function SheetCell({
  children,
  changed = false,
  error,
  className,
}: SheetCellProps) {
  return (
    <TableCell
      className={cn(
        "relative p-1.5 align-top",
        changed && "bg-amber-100/70 dark:bg-amber-950/40",
        error && "bg-destructive/10",
        className,
      )}
    >
      {children}
      {changed && (
        <>
          {/* A dot as well as the tint, so the mark does not rest on color. */}
          <span
            aria-hidden="true"
            className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-amber-600"
          />
          <span className="sr-only">Cambio sin guardar.</span>
        </>
      )}
      {error && (
        <p className="mt-1 w-0 min-w-full whitespace-normal break-words text-xs text-destructive">
          {error}
        </p>
      )}
    </TableCell>
  );
}
