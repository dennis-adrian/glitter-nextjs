import Link from "next/link";

import ProductCategoryList from "@/app/components/store/categories/product-category-list";
import { Button } from "@/app/components/ui/button";
import { fetchProductCategories } from "@/app/lib/product_categories/queries";
import {
  STORE_CATEGORIES,
  STORE_CATEGORY_SCOPE_LABELS,
} from "@/app/lib/store/category";

export default async function ProductCategoriesPage() {
  const categories = await fetchProductCategories();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold md:text-3xl">
            Categorías de productos
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Qué es cada producto. La gente las usa para encontrar lo que busca
            en la tienda, en este orden.
          </p>
        </div>
        <Button asChild>
          <Link href="/dashboard/store/categories/add">Nueva categoría</Link>
        </Button>
      </div>

      {STORE_CATEGORIES.map((storeCategory) => {
        const inSection = categories.filter(
          (category) => category.storeCategory === storeCategory,
        );
        return (
          <section key={storeCategory} className="space-y-3">
            <h2 className="text-lg font-semibold">
              {STORE_CATEGORY_SCOPE_LABELS[storeCategory]}
            </h2>
            {inSection.length === 0 ? (
              <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">
                Todavía no hay categorías acá. Sin categorías, la tienda se ve
                como hasta ahora.
              </p>
            ) : (
              <ProductCategoryList
                // Remount when the set or its order changes on the server.
                key={inSection.map((category) => category.id).join("-")}
                storeCategory={storeCategory}
                categories={inSection}
              />
            )}
          </section>
        );
      })}
    </div>
  );
}
