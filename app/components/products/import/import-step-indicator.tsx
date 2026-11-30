"use client";

import { cn } from "@/lib/utils";

export const IMPORT_STEPS = [
  "Planilla",
  "Columnas",
  "Imágenes",
  "Revisar",
] as const;

type ImportStepIndicatorProps = {
  current: number;
  /** The furthest step the admin may jump to. */
  reachable: number;
  onSelect: (step: number) => void;
};

export default function ImportStepIndicator({
  current,
  reachable,
  onSelect,
}: ImportStepIndicatorProps) {
  return (
    <ol className="grid grid-cols-4 gap-1 sm:gap-3">
      {IMPORT_STEPS.map((label, index) => {
        const isCurrent = index === current;
        const canOpen = index <= reachable && !isCurrent;
        return (
          <li key={label} className="min-w-0">
            <button
              type="button"
              disabled={!canOpen}
              aria-current={isCurrent ? "step" : undefined}
              onClick={() => onSelect(index)}
              className={cn(
                "flex w-full flex-col items-center gap-1 rounded-lg px-1 py-2 text-center text-xs sm:flex-row sm:justify-center sm:gap-2 sm:text-sm",
                canOpen && "hover:bg-accent",
                isCurrent
                  ? "font-semibold text-primary"
                  : "text-muted-foreground",
              )}
            >
              <span
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-full border text-xs",
                  isCurrent &&
                    "border-primary bg-primary text-primary-foreground",
                  !isCurrent &&
                    index < current &&
                    "border-primary text-primary",
                )}
              >
                {index + 1}
              </span>
              <span className="min-w-0 break-words">{label}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
