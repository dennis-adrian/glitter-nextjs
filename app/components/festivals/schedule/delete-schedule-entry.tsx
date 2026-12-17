"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/app/components/ui/alert-dialog";
import { Button } from "@/app/components/ui/button";
import { toastActionError } from "@/app/lib/errors/action-error";
import { deleteScheduleEntry } from "@/app/lib/festival_schedule/actions";
import { SCHEDULE_COPY } from "@/app/lib/festival_schedule/definitions";

/** "Quitar", after a confirmation that names the entry. */
export default function DeleteScheduleEntry({
  festivalId,
  entryId,
  title,
}: {
  festivalId: number;
  entryId: number;
  title: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  function remove() {
    startTransition(async () => {
      try {
        const result = await deleteScheduleEntry({ festivalId, entryId });
        if (!result.success) {
          toast.error(result.message);
          return;
        }
        toast.success(result.message);
        setOpen(false);
        router.refresh();
      } catch (caught) {
        toastActionError(caught, SCHEDULE_COPY.genericError);
      }
    });
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && isPending) return;
        setOpen(next);
      }}
    >
      <AlertDialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-destructive hover:text-destructive"
          aria-label={`Quitar ${title}`}
        >
          Quitar
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="break-words">
            ¿Quitar “{title}” del cronograma?
          </AlertDialogTitle>
          <AlertDialogDescription>
            Deja de mostrarse en la página del festival.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>Cancelar</AlertDialogCancel>
          <Button
            type="button"
            variant="destructive"
            disabled={isPending}
            onClick={remove}
          >
            {isPending ? "Quitando..." : "Quitar"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
