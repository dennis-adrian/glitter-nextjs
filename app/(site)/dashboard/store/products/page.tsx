import ResponsiveProductsView, {
  type ProductsListData,
} from "@/app/components/organisms/products/responsive-products-view";
import TableSkeleton from "@/app/components/users/skeletons/table";
import { Button } from "@/app/components/ui/button";
import {
  resolveProductCategoryParam,
  STOCK_STATE_OPTIONS,
} from "@/app/lib/products/bulk-edit";
import {
  fetchCollectionMemberships,
  fetchCollectionOptions,
  toProductListRows,
} from "@/app/lib/products/bulk-queries";
import { fetchProducts } from "@/app/lib/products/queries";
import { fetchCampaigns } from "@/app/lib/store_campaigns/queries";
import { LOW_STOCK_FILTER_PARAM } from "@/app/lib/products/low-stock";
import { PRODUCT_CATEGORY_PARAM } from "@/app/lib/product_categories/definitions";
import { fetchProductCategories } from "@/app/lib/product_categories/queries";
import {
  normalizeStoreCategoryScope,
  STORE_CATEGORY_SCOPE_PARAM,
  toConcreteStoreCategory,
} from "@/app/lib/store/category";
import { PlusIcon, UploadIcon } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";

type SearchParams = Record<string, string | string[] | undefined>;

async function loadProductsList(
  searchParams: SearchParams,
): Promise<ProductsListData> {
  const scope = normalizeStoreCategoryScope(
    searchParams[STORE_CATEGORY_SCOPE_PARAM],
  );
  const storeCategory = toConcreteStoreCategory(scope) ?? undefined;
  const [products, categories, collections, memberships, campaigns] =
    await Promise.all([
      fetchProducts("updatedAt", { storeCategory }),
      fetchProductCategories(storeCategory),
      fetchCollectionOptions(),
      fetchCollectionMemberships(),
      fetchCampaigns(),
    ]);
  const now = new Date();

  // `?stock=low` (the dashboard's alert link) and `?tipo=` (a category's
  // "see its products" link) arrive as filters the admin can then change.
  const stockParam = searchParams[LOW_STOCK_FILTER_PARAM];
  const stock = Array.isArray(stockParam) ? stockParam[0] : stockParam;
  return {
    products: toProductListRows(products, categories, collections, memberships),
    categories: categories.map(({ id, name, storeCategory: section }) => ({
      id,
      name,
      storeCategory: section,
    })),
    collections,
    // A campaign that is over takes no more products.
    campaigns: campaigns
      .filter((campaign) => campaign.endsAt.getTime() > now.getTime())
      .map(({ id, name }) => ({ id, name })),
    initialFilters: {
      productCategory: resolveProductCategoryParam(
        searchParams[PRODUCT_CATEGORY_PARAM],
        categories,
      ),
      stock: STOCK_STATE_OPTIONS.some((option) => option.value === stock)
        ? [stock!]
        : [],
    },
  };
}

export default async function StoreProductsPage(props: {
  searchParams: Promise<SearchParams>;
}) {
  const searchParams = await props.searchParams;
  const scope = normalizeStoreCategoryScope(
    searchParams[STORE_CATEGORY_SCOPE_PARAM],
  );
  const dataPromise = loadProductsList(searchParams);
  // A new scope or a new incoming filter is a new list: remounting drops the
  // selection and the filters of the old one.
  const viewKey = [
    scope,
    searchParams[LOW_STOCK_FILTER_PARAM],
    searchParams[PRODUCT_CATEGORY_PARAM],
  ].join(":");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap justify-end gap-2">
        <Button asChild size="sm" variant="outline">
          <Link href="/dashboard/store/products/import">
            <UploadIcon aria-hidden="true" className="h-4 w-4 mr-1" />
            Importar productos
          </Link>
        </Button>
        <Button asChild size="sm">
          <Link href="/dashboard/store/products/add">
            <PlusIcon aria-hidden="true" className="h-4 w-4 mr-1" />
            Agregar producto
          </Link>
        </Button>
      </div>

      <Suspense key={viewKey} fallback={<TableSkeleton />}>
        <ResponsiveProductsView
          key={viewKey}
          dataPromise={dataPromise}
          categoryScope={scope}
        />
      </Suspense>
    </div>
  );
}
