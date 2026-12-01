"use client";

import { useState } from "react";

import BulkDialogActions from "@/app/components/products/bulk/bulk-dialog-actions";
import BulkDialogShell from "@/app/components/products/bulk/bulk-dialog-shell";
import { useBulkAction } from "@/app/components/products/bulk/use-bulk-action";
import { Label } from "@/app/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/app/components/ui/select";
import { bulkSetProductCategory } from "@/app/lib/products/bulk-actions";
import {
  NO_PRODUCT_CATEGORY,
  type ProductListRow,
  type SheetCategoryOption,
} from "@/app/lib/products/bulk-edit";
import { getStoreCategoryBadgeLabel } from "@/app/lib/store/category";

type BulkCategoryDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** All of one store section; the bar does not open this otherwise. */
  selected: ProductListRow[];
  categories: SheetCategoryOption[];
  onDone: () => void;
};

export default function BulkCategoryDialog({
  open,
  onOpenChange,
  selected,
  categories,
  onDone,
}: BulkCategoryDialogProps) {
  const [value, setValue] = useState("");
  const { pending, run } = useBulkAction(() => {
    onOpenChange(false);
    onDone();
  });

  const count = selected.length;
  const section = selected[0]?.storeCategory ?? "merch";
  const options = categories.filter(
    (category) => category.storeCategory === section,
  );

  return (
    <BulkDialogShell
      open={open}
      onOpenChange={onOpenChange}
      title="Cambiar categoría"
      description={`Para ${count === 1 ? "el producto seleccionado" : `los ${count} productos seleccionados`}, de ${getStoreCategoryBadgeLabel(section)}. Cada producto tiene una sola categoría.`}
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor="bulk-category">Categoría</Label>
        <Select value={value} onValueChange={setValue}>
          <SelectTrigger id="bulk-category">
            <SelectValue placeholder="Elegí una categoría" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_PRODUCT_CATEGORY}>Sin categoría</SelectItem>
            {options.map((category) => (
              <SelectItem key={category.id} value={String(category.id)}>
                {category.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {options.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Todavía no hay categorías en {getStoreCategoryBadgeLabel(section)}.
            Solo podés dejar los productos sin categoría.
          </p>
        )}
      </div>
      <BulkDialogActions
        onCancel={() => onOpenChange(false)}
        onConfirm={() =>
          run(
            () =>
              bulkSetProductCategory({
                ids: selected.map((row) => row.id),
                productCategoryId:
                  value === NO_PRODUCT_CATEGORY ? null : Number(value),
              }),
            "No se pudo cambiar la categoría.",
          )
        }
        confirmLabel={`Aplicar a ${count === 1 ? "1 producto" : `${count} productos`}`}
        pending={pending}
        disabled={value === ""}
      />
    </BulkDialogShell>
  );
}
