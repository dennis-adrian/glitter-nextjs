import ProductCategoryForm from "@/app/components/store/categories/product-category-form";

export default function AddProductCategoryPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold" data-installed-title="">
        Nueva categoría
      </h1>
      <ProductCategoryForm />
    </div>
  );
}
