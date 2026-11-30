"use client";

import BulkDialogActions from "@/app/components/products/bulk/bulk-dialog-actions";
import BulkDialogShell from "@/app/components/products/bulk/bulk-dialog-shell";
import { useBulkAction } from "@/app/components/products/bulk/use-bulk-action";
import { bulkDeleteProducts } from "@/app/lib/products/actions";
import type { ProductListRow } from "@/app/lib/products/bulk-edit";

type BulkDeleteDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selected: ProductListRow[];
  onDone: () => void;
};

export default function BulkDeleteDialog({
  open,
  onOpenChange,
  selected,
  onDone,
}: BulkDeleteDialogProps) {
  const { pending, run } = useBulkAction(() => {
    onOpenChange(false);
    onDone();
  });
  const count = selected.length;
  const names = selected.slice(0, 3).map((row) => row.name);

  return (
    <BulkDialogShell
      open={open}
      onOpenChange={onOpenChange}
      title={
        count === 1 ? "Eliminar 1 producto" : `Eliminar ${count} productos`
      }
      description="No se puede deshacer. Si solo querés sacarlos de la tienda, ocultalos."
    >
      <p className="break-words text-sm">
        {names.join(", ")}
        {count > names.length ? ` y ${count - names.length} más` : ""}.
      </p>
      <BulkDialogActions
        onCancel={() => onOpenChange(false)}
        onConfirm={() =>
          run(
            () => bulkDeleteProducts(selected.map((row) => row.id)),
            "No se pudo eliminar los productos.",
          )
        }
        confirmLabel={
          count === 1 ? "Eliminar producto" : `Eliminar ${count} productos`
        }
        pending={pending}
        destructive
      />
    </BulkDialogShell>
  );
}
