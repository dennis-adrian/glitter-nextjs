"use client";

import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { Label } from "@/app/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/app/components/ui/popover";
import {
  formatDiscountWindow,
  fromWallTime,
  windowProblem,
} from "@/app/lib/products/bulk-edit";

type SheetWindowCellProps = {
  row: number;
  column: number;
  cellKey: string;
  rowLabel: string;
  startsAt: string;
  endsAt: string;
  onChange: (window: { startsAt: string; endsAt: string }) => void;
};

/** The discount's window: a summary that opens the two dates. */
export default function SheetWindowCell({
  row,
  column,
  cellKey,
  rowLabel,
  startsAt,
  endsAt,
  onChange,
}: SheetWindowCellProps) {
  const summary =
    formatDiscountWindow(fromWallTime(startsAt), fromWallTime(endsAt)) ??
    "Sin fechas";
  const problem = windowProblem(startsAt, endsAt);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          wrap
          data-sheet-row={row}
          data-sheet-column={column}
          data-sheet-key={cellKey}
          aria-label={`Vigencia del descuento de ${rowLabel}: ${summary}`}
          className="min-h-9 w-44 justify-start rounded-md border-input px-2 py-1 text-left text-sm font-normal text-foreground"
        >
          {summary}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="flex w-72 max-w-[calc(100vw-2rem)] flex-col gap-3"
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${cellKey}-start`}>Empieza</Label>
          <Input
            id={`${cellKey}-start`}
            type="datetime-local"
            value={startsAt}
            onChange={(event) =>
              onChange({ startsAt: event.target.value, endsAt })
            }
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${cellKey}-end`}>Termina</Label>
          <Input
            id={`${cellKey}-end`}
            type="datetime-local"
            value={endsAt}
            aria-invalid={problem ? true : undefined}
            onChange={(event) =>
              onChange({ startsAt, endsAt: event.target.value })
            }
          />
        </div>
        <p
          className={
            problem
              ? "text-xs text-destructive"
              : "text-xs text-muted-foreground"
          }
        >
          {problem ??
            "Hora de Bolivia. Un lado vacío queda abierto; sin fechas, el descuento vale hasta que lo quités."}
        </p>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={!startsAt && !endsAt}
          onClick={() => onChange({ startsAt: "", endsAt: "" })}
        >
          Quitar las fechas
        </Button>
      </PopoverContent>
    </Popover>
  );
}
