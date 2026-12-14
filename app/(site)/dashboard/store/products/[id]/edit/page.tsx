import ProductForm from "@/app/components/organisms/products/product-form";
import ProductContentSectionsEditor from "@/app/components/organisms/products/product-content-sections-editor";
import { fetchProduct } from "@/app/lib/products/queries";
import { fetchCollectionEditorData } from "@/app/lib/merch/collections";
import { fetchProductCategories } from "@/app/lib/product_categories/queries";
import { notFound } from "next/navigation";

export default async function EditProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const productId = Number(id);

  if (isNaN(productId)) notFound();

  const product = await fetchProduct(productId);

  if (!product) notFound();
  const [{ options, selectedIds }, productCategories] = await Promise.all([
    fetchCollectionEditorData(productId),
    fetchProductCategories(),
  ]);

  return (
    <div className="max-w-5xl pb-24 md:pb-0">
      <h2 className="text-xl font-semibold mb-6" data-installed-title="">
        Editar producto
      </h2>
      <ProductForm
        key={product.id}
        product={product}
        collectionOptions={options}
        initialCollectionIds={selectedIds}
        productCategories={productCategories}
        contentSections={
          <ProductContentSectionsEditor
            productId={product.id}
            sections={product.contentSections ?? []}
          />
        }
      />
    </div>
  );
}
