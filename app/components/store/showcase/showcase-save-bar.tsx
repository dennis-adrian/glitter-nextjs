"use client";

import { Button } from "@/app/components/ui/button";

type ShowcaseSaveBarProps = {
  dirty: boolean;
  saving: boolean;
  /** Why saving is off even with changes on screen. */
  blockedReason?: string;
  onSave: () => void;
  onReset: () => void;
};

export default function ShowcaseSaveBar({
  dirty,
  saving,
  blockedReason,
  onSave,
  onReset,
}: ShowcaseSaveBarProps) {
  const status = blockedReason
    ? blockedReason
    : dirty
      ? "Tenés cambios sin guardar."
      : "No hay cambios para guardar.";

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <p className="min-w-0 text-sm text-muted-foreground">{status}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={!dirty || saving}
          onClick={onReset}
        >
          Deshacer cambios
        </Button>
        <Button
          type="button"
          disabled={!dirty || saving || !!blockedReason}
          onClick={onSave}
        >
          {saving ? "Guardando…" : "Guardar orden"}
        </Button>
      </div>
    </div>
  );
}
