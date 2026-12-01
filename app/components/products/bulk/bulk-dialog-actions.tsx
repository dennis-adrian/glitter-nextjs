"use client";

import type { ReactNode } from "react";

import { Button } from "@/app/components/ui/button";

type BulkDialogActionsProps = {
  onCancel: () => void;
  onConfirm: () => void;
  confirmLabel: string;
  pending: boolean;
  disabled?: boolean;
  destructive?: boolean;
  /** A secondary action, such as removing what the dialog would set. */
  extra?: ReactNode;
};

export default function BulkDialogActions({
  onCancel,
  onConfirm,
  confirmLabel,
  pending,
  disabled = false,
  destructive = false,
  extra,
}: BulkDialogActionsProps) {
  return (
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
      {extra && <div className="sm:mr-auto">{extra}</div>}
      <Button
        type="button"
        variant="outline"
        onClick={onCancel}
        disabled={pending}
      >
        Cancelar
      </Button>
      <Button
        type="button"
        wrap
        variant={destructive ? "destructive" : "default"}
        onClick={onConfirm}
        disabled={pending || disabled}
      >
        {pending ? "Guardando…" : confirmLabel}
      </Button>
    </div>
  );
}
