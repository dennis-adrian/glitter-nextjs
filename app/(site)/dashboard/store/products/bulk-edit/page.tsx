import ProductSheet from "@/app/components/products/bulk/product-sheet";
import { Button } from "@/app/components/ui/button";
import {
  BULK_EDIT_IDS_PARAM,
  parseBulkEditIds,
} from "@/app/lib/products/bulk-edit";
import {
  fetchCollectionOptions,
  fetchSheetProducts,
} from "@/app/lib/products/bulk-queries";
import { fetchProductCategories } from "@/app/lib/product_categories/queries";
import { getCurrentUserProfile } from "@/app/lib/users/helpers";
import Link from "next/link";
import { notFound } from "next/navigation";

const PRODUCTS_HREF = "/dashboard/store/products";

export default async function BulkEditProductsPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [searchParams, profile] = await Promise.all([
    props.searchParams,
    getCurrentUserProfile(),
  ]);
  if (profile?.role !== "admin") notFound();

  const ids = parseBulkEditIds(searchParams[BULK_EDIT_IDS_PARAM]);
  const [products, categories, collections] = await Promise.all([
    fetchSheetProducts(ids),
    fetchProductCategories(),
    fetchCollectionOptions(),
  ]);

  if (products.length === 0) {
    return (
      <div className="flex flex-col items-start gap-3 py-8">
        <h2 className="text-xl font-semibold">Editar en planilla</h2>
        <p className="text-sm text-muted-foreground">
          {ids.length === 0
            ? "No hay productos elegidos. Seleccioná los que quieras editar en la lista de productos y tocá «Editar en planilla»."
            : "Los productos de este enlace ya no existen."}
        </p>
        <Button asChild size="sm">
          <Link href={PRODUCTS_HREF}>Ir a productos</Link>
        </Button>
      </div>
    );
  }

  return (
    <ProductSheet
      // A different selection is a different sheet, with its own draft.
      key={ids.join(",")}
      products={products}
      categories={categories.map(({ id, name, storeCategory }) => ({
        id,
        name,
        storeCategory,
      }))}
      collections={collections}
      missingCount={ids.length - products.length}
      backHref={PRODUCTS_HREF}
    />
  );
}
