"use client";

import { useState } from "react";

import BulkDialogActions from "@/app/components/products/bulk/bulk-dialog-actions";
import BulkDialogShell from "@/app/components/products/bulk/bulk-dialog-shell";
import { useBulkAction } from "@/app/components/products/bulk/use-bulk-action";
import { Button } from "@/app/components/ui/button";
import { Label } from "@/app/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/app/components/ui/select";
import { bulkUpdateProductCollection } from "@/app/lib/products/bulk-actions";
import type {
  CollectionOption,
  ProductListRow,
} from "@/app/lib/products/bulk-edit";

type Mode = "add" | "remove";

const MODES: { value: Mode; label: string }[] = [
  { value: "add", label: "Agregar a" },
  { value: "remove", label: "Quitar de" },
];

type BulkCollectionDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Tiendita products only; the bar does not open this otherwise. */
  selected: ProductListRow[];
  collections: CollectionOption[];
  onDone: () => void;
};

export default function BulkCollectionDialog({
  open,
  onOpenChange,
  selected,
  collections,
  onDone,
}: BulkCollectionDialogProps) {
  const [mode, setMode] = useState<Mode>("add");
  const [value, setValue] = useState("");
  const { pending, run } = useBulkAction(() => {
    onOpenChange(false);
    onDone();
  });

  const count = selected.length;
  const collectionId = value === "" ? null : Number(value);
  const members =
    collectionId === null
      ? 0
      : selected.filter((row) => row.collectionIds.includes(collectionId))
          .length;
  const affected = mode === "add" ? count - members : members;

  return (
    <BulkDialogShell
      open={open}
      onOpenChange={onOpenChange}
      title="Colección"
      description={`Agregá o quitá ${count === 1 ? "el producto seleccionado" : `los ${count} productos seleccionados`} de una colección. Las demás colecciones de cada producto no cambian.`}
    >
      <div role="group" aria-label="Qué hacer" className="flex flex-wrap gap-2">
        {MODES.map((option) => (
          <Button
            key={option.value}
            type="button"
            size="sm"
            variant={mode === option.value ? "default" : "outline"}
            aria-pressed={mode === option.value}
            onClick={() => setMode(option.value)}
          >
            {option.label}
          </Button>
        ))}
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="bulk-collection">Colección</Label>
        <Select
          value={value}
          onValueChange={setValue}
          disabled={collections.length === 0}
        >
          <SelectTrigger id="bulk-collection">
            <SelectValue placeholder="Elegí una colección" />
          </SelectTrigger>
          <SelectContent>
            {collections.map((collection) => (
              <SelectItem key={collection.id} value={String(collection.id)}>
                {collection.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-sm text-muted-foreground">
          {collections.length === 0
            ? "Todavía no hay colecciones. Creá una desde Colecciones."
            : collectionId === null
              ? "Elegí la colección para ver cuántos productos cambian."
              : affected === 0
                ? mode === "add"
                  ? "Todos los seleccionados ya están en esa colección."
                  : "Ninguno de los seleccionados está en esa colección."
                : mode === "add"
                  ? `${affected === 1 ? "Se agrega 1 producto" : `Se agregan ${affected} productos`}${members > 0 ? `; ${members} ya ${members === 1 ? "estaba" : "estaban"}` : ""}.`
                  : `${affected === 1 ? "Se quita 1 producto" : `Se quitan ${affected} productos`}.`}
        </p>
      </div>
      <BulkDialogActions
        onCancel={() => onOpenChange(false)}
        onConfirm={() =>
          run(
            () =>
              bulkUpdateProductCollection({
                ids: selected.map((row) => row.id),
                collectionId: collectionId ?? 0,
                mode,
              }),
            "No se pudo actualizar la colección.",
          )
        }
        confirmLabel={
          mode === "add" ? "Agregar a la colección" : "Quitar de la colección"
        }
        pending={pending}
        disabled={collectionId === null || affected === 0}
      />
    </BulkDialogShell>
  );
}
