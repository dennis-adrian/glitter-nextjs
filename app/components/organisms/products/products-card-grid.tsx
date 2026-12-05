"use client";

import { useState } from "react";

import ProductCard from "@/app/components/organisms/products/product-card";
import ProductsCardFilters, {
  type ProductsCardFilterGroup,
} from "@/app/components/organisms/products/products-card-filters";
import ProductsBulkBar from "@/app/components/products/bulk/products-bulk-bar";
import { Button } from "@/app/components/ui/button";
import {
  collectionFilterOptions,
  EMPTY_PRODUCT_LIST_FILTERS,
  matchesProductListFilters,
  PRODUCT_STATUS_OPTIONS,
  productCategoryFilterOptions,
  STOCK_STATE_OPTIONS,
  type CampaignOption,
  type CollectionOption,
  type ProductListFilters,
  type ProductListInitialFilters,
  type ProductListRow,
  type SheetCategoryOption,
} from "@/app/lib/products/bulk-edit";
import type { StoreCategoryScope } from "@/app/lib/store/category";

type ProductsCardGridProps = {
  products: ProductListRow[];
  categoryScope: StoreCategoryScope;
  categories: SheetCategoryOption[];
  collections: CollectionOption[];
  campaigns: CampaignOption[];
  initialFilters: ProductListInitialFilters;
};

export default function ProductsCardGrid({
  products,
  categoryScope,
  categories,
  collections,
  campaigns,
  initialFilters,
}: ProductsCardGridProps) {
  const [filters, setFilters] = useState<ProductListFilters>({
    ...EMPTY_PRODUCT_LIST_FILTERS,
    ...initialFilters,
  });
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<number>>(
    () => new Set(),
  );

  if (products.length === 0) {
    return (
      <p className="text-center text-sm text-muted-foreground py-12">
        No hay productos. ¡Agregá el primero!
      </p>
    );
  }

  const groups: ProductsCardFilterGroup[] = [
    {
      key: "productCategory",
      label: "Categoría",
      anyLabel: "Todas las categorías",
      options: productCategoryFilterOptions(
        categories,
        categoryScope === "all",
      ),
    },
    ...(categoryScope !== "supplies" && collections.length > 0
      ? [
          {
            key: "collection" as const,
            label: "Colección",
            anyLabel: "Todas las colecciones",
            options: collectionFilterOptions(collections),
          },
        ]
      : []),
    {
      key: "status",
      label: "Estado",
      anyLabel: "Todos los estados",
      options: PRODUCT_STATUS_OPTIONS,
    },
    {
      key: "stock",
      label: "Stock",
      anyLabel: "Cualquier stock",
      options: STOCK_STATE_OPTIONS,
    },
  ];

  const visible = products.filter((product) =>
    matchesProductListFilters(product, filters),
  );
  // From the live list, so a product deleted meanwhile drops out by itself.
  const selected = products.filter((product) => selectedIds.has(product.id));
  const allVisibleSelected =
    visible.length > 0 && visible.every((row) => selectedIds.has(row.id));

  function toggle(id: number, isSelected: boolean) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (isSelected) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function toggleVisible() {
    setSelectedIds((current) => {
      const next = new Set(current);
      for (const row of visible) {
        if (allVisibleSelected) next.delete(row.id);
        else next.add(row.id);
      }
      return next;
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <ProductsCardFilters
        filters={filters}
        groups={groups}
        onChange={setFilters}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground tabular-nums">
          {visible.length === products.length
            ? `${products.length} producto${products.length === 1 ? "" : "s"}`
            : `${visible.length} de ${products.length} productos`}
        </p>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={visible.length === 0}
          onClick={toggleVisible}
        >
          {allVisibleSelected ? "Deseleccionar todos" : "Seleccionar todos"}
        </Button>
      </div>

      {visible.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted-foreground">
          Ningún producto coincide con la búsqueda y los filtros.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {visible.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              categoryScope={categoryScope}
              selected={selectedIds.has(product.id)}
              onSelectedChange={(isSelected) => toggle(product.id, isSelected)}
            />
          ))}
        </div>
      )}

      {/* Room for the bar, so it never sits on the last row of cards. */}
      {selected.length > 0 && <div aria-hidden="true" className="h-16" />}
      <ProductsBulkBar
        placement="floating"
        selected={selected}
        categories={categories}
        collections={collections}
        campaigns={campaigns}
        onClear={() => setSelectedIds(new Set())}
      />
    </div>
  );
}
