"use client";

import { SlidersHorizontal } from "lucide-react";

import CategoryFilters from "@/app/components/store/storefront/category-filters";
import { Button } from "@/app/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/app/components/ui/sheet";
import {
  productCountLabel,
  type CategoryFacets,
  type CategoryFilters as Filters,
} from "@/app/lib/merch/category-catalog";

/** The category filters on a phone: behind a button, in a sheet. */
export default function CategoryFilterSheet({
  filters,
  facets,
  activeCount,
  resultCount,
  onChange,
}: {
  filters: Filters;
  facets: CategoryFacets;
  activeCount: number;
  resultCount: number;
  onChange: (changes: Partial<Filters>) => void;
}) {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="outline" size="sm" className="lg:hidden">
          <SlidersHorizontal className="mr-2 size-4" aria-hidden="true" />
          {activeCount > 0 ? `Filtros (${activeCount})` : "Filtros"}
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="flex flex-col overflow-y-auto">
        <SheetHeader className="text-left">
          <SheetTitle>Filtros</SheetTitle>
          <SheetDescription>
            Elegí qué productos de la categoría querés ver.
          </SheetDescription>
        </SheetHeader>
        <CategoryFilters
          idPrefix="sheet"
          filters={filters}
          facets={facets}
          onChange={onChange}
        />
        <SheetFooter className="mt-auto">
          <SheetClose asChild>
            <Button wrap>Ver {productCountLabel(resultCount)}</Button>
          </SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
