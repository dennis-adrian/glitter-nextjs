"use client";

import type { KeyboardEvent } from "react";

import { nextSheetCell, SHEET_COLUMNS } from "@/app/lib/products/bulk-edit";

const STEPS: Record<string, { row: number; column: number }> = {
  ArrowUp: { row: -1, column: 0 },
  ArrowDown: { row: 1, column: 0 },
  ArrowLeft: { row: 0, column: -1 },
  ArrowRight: { row: 0, column: 1 },
  Enter: { row: 1, column: 0 },
};

function cellAt(container: HTMLElement, row: number, column: number) {
  return container.querySelector<HTMLElement>(
    `[data-sheet-row="${row}"][data-sheet-column="${column}"]:not(:disabled)`,
  );
}

/**
 * Arrow keys move between the sheet's cells, and Enter goes down a row from
 * a text cell, as in a spreadsheet. Tab needs nothing: the cells are already
 * in reading order. Attach as `onKeyDownCapture`, so an arrow moves off a
 * select instead of opening it.
 */
export function handleSheetKeyDown(
  event: KeyboardEvent<HTMLElement>,
  rowCount: number,
) {
  const step = STEPS[event.key];
  if (!step) return;
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;

  const target = event.target as HTMLElement;
  // Only from the cell's own control, never from inside an open popover.
  if (!target.matches("[data-sheet-row]")) return;
  const isInput = target instanceof HTMLInputElement;
  if (event.key === "Enter" && !isInput) return;
  if (!isInput && target.getAttribute("aria-expanded") === "true") return;
  if (isInput && step.column !== 0) {
    // Left and right belong to the caret until it reaches the edge.
    const { selectionStart, selectionEnd, value } = target;
    if (selectionStart !== selectionEnd) return;
    if (step.column < 0 && selectionStart !== 0) return;
    if (step.column > 0 && selectionStart !== value.length) return;
  }

  const container = event.currentTarget;
  const next = nextSheetCell(
    (row, column) => cellAt(container, row, column) !== null,
    { rows: rowCount, columns: SHEET_COLUMNS.length },
    {
      row: Number(target.dataset.sheetRow),
      column: Number(target.dataset.sheetColumn),
    },
    step,
  );
  if (!next) return;

  event.preventDefault();
  event.stopPropagation();
  const cell = cellAt(container, next.row, next.column)!;
  cell.focus();
  if (cell instanceof HTMLInputElement) cell.select();
}
