"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button, buttonVariants } from "@/app/components/ui/button";
import { toastActionError } from "@/app/lib/errors/action-error";
import { removeCampaignProduct } from "@/app/lib/store_campaigns/actions";

type CampaignProductsProps = {
  campaignId: number;
  products: {
    id: number;
    name: string;
    onSale: boolean;
    hidden: boolean;
    /** Tiendita's campaigns do not show Insumos products. */
    movedToSupplies: boolean;
  }[];
};

/** The products of a campaign, with a way out for each. */
export default function CampaignProducts({
  campaignId,
  products,
}: CampaignProductsProps) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<number | null>(null);

  async function remove(productId: number) {
    setPendingId(productId);
    try {
      const result = await removeCampaignProduct(campaignId, productId);
      if (!result.success) {
        toast.error(result.message);
        return;
      }
      toast.success(result.message);
      router.refresh();
    } catch (error) {
      toastActionError(error, "No se pudo quitar el producto.");
    } finally {
      setPendingId(null);
    }
  }

  return (
    <section className="max-w-2xl space-y-3 rounded-xl border bg-card p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold">
            Productos{products.length > 0 ? ` (${products.length})` : ""}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Se agregan desde Productos: elegí varios y usá la acción Campaña. El
            descuento se pone aparte, con la acción Descuento.
          </p>
        </div>
        <Link
          href="/dashboard/store/products?category=merch"
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          Ir a Productos
        </Link>
      </div>
      {products.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
          Todavía no tiene productos. Sin productos, su página en la tienda
          queda vacía.
        </p>
      ) : (
        <ul className="divide-y">
          {products.map((product) => (
            <li
              key={product.id}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2"
            >
              <div className="min-w-0 flex-1 basis-48">
                <p className="break-words text-sm font-medium">
                  {product.name}
                </p>
                {product.movedToSupplies && (
                  <p className="text-xs text-muted-foreground">
                    Ahora es de Insumos: no aparece en la campaña
                  </p>
                )}
                {product.hidden && (
                  <p className="text-xs text-muted-foreground">
                    Oculto en la tienda: no aparece en la campaña
                  </p>
                )}
                {!product.onSale && (
                  <p className="text-xs text-muted-foreground">
                    Sin descuento durante la campaña
                  </p>
                )}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={pendingId !== null}
                aria-label={`Quitar ${product.name} de la campaña`}
                onClick={() => remove(product.id)}
              >
                Quitar
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
