import { notFound } from "next/navigation";

import ProductCategoryForm from "@/app/components/store/categories/product-category-form";
import { fetchProductCategories } from "@/app/lib/product_categories/queries";

export default async function EditProductCategoryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const category = (await fetchProductCategories()).find(
    (item) => item.id === Number(id),
  );
  if (!category) notFound();

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold" data-installed-title="">
        Editar categoría
      </h1>
      <ProductCategoryForm key={category.id} category={category} />
    </div>
  );
}
