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
  AlertDialogTrigger,
} from "@/app/components/ui/alert-dialog";
import { Button } from "@/app/components/ui/button";
import { toastActionError } from "@/app/lib/errors/action-error";
import { deleteCampaign } from "@/app/lib/store_campaigns/actions";

export default function DeleteCampaignButton({
  campaign,
}: {
  campaign: { id: number; name: string };
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function remove() {
    setPending(true);
    try {
      const result = await deleteCampaign(campaign.id);
      if (!result.success) {
        toast.error(result.message);
        return;
      }
      toast.success(result.message);
      router.push("/dashboard/store/campaigns");
      router.refresh();
    } catch (error) {
      toastActionError(error, "No se pudo eliminar la campaña.");
    } finally {
      setPending(false);
    }
  }

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="destructive" disabled={pending}>
          Eliminar
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="break-words">
            ¿Eliminar {campaign.name}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            Se borran sus banners, su anuncio y su página en la tienda. Los
            productos siguen en la tienda con sus precios y descuentos: para
            quitar un descuento, hacelo desde Productos.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction onClick={remove}>
            Eliminar campaña
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
