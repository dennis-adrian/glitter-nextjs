"use client";

import type { ReactNode } from "react";

import {
  DrawerDialog,
  DrawerDialogContent,
  DrawerDialogDescription,
  DrawerDialogHeader,
  DrawerDialogTitle,
} from "@/app/components/ui/drawer-dialog";
import { useMediaQuery } from "@/app/hooks/use-media-query";

type BulkDialogShellProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  children: ReactNode;
};

/** A drawer on phones and a dialog on desktop, for one bulk action's form. */
export default function BulkDialogShell({
  open,
  onOpenChange,
  title,
  description,
  children,
}: BulkDialogShellProps) {
  const isDesktop = useMediaQuery("(min-width: 768px)");

  return (
    <DrawerDialog isDesktop={isDesktop} open={open} onOpenChange={onOpenChange}>
      <DrawerDialogContent isDesktop={isDesktop} className="sm:max-w-md">
        <DrawerDialogHeader isDesktop={isDesktop}>
          <DrawerDialogTitle isDesktop={isDesktop}>{title}</DrawerDialogTitle>
          <DrawerDialogDescription isDesktop={isDesktop}>
            {description}
          </DrawerDialogDescription>
        </DrawerDialogHeader>
        {/* The dialog carries its own padding; the drawer does not. */}
        <div className="flex min-w-0 flex-col gap-4 overflow-y-auto px-4 pb-6 md:px-0 md:pb-0">
          {children}
        </div>
      </DrawerDialogContent>
    </DrawerDialog>
  );
}
