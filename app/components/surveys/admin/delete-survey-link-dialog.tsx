"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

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
import { buttonVariants } from "@/app/components/ui/button";
import { toastActionError } from "@/app/lib/errors/action-error";
import { deleteSurveyLink } from "@/app/lib/surveys/actions";
import { surveyPath } from "@/app/lib/surveys/destinations";

type Props = {
  /** The stored link to delete, or null while the dialog is closed. */
  link: { id: number; slug: string } | null;
  /** Whether the code's own list has this slug, which then takes over. */
  hasBuiltin: boolean;
  onClose: () => void;
};

export function deleteSurveyLinkText(slug: string, hasBuiltin: boolean) {
  return hasBuiltin
    ? `${surveyPath(slug)} vuelve a llevar al formulario que viene incluido en el sitio.`
    : `Quien abra ${surveyPath(slug)}, también desde un correo ya enviado, va a llegar al inicio del sitio.`;
}

export default function DeleteSurveyLinkDialog({
  link,
  hasBuiltin,
  onClose,
}: Props) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);

  async function confirm() {
    if (!link) return;
    setDeleting(true);
    try {
      const result = await deleteSurveyLink({ id: link.id });
      if (result.success) toast.success(result.message);
      else toast.error(result.message);
      onClose();
      router.refresh();
    } catch (error) {
      toastActionError(error, "No pudimos eliminarlo. Probá de nuevo.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <AlertDialog
      open={link !== null}
      onOpenChange={(next) => !next && !deleting && onClose()}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Eliminar este enlace?</AlertDialogTitle>
          <AlertDialogDescription className="wrap-anywhere">
            {link ? deleteSurveyLinkText(link.slug, hasBuiltin) : null}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            className={buttonVariants({ variant: "destructive" })}
            disabled={deleting}
            onClick={(event) => {
              event.preventDefault();
              void confirm();
            }}
          >
            {deleting ? "Eliminando…" : "Eliminar"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
