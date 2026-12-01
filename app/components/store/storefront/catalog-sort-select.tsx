"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/app/components/ui/select";
import { STOREFRONT_SORT_LABELS } from "@/app/lib/merch/catalog";

/** The storefront's order select, shared by the catalog and category pages. */
export default function CatalogSortSelect({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2 text-sm">
      <span className="shrink-0 text-muted-foreground">Ordenar:</span>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger aria-label="Ordenar productos" className="w-48 min-w-0">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {Object.entries(STOREFRONT_SORT_LABELS).map(([key, label]) => (
            <SelectItem key={key} value={key}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
