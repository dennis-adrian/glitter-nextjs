import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";

import ProductImportWizard from "@/app/components/products/import/product-import-wizard";
import { fetchProductCategories } from "@/app/lib/product_categories/queries";
import { getCurrentUserProfile } from "@/app/lib/users/helpers";

export const metadata: Metadata = { title: "Importar productos" };

export default async function ImportProductsPage() {
  const profile = await getCurrentUserProfile();
  if (profile?.role !== "admin") redirect("/dashboard/store/products");

  const categories = await fetchProductCategories();

  return (
    <div className="max-w-5xl space-y-6">
      <div className="space-y-2">
        <Link
          href="/dashboard/store/products"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-4" aria-hidden />
          Volver a productos
        </Link>
        <h2 className="text-xl font-semibold" data-installed-title="">
          Importar productos
        </h2>
        <p className="text-sm text-muted-foreground">
          Creá muchos productos de una vez desde una planilla, con o sin fotos.
        </p>
      </div>
      <ProductImportWizard categories={categories} />
    </div>
  );
}
