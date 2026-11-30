"use client";

import type { ComponentProps } from "react";

import { Input } from "@/app/components/ui/input";
import { cn } from "@/lib/utils";

type SheetTextInputProps = Omit<ComponentProps<typeof Input>, "onChange"> & {
  row: number;
  column: number;
  cellKey: string;
  invalid?: boolean;
  onValueChange: (value: string) => void;
};

/**
 * A number cell. `type="text"` on purpose: a number input changes its value
 * on the arrow keys the sheet uses to move, and hides the caret position the
 * sheet reads to know when to leave the cell.
 */
export default function SheetTextInput({
  row,
  column,
  cellKey,
  invalid,
  onValueChange,
  className,
  ...props
}: SheetTextInputProps) {
  return (
    <Input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      data-sheet-row={row}
      data-sheet-column={column}
      data-sheet-key={cellKey}
      aria-invalid={invalid ? true : undefined}
      onChange={(event) => onValueChange(event.target.value)}
      // text-base at every width: iOS zooms into a control with smaller text.
      className={cn("h-9 px-2 text-base tabular-nums", className)}
      {...props}
    />
  );
}
