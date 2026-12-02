"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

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
import { deleteProductCategory } from "@/app/lib/product_categories/actions";
import type { ProductCategoryWithCount } from "@/app/lib/product_categories/definitions";
import { toast } from "sonner";

export default function DeleteProductCategoryButton({
  category,
}: {
  category: ProductCategoryWithCount;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const products =
    category.productCount === 1
      ? "1 producto queda"
      : `${category.productCount} productos quedan`;

  async function remove() {
    setPending(true);
    try {
      const result = await deleteProductCategory(category.id);
      if (!result.success) {
        toast.error(result.message);
        return;
      }
      toast.success(result.message);
      router.push("/dashboard/store/categories");
      router.refresh();
    } catch (error) {
      toastActionError(error, "No se pudo eliminar la categoría.");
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
            ¿Eliminar {category.name}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            {category.productCount > 0
              ? `${products} sin categoría. Siguen en la tienda y no se borran.`
              : "No tiene productos."}{" "}
            Su página en la tienda deja de existir.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction onClick={remove}>
            Eliminar categoría
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
