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

type ShowcaseDiscardDialogProps = {
  open: boolean;
  onCancel: () => void;
  onDiscard: () => void;
};

/** Asked before leaving a grid whose order has not been saved. */
export default function ShowcaseDiscardDialog({
  open,
  onCancel,
  onDiscard,
}: ShowcaseDiscardDialogProps) {
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onCancel();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Tenés cambios sin guardar</AlertDialogTitle>
          <AlertDialogDescription>
            Si cambiás de lista ahora, el orden que armaste se pierde.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Seguir ordenando</AlertDialogCancel>
          <AlertDialogAction onClick={onDiscard}>
            Descartar cambios
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
