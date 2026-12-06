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

/**
 * "Are you sure?" for a change the server returned warnings for: each
 * warning on its own line, and the same request sent again, confirmed, on
 * "yes". Nothing was saved before this opened.
 */
export default function MentorshipConfirmDialog({
  open,
  onOpenChange,
  title,
  warnings,
  children,
  confirmLabel,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  warnings: string[];
  /** Shown above the warnings. */
  children?: React.ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="max-h-[90dvh] overflow-y-auto">
        <AlertDialogHeader>
          <AlertDialogTitle className="break-words">{title}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="flex min-w-0 flex-col gap-2 text-left text-sm text-muted-foreground">
              {children}
              {warnings.length > 0 && (
                <ul className="flex list-disc flex-col gap-2 pl-5">
                  {warnings.map((warning) => (
                    <li key={warning} className="break-words">
                      {warning}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="gap-2">
          <AlertDialogCancel className="min-h-11 md:min-h-10">
            Cancelar
          </AlertDialogCancel>
          <AlertDialogAction
            className="h-auto min-h-11 whitespace-normal md:min-h-10"
            onClick={onConfirm}
          >
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
