"use client";

import { SearchIcon } from "lucide-react";

import { Input } from "@/app/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/app/components/ui/select";
import type {
  FilterOption,
  ProductListFilters,
} from "@/app/lib/products/bulk-edit";

/** Radix reserves the empty string, so "no filter" needs a value of its own. */
const ANY = "__any";

type FilterKey = Exclude<keyof ProductListFilters, "search">;

export type ProductsCardFilterGroup = {
  key: FilterKey;
  label: string;
  anyLabel: string;
  options: FilterOption[];
};

type ProductsCardFiltersProps = {
  filters: ProductListFilters;
  groups: ProductsCardFilterGroup[];
  onChange: (filters: ProductListFilters) => void;
};

/** The phone list's search and filters: one value per filter, two per row. */
export default function ProductsCardFilters({
  filters,
  groups,
  onChange,
}: ProductsCardFiltersProps) {
  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <SearchIcon
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          aria-label="Buscar productos"
          placeholder="Buscar productos"
          value={filters.search}
          onChange={(event) =>
            onChange({ ...filters, search: event.target.value })
          }
          className="pl-9"
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        {groups.map((group) => (
          <Select
            key={group.key}
            value={filters[group.key][0] ?? ANY}
            onValueChange={(value) =>
              onChange({
                ...filters,
                [group.key]: value === ANY ? [] : [value],
              })
            }
          >
            <SelectTrigger
              aria-label={group.label}
              className="min-w-0 [&>span]:truncate"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY}>{group.anyLabel}</SelectItem>
              {group.options.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ))}
      </div>
    </div>
  );
}
