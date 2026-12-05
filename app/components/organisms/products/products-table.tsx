"use client";

import { useState } from "react";
import { createPortal } from "react-dom";

import {
  columns,
  columnTitles,
} from "@/app/components/organisms/products/table-columns";
import ProductsBulkBar from "@/app/components/products/bulk/products-bulk-bar";
import { DataTable } from "@/app/components/ui/data_table/data-table";
import {
  collectionFilterOptions,
  PRODUCT_STATUS_OPTIONS,
  productCategoryFilterOptions,
  STOCK_STATE_OPTIONS,
  type CampaignOption,
  type CollectionOption,
  type ProductListInitialFilters,
  type ProductListRow,
  type SheetCategoryOption,
} from "@/app/lib/products/bulk-edit";
import type { StoreCategoryScope } from "@/app/lib/store/category";

type ProductsTableProps = {
  products: ProductListRow[];
  categoryScope: StoreCategoryScope;
  categories: SheetCategoryOption[];
  collections: CollectionOption[];
  campaigns: CampaignOption[];
  initialFilters: ProductListInitialFilters;
};

export default function ProductsTable({
  products,
  categoryScope,
  categories,
  collections,
  campaigns,
  initialFilters,
}: ProductsTableProps) {
  // The selection lives inside the DataTable, which only hands it to its
  // toolbar slot. The bar is too wide for that slot, so it renders from there
  // into this box above the table.
  const [barSlot, setBarSlot] = useState<HTMLDivElement | null>(null);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div ref={setBarSlot} className="empty:hidden" />
      <DataTable
        columns={columns}
        data={products}
        columnTitles={columnTitles}
        selectable
        getRowId={(row) => String(row.id)}
        searchPlaceholder="Buscar productos"
        emptyMessage="No hay productos que coincidan."
        initialState={{
          columnPinning: { right: ["actions"] },
          columnVisibility: {
            collections: false,
            // One store on screen: the column would repeat itself on every row.
            storeCategory: categoryScope === "all",
          },
          columnFilters: [
            ...(initialFilters.productCategory.length > 0
              ? [
                  {
                    id: "productCategory",
                    value: initialFilters.productCategory,
                  },
                ]
              : []),
            ...(initialFilters.stock.length > 0
              ? [{ id: "stock", value: initialFilters.stock }]
              : []),
          ],
        }}
        filters={[
          {
            columnId: "productCategory",
            label: "Categoría",
            options: productCategoryFilterOptions(
              categories,
              categoryScope === "all",
            ),
          },
          ...(categoryScope !== "supplies" && collections.length > 0
            ? [
                {
                  columnId: "collections",
                  label: "Colección",
                  options: collectionFilterOptions(collections),
                },
              ]
            : []),
          {
            columnId: "status",
            label: "Estado",
            options: PRODUCT_STATUS_OPTIONS,
          },
          {
            columnId: "stock",
            label: "Stock",
            options: STOCK_STATE_OPTIONS,
          },
        ]}
        actions={(table) =>
          barSlot &&
          createPortal(
            <ProductsBulkBar
              placement="inline"
              selected={table
                .getSelectedRowModel()
                .rows.map((row) => row.original)}
              categories={categories}
              collections={collections}
              campaigns={campaigns}
              onClear={() => table.resetRowSelection()}
            />,
            barSlot,
          )
        }
      />
    </div>
  );
}
