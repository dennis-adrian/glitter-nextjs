"use client";

import { useState } from "react";

import BulkDialogActions from "@/app/components/products/bulk/bulk-dialog-actions";
import BulkDialogShell from "@/app/components/products/bulk/bulk-dialog-shell";
import DiscountUnitToggle from "@/app/components/products/bulk/discount-unit-toggle";
import { useBulkAction } from "@/app/components/products/bulk/use-bulk-action";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { Label } from "@/app/components/ui/label";
import { formatMoney } from "@/app/lib/formatters";
import {
  bulkRemoveProductDiscount,
  bulkSetProductDiscount,
} from "@/app/lib/products/bulk-actions";
import {
  discountedPrice,
  discountProblem,
  parseSheetNumber,
  windowProblem,
  type DiscountUnit,
  type ProductListRow,
} from "@/app/lib/products/bulk-edit";

/** How many products the before/after preview spells out. */
const PREVIEW_ROWS = 3;

type BulkDiscountDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selected: ProductListRow[];
  onDone: () => void;
};

export default function BulkDiscountDialog({
  open,
  onOpenChange,
  selected,
  onDone,
}: BulkDiscountDialogProps) {
  const [value, setValue] = useState("");
  const [unit, setUnit] = useState<DiscountUnit>("percentage");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const { pending, run } = useBulkAction(() => {
    onOpenChange(false);
    onDone();
  });

  const ids = selected.map((row) => row.id);
  const count = selected.length;
  const countLabel = count === 1 ? "1 producto" : `${count} productos`;
  const discount = parseSheetNumber(value);
  const hasValue = discount != null && discount > 0;
  const blocked = hasValue
    ? selected.filter((row) => discountProblem(row.price, discount, unit))
    : [];
  const windowError = windowProblem(startsAt, endsAt);
  const valueError =
    value.trim() === ""
      ? null
      : !hasValue
        ? "Escribí un descuento mayor a 0."
        : blocked.length > 0
          ? `Ese descuento dejaría en Bs0 a "${blocked[0].name}"${blocked.length > 1 ? ` y ${blocked.length - 1} más` : ""}. Bajalo o quitá esos productos de la selección.`
          : null;
  const withDiscount = selected.filter((row) => (row.discount ?? 0) > 0).length;
  const preview = selected.slice(0, PREVIEW_ROWS);

  return (
    <BulkDialogShell
      open={open}
      onOpenChange={onOpenChange}
      title="Aplicar descuento"
      description={`A ${count === 1 ? "el producto seleccionado" : `los ${count} productos seleccionados`}. Reemplaza el descuento que ya tengan.`}
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor="bulk-discount">Descuento</Label>
        <div className="flex items-center gap-2">
          <Input
            id="bulk-discount"
            inputMode="decimal"
            autoComplete="off"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            aria-invalid={valueError ? true : undefined}
            aria-describedby={valueError ? "bulk-discount-error" : undefined}
            className="min-w-0"
          />
          <DiscountUnitToggle value={unit} onChange={setUnit} />
        </div>
        {valueError && (
          <p id="bulk-discount-error" className="text-sm text-destructive">
            {valueError}
          </p>
        )}
      </div>

      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">
          Vigencia (opcional)
        </legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-1.5">
            <Label
              htmlFor="bulk-discount-start"
              className="text-muted-foreground"
            >
              Empieza
            </Label>
            <Input
              id="bulk-discount-start"
              type="datetime-local"
              value={startsAt}
              onChange={(event) => setStartsAt(event.target.value)}
              className="min-w-0"
            />
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <Label
              htmlFor="bulk-discount-end"
              className="text-muted-foreground"
            >
              Termina
            </Label>
            <Input
              id="bulk-discount-end"
              type="datetime-local"
              value={endsAt}
              onChange={(event) => setEndsAt(event.target.value)}
              aria-invalid={windowError ? true : undefined}
              className="min-w-0"
            />
          </div>
        </div>
        <p
          className={
            windowError
              ? "text-sm text-destructive"
              : "text-sm text-muted-foreground"
          }
        >
          {windowError ??
            "Hora de Bolivia. Al terminar, los precios vuelven solos. Sin fechas, el descuento queda hasta que lo quités."}
        </p>
      </fieldset>

      <div className="rounded-md border bg-muted/40 p-3">
        <p className="mb-2 text-sm font-medium">Así quedan</p>
        <ul className="flex flex-col gap-1.5 text-sm">
          {preview.map((row) => {
            const problem = hasValue
              ? discountProblem(row.price, discount, unit)
              : null;
            return (
              <li
                key={row.id}
                className="flex flex-wrap items-baseline justify-between gap-x-3"
              >
                <span className="min-w-0 break-words">{row.name}</span>
                <span className="tabular-nums">
                  {hasValue && !problem ? (
                    <>
                      <s className="text-muted-foreground">
                        {formatMoney(row.price)}
                      </s>{" "}
                      <span className="font-semibold">
                        {formatMoney(
                          discountedPrice(row.price, discount, unit),
                        )}
                      </span>
                    </>
                  ) : problem ? (
                    <span className="text-destructive">
                      {formatMoney(row.price)}: quedaría en Bs0
                    </span>
                  ) : (
                    formatMoney(row.price)
                  )}
                </span>
              </li>
            );
          })}
        </ul>
        {count > preview.length && (
          <p className="mt-2 text-sm text-muted-foreground">
            y {count - preview.length} más de la selección.
          </p>
        )}
      </div>

      <BulkDialogActions
        onCancel={() => onOpenChange(false)}
        onConfirm={() =>
          run(
            () =>
              bulkSetProductDiscount({
                ids,
                discount: discount ?? 0,
                discountUnit: unit,
                startsAt,
                endsAt,
              }),
            "No se pudo aplicar el descuento.",
          )
        }
        confirmLabel={`Aplicar a ${countLabel}`}
        pending={pending}
        disabled={!hasValue || valueError !== null || windowError !== null}
        extra={
          <div className="flex flex-col gap-1">
            <Button
              type="button"
              variant="ghost"
              wrap
              className="text-destructive hover:text-destructive"
              disabled={pending || withDiscount === 0}
              onClick={() =>
                run(
                  () => bulkRemoveProductDiscount({ ids }),
                  "No se pudo quitar el descuento.",
                )
              }
            >
              Quitar el descuento de {countLabel}
            </Button>
            {withDiscount === 0 && (
              <p className="text-xs text-muted-foreground">
                Ninguno de los seleccionados tiene descuento.
              </p>
            )}
          </div>
        }
      />
    </BulkDialogShell>
  );
}
