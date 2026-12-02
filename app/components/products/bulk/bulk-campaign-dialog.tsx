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
import { bulkUpdateProductCampaign } from "@/app/lib/products/bulk-actions";
import type {
  CampaignOption,
  ProductListRow,
} from "@/app/lib/products/bulk-edit";

type Mode = "add" | "remove";

const MODES: { value: Mode; label: string }[] = [
  { value: "add", label: "Agregar a" },
  { value: "remove", label: "Quitar de" },
];

type BulkCampaignDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Tiendita products only; the bar does not open this otherwise. */
  selected: ProductListRow[];
  /** Campaigns that have not ended. */
  campaigns: CampaignOption[];
  onDone: () => void;
};

export default function BulkCampaignDialog({
  open,
  onOpenChange,
  selected,
  campaigns,
  onDone,
}: BulkCampaignDialogProps) {
  const [mode, setMode] = useState<Mode>("add");
  const [value, setValue] = useState("");
  const { pending, run } = useBulkAction(() => {
    onOpenChange(false);
    onDone();
  });

  const count = selected.length;
  const campaignId = value === "" ? null : Number(value);

  return (
    <BulkDialogShell
      open={open}
      onOpenChange={onOpenChange}
      title="Campaña"
      description={`Agregá o quitá ${count === 1 ? "el producto seleccionado" : `los ${count} productos seleccionados`} de una campaña. Sus precios y descuentos no cambian: el descuento se pone aparte.`}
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
        <Label htmlFor="bulk-campaign">Campaña</Label>
        <Select
          value={value}
          onValueChange={setValue}
          disabled={campaigns.length === 0}
        >
          {/* A campaign's name can run to 80 characters and nothing else in
              the dialog repeats it, so it wraps instead of being cut. */}
          <SelectTrigger
            id="bulk-campaign"
            className="h-auto min-h-10 text-left [&>span]:line-clamp-none [&>span]:min-w-0 [&>span]:break-words"
          >
            <SelectValue placeholder="Elegí una campaña" />
          </SelectTrigger>
          <SelectContent>
            {campaigns.map((campaign) => (
              <SelectItem
                key={campaign.id}
                value={String(campaign.id)}
                className="break-words"
              >
                {campaign.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {campaigns.length === 0 && (
          <p className="text-sm text-muted-foreground">
            No hay campañas en curso ni por empezar. Creá una desde Campañas.
          </p>
        )}
      </div>
      <BulkDialogActions
        onCancel={() => onOpenChange(false)}
        onConfirm={() =>
          run(
            () =>
              bulkUpdateProductCampaign({
                ids: selected.map((row) => row.id),
                campaignId: campaignId ?? 0,
                mode,
              }),
            "No se pudo actualizar la campaña.",
          )
        }
        confirmLabel={
          mode === "add" ? "Agregar a la campaña" : "Quitar de la campaña"
        }
        pending={pending}
        disabled={campaignId === null}
      />
    </BulkDialogShell>
  );
}
