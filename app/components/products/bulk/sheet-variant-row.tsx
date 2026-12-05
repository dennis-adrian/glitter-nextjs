"use client";

import { CornerDownRightIcon } from "lucide-react";
import { memo } from "react";

import SheetCell from "@/app/components/products/bulk/sheet-cell";
import SheetTextInput from "@/app/components/products/bulk/sheet-text-input";
import { TableCell, TableRow } from "@/app/components/ui/table";
import { formatMoney } from "@/app/lib/formatters";
import {
  parseSheetNumber,
  SHEET_COLUMNS,
  sheetCellKey,
  type DiscountUnit,
  type SheetVariant,
  type VariantDraft,
} from "@/app/lib/products/bulk-edit";
import { priceWithDiscount } from "@/app/lib/products/discounted-price";

type SheetVariantRowProps = {
  variant: SheetVariant;
  productName: string;
  /** The product's price as it stands in the draft: what an empty cell inherits. */
  productPrice: string;
  /** The product's discount as it stands in the draft; it applies here too. */
  productDiscount: string;
  productDiscountUnit: DiscountUnit;
  row: number;
  draft: VariantDraft;
  baseline: VariantDraft;
  errors: ReadonlyMap<string, string>;
  onChange: (variantId: number, patch: Partial<VariantDraft>) => void;
};

function differs(a: string, b: string) {
  const left = parseSheetNumber(a);
  const right = parseSheetNumber(b);
  return left === undefined || right === undefined
    ? a.trim() !== b.trim()
    : left !== right;
}

/** A variant under its product: only its price and its stock can be edited. */
function SheetVariantRow({
  variant,
  productName,
  productPrice,
  productDiscount,
  productDiscountUnit,
  row,
  draft,
  baseline,
  errors,
  onChange,
}: SheetVariantRowProps) {
  const priceKey = sheetCellKey({
    kind: "variant",
    id: variant.id,
    field: "price",
  });
  const stockKey = sheetCellKey({
    kind: "variant",
    id: variant.id,
    field: "stock",
  });
  const inherited = parseSheetNumber(productPrice);
  const inherits = draft.price.trim() === "";
  const inheritLabel =
    inherited == null ? "Hereda el precio" : `Hereda ${formatMoney(inherited)}`;
  const label = `${productName}, ${variant.label}`;
  // What this variant sells for with the product's discount: off its own
  // price when it has one, off the inherited one otherwise.
  const ownPrice = parseSheetNumber(draft.price);
  const basePrice = inherits ? inherited : ownPrice;
  const discount = parseSheetNumber(productDiscount);
  const finalPrice =
    basePrice == null || discount == null
      ? null
      : priceWithDiscount(basePrice, discount, productDiscountUnit);
  // An amount that is not below a variant's own price is not taken off it.
  // Judged on what was typed, as the charge is: a rounded final price of 0
  // would also flag a 100% discount, which is not skipped.
  const discountSkipped =
    !inherits &&
    productDiscountUnit === "amount" &&
    ownPrice != null &&
    discount != null &&
    discount > 0 &&
    discount >= ownPrice;

  return (
    <TableRow className="bg-muted/30">
      <TableCell
        scope="row"
        className="sticky left-0 z-10 w-36 min-w-36 max-w-36 border-r bg-muted p-2 pl-3 align-top sm:w-64 sm:min-w-64 sm:max-w-64 sm:pl-6"
      >
        <span className="flex items-start gap-1.5 text-sm text-muted-foreground">
          <CornerDownRightIcon
            aria-hidden="true"
            className="mt-0.5 h-3.5 w-3.5 shrink-0"
          />
          <span className="min-w-0 break-words">{variant.label}</span>
        </span>
      </TableCell>

      <SheetCell />

      <SheetCell
        changed={differs(baseline.price, draft.price)}
        error={errors.get(priceKey)}
      >
        <SheetTextInput
          row={row}
          column={SHEET_COLUMNS.indexOf("price")}
          cellKey={priceKey}
          aria-label={`Precio propio de ${label}. Vacío hereda el del producto`}
          aria-describedby={inherits ? `${priceKey}-inherits` : undefined}
          value={draft.price}
          invalid={errors.has(priceKey)}
          onValueChange={(price) => onChange(variant.id, { price })}
          className="w-24"
        />
        {inherits && (
          <p
            id={`${priceKey}-inherits`}
            className="mt-1 w-24 whitespace-normal text-xs text-muted-foreground"
          >
            {inheritLabel}
          </p>
        )}
        {discountSkipped ? (
          <p className="mt-1 w-24 whitespace-normal text-xs text-destructive">
            El descuento no le aplica: no es menor que su precio.
          </p>
        ) : (
          finalPrice != null && (
            <p className="mt-1 whitespace-nowrap text-xs text-muted-foreground tabular-nums">
              Queda en{" "}
              <span className="font-semibold text-foreground">
                {formatMoney(finalPrice)}
              </span>
            </p>
          )
        )}
      </SheetCell>

      <SheetCell />
      <SheetCell />

      <SheetCell
        changed={differs(baseline.stock, draft.stock)}
        error={errors.get(stockKey)}
      >
        <SheetTextInput
          row={row}
          column={SHEET_COLUMNS.indexOf("stock")}
          cellKey={stockKey}
          inputMode="numeric"
          aria-label={`Stock de ${label}`}
          value={draft.stock}
          invalid={errors.has(stockKey)}
          onValueChange={(stock) => onChange(variant.id, { stock })}
          className="w-20"
        />
      </SheetCell>

      {/* Status, availability date, featured and collections are the product's. */}
      <SheetCell />
      <SheetCell />
      <SheetCell />
      <SheetCell />
    </TableRow>
  );
}

export default memo(SheetVariantRow);
