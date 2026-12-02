"use client";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/app/components/ui/alert-dialog";

type SheetLeaveDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  changeCount: number;
  /** Leaving the sheet, or staying on it with the changes thrown away. */
  intent: "leave" | "discard";
  onConfirm: () => void;
};

export default function SheetLeaveDialog({
  open,
  onOpenChange,
  changeCount,
  intent,
  onConfirm,
}: SheetLeaveDialogProps) {
  const changes =
    changeCount === 1
      ? "1 cambio sin guardar"
      : `${changeCount} cambios sin guardar`;

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {intent === "leave"
              ? "¿Salir sin guardar?"
              : "¿Descartar los cambios?"}
          </AlertDialogTitle>
          <AlertDialogDescription>
            Tenés {changes}.{" "}
            {intent === "leave"
              ? "Si salís ahora, se pierden."
              : "Las celdas vuelven a lo que está guardado."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Seguir editando</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>
            {intent === "leave" ? "Salir sin guardar" : "Descartar"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
