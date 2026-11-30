"use client";

import { ChevronsDownIcon } from "lucide-react";
import { useState } from "react";

import DiscountUnitToggle from "@/app/components/products/bulk/discount-unit-toggle";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/app/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/app/components/ui/select";
import {
  FEATURED_OPTIONS,
  MIXED_SECTIONS_REASON,
  NO_PRODUCT_CATEGORY,
  parseAvailableDateInput,
  parseSheetNumber,
  PRODUCT_STATUS_OPTIONS,
  SHEET_FIELD_LABELS,
  windowProblem,
  type DiscountUnit,
  type ProductDraft,
  type ProductStatus,
  type SheetCategoryOption,
} from "@/app/lib/products/bulk-edit";

export type SheetFillField =
  | "category"
  | "price"
  | "discount"
  | "window"
  | "status"
  | "availableDate"
  | "featured";

type SheetColumnFillProps = {
  field: SheetFillField;
  productCount: number;
  /** Rows whose status in the sheet is presale: the only ones a date fills. */
  presaleCount: number;
  /** Categories every row can take; null when the rows mix both stores. */
  categories: SheetCategoryOption[] | null;
  onApply: (patch: Partial<ProductDraft>) => void;
};

/** "Apply this value to the whole column", from the column's header. */
export default function SheetColumnFill({
  field,
  productCount,
  presaleCount,
  categories,
  onApply,
}: SheetColumnFillProps) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [unit, setUnit] = useState<DiscountUnit>("percentage");
  const [choice, setChoice] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");

  const label = SHEET_FIELD_LABELS[field];
  const number = parseSheetNumber(text);
  const [date, setDate] = useState("");
  const targetCount = field === "availableDate" ? presaleCount : productCount;
  const targetRows =
    (targetCount === 1 ? "la fila" : `las ${targetCount} filas`) +
    (field === "availableDate" ? " en preventa" : "");
  const blocked =
    field === "category" && categories === null
      ? MIXED_SECTIONS_REASON
      : field === "availableDate" && presaleCount === 0
        ? "Ninguna fila está en preventa. Poné primero el estado en Preventa en las filas que la necesiten."
        : null;
  const problem = field === "window" ? windowProblem(startsAt, endsAt) : null;

  let patch: Partial<ProductDraft> | null = null;
  if (field === "price" && number != null && number >= 0)
    patch = { price: text.trim() };
  if (field === "discount" && number !== undefined && (number ?? 0) >= 0)
    patch = { discount: text.trim(), discountUnit: unit };
  if (field === "category" && !blocked && choice !== "")
    patch = {
      productCategoryId: choice === NO_PRODUCT_CATEGORY ? null : Number(choice),
    };
  if (field === "status" && choice !== "")
    patch = { status: choice as ProductStatus };
  if (field === "window" && !problem)
    patch = { discountStartsAt: startsAt, discountEndsAt: endsAt };
  if (field === "availableDate" && !blocked && parseAvailableDateInput(date))
    patch = { availableDate: date };
  if (field === "featured" && choice !== "")
    patch = { isFeatured: choice === "yes" };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Aplicar un valor a toda la columna ${label}`}
          className="h-8 w-8 shrink-0"
        >
          <ChevronsDownIcon aria-hidden="true" className="h-4 w-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="flex w-72 max-w-[calc(100vw-2rem)] flex-col gap-3 font-normal"
      >
        <p className="text-sm font-medium">
          {label}: un valor para {targetRows}
        </p>

        {(field === "price" || field === "discount") && (
          <div className="flex items-center gap-2">
            <Input
              inputMode="decimal"
              autoComplete="off"
              aria-label={
                field === "price" ? "Precio en bolivianos" : "Descuento"
              }
              placeholder={field === "discount" ? "0 lo quita" : undefined}
              value={text}
              onChange={(event) => setText(event.target.value)}
              className="min-w-0"
            />
            {field === "discount" && (
              <DiscountUnitToggle value={unit} onChange={setUnit} />
            )}
          </div>
        )}

        {field === "availableDate" && (
          <Input
            type="date"
            aria-label={label}
            value={date}
            disabled={Boolean(blocked)}
            onChange={(event) => setDate(event.target.value)}
          />
        )}

        {(field === "category" ||
          field === "status" ||
          field === "featured") && (
          <Select
            value={choice}
            onValueChange={setChoice}
            disabled={Boolean(blocked)}
          >
            <SelectTrigger aria-label={label}>
              <SelectValue placeholder="Elegí un valor" />
            </SelectTrigger>
            <SelectContent>
              {field === "category" ? (
                <>
                  <SelectItem value={NO_PRODUCT_CATEGORY}>
                    Sin categoría
                  </SelectItem>
                  {(categories ?? []).map((category) => (
                    <SelectItem key={category.id} value={String(category.id)}>
                      {category.name}
                    </SelectItem>
                  ))}
                </>
              ) : field === "featured" ? (
                FEATURED_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))
              ) : (
                PRODUCT_STATUS_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))
              )}
            </SelectContent>
          </Select>
        )}

        {field === "window" && (
          <div className="flex flex-col gap-2">
            <Input
              type="datetime-local"
              aria-label="Empieza"
              value={startsAt}
              onChange={(event) => setStartsAt(event.target.value)}
            />
            <Input
              type="datetime-local"
              aria-label="Termina"
              value={endsAt}
              aria-invalid={problem ? true : undefined}
              onChange={(event) => setEndsAt(event.target.value)}
            />
          </div>
        )}

        {(blocked ||
          problem ||
          field === "window" ||
          field === "availableDate") && (
          <p
            className={
              problem
                ? "text-xs text-destructive"
                : "text-xs text-muted-foreground"
            }
          >
            {blocked ??
              problem ??
              (field === "availableDate"
                ? "Las filas que no están en preventa quedan como están."
                : null) ??
              "Primero empieza, después termina. Vacías, quitan las fechas de toda la columna."}
          </p>
        )}

        <Button
          type="button"
          size="sm"
          wrap
          disabled={patch === null}
          onClick={() => {
            if (!patch) return;
            onApply(patch);
            setOpen(false);
          }}
        >
          Aplicar a {targetRows}
        </Button>
        <p className="text-xs text-muted-foreground">
          Queda como cambio sin guardar hasta que guardes.
        </p>
      </PopoverContent>
    </Popover>
  );
}
