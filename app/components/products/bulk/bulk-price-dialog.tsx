"use client";

import { useState } from "react";

import BulkDialogActions from "@/app/components/products/bulk/bulk-dialog-actions";
import BulkDialogShell from "@/app/components/products/bulk/bulk-dialog-shell";
import { useBulkAction } from "@/app/components/products/bulk/use-bulk-action";
import { Input } from "@/app/components/ui/input";
import { Label } from "@/app/components/ui/label";
import { bulkSetProductPrice } from "@/app/lib/products/bulk-actions";
import {
  discountProblem,
  parseSheetNumber,
  type ProductListRow,
} from "@/app/lib/products/bulk-edit";

type BulkPriceDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selected: ProductListRow[];
  onDone: () => void;
};

export default function BulkPriceDialog({
  open,
  onOpenChange,
  selected,
  onDone,
}: BulkPriceDialogProps) {
  const [value, setValue] = useState("");
  const { pending, run } = useBulkAction(() => {
    onOpenChange(false);
    onDone();
  });

  const price = parseSheetNumber(value);
  const count = selected.length;
  const withVariantPrices = selected.filter((row) =>
    row.variants?.some((variant) => variant.price != null),
  ).length;
  // The discount a product already has must still leave it above Bs0.
  const blocked =
    price == null
      ? []
      : selected.filter((row) =>
          discountProblem(price, row.discount ?? 0, row.discountUnit),
        );
  const error =
    value.trim() === ""
      ? null
      : price == null || price < 0
        ? "Escribí un precio válido, por ejemplo 120 o 49,50."
        : blocked.length > 0
          ? `Con ese precio, el descuento de "${blocked[0].name}"${blocked.length > 1 ? ` y ${blocked.length - 1} más` : ""} lo dejaría en Bs0. Quitá o cambiá ese descuento primero.`
          : null;

  return (
    <BulkDialogShell
      open={open}
      onOpenChange={onOpenChange}
      title="Cambiar precio"
      description={`Un mismo precio para ${count === 1 ? "el producto seleccionado" : `los ${count} productos seleccionados`}.`}
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor="bulk-price">Precio nuevo (Bs)</Label>
        <Input
          id="bulk-price"
          inputMode="decimal"
          autoComplete="off"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby="bulk-price-help"
        />
        <p
          id="bulk-price-help"
          className={
            error ? "text-sm text-destructive" : "text-sm text-muted-foreground"
          }
        >
          {error ??
            (withVariantPrices > 0
              ? `${withVariantPrices === 1 ? "1 producto tiene" : `${withVariantPrices} productos tienen`} variantes con precio propio: esas variantes conservan el suyo.`
              : "Los descuentos que ya tengan se siguen aplicando sobre el precio nuevo.")}
        </p>
      </div>
      <BulkDialogActions
        onCancel={() => onOpenChange(false)}
        onConfirm={() =>
          run(
            () =>
              bulkSetProductPrice({
                ids: selected.map((row) => row.id),
                price: price ?? Number.NaN,
              }),
            "No se pudo cambiar el precio.",
          )
        }
        confirmLabel={`Aplicar a ${count === 1 ? "1 producto" : `${count} productos`}`}
        pending={pending}
        disabled={price == null || error !== null}
      />
    </BulkDialogShell>
  );
}
