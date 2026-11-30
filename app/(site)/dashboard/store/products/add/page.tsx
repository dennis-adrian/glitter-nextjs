import ProductForm from "@/app/components/organisms/products/product-form";
import { fetchCollectionEditorData } from "@/app/lib/merch/collections";
import { fetchProductCategories } from "@/app/lib/product_categories/queries";

export default async function AddProductPage() {
  const [{ options }, productCategories] = await Promise.all([
    fetchCollectionEditorData(),
    fetchProductCategories(),
  ]);
  return (
    <div className="max-w-5xl">
      <h2 className="text-xl font-semibold mb-6" data-installed-title="">
        Agregar producto
      </h2>
      <ProductForm
        collectionOptions={options}
        productCategories={productCategories}
      />
    </div>
  );
}
