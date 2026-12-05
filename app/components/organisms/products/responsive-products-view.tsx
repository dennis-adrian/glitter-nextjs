"use client";

import ProductsCardGrid from "@/app/components/organisms/products/products-card-grid";
import ProductsTable from "@/app/components/organisms/products/products-table";
import TableSkeleton from "@/app/components/users/skeletons/table";
import type {
  CampaignOption,
  CollectionOption,
  ProductListInitialFilters,
  ProductListRow,
  SheetCategoryOption,
} from "@/app/lib/products/bulk-edit";
import type { StoreCategoryScope } from "@/app/lib/store/category";
import { useMediaQuery } from "@/app/hooks/use-media-query";
import { Suspense, use } from "react";

export type ProductsListData = {
  products: ProductListRow[];
  categories: SheetCategoryOption[];
  collections: CollectionOption[];
  /** Campaigns that have not ended, for the bulk action. */
  campaigns: CampaignOption[];
  initialFilters: ProductListInitialFilters;
};

type ResponsiveProductsViewProps = {
  dataPromise: Promise<ProductsListData>;
  categoryScope: StoreCategoryScope;
};

const cardGridFallback = (
  <div className="grid grid-cols-2 gap-3">
    {Array.from({ length: 4 }).map((_, i) => (
      <div
        key={i}
        className="rounded-lg border bg-muted animate-pulse aspect-square"
      />
    ))}
  </div>
);

function ProductsContent({
  dataPromise,
  categoryScope,
  isDesktop,
}: ResponsiveProductsViewProps & { isDesktop: boolean }) {
  const data = use(dataPromise);

  return isDesktop ? (
    <ProductsTable {...data} categoryScope={categoryScope} />
  ) : (
    <ProductsCardGrid {...data} categoryScope={categoryScope} />
  );
}

export default function ResponsiveProductsView({
  dataPromise,
  categoryScope,
}: ResponsiveProductsViewProps) {
  const isDesktop = useMediaQuery("(min-width: 768px)");

  return (
    <Suspense fallback={isDesktop ? <TableSkeleton /> : cardGridFallback}>
      <ProductsContent
        dataPromise={dataPromise}
        categoryScope={categoryScope}
        isDesktop={isDesktop}
      />
    </Suspense>
  );
}
