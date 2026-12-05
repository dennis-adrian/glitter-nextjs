"use client";

import { Checkbox } from "@/app/components/ui/checkbox";
import {
  CATEGORY_TOGGLES,
  CATEGORY_TOGGLE_LABELS,
  type CategoryFacets,
  type CategoryFilters as Filters,
} from "@/app/lib/merch/category-catalog";

type CategoryFiltersProps = {
  /** Keeps ids apart: the sidebar and the phone's sheet both render this. */
  idPrefix: string;
  filters: Filters;
  facets: CategoryFacets;
  onChange: (changes: Partial<Filters>) => void;
};

function Option({
  id,
  label,
  count,
  checked,
  onCheckedChange,
}: {
  id: string;
  label: string;
  count: number;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  // Nothing to show behind it: off, with the 0 beside it as the reason.
  const disabled = count === 0 && !checked;
  return (
    <label
      htmlFor={id}
      className="flex min-h-11 cursor-pointer items-center gap-3 text-sm aria-disabled:cursor-not-allowed aria-disabled:text-muted-foreground"
      aria-disabled={disabled || undefined}
    >
      <Checkbox
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(value) => onCheckedChange(value === true)}
      />
      <span className="min-w-0 flex-1 break-words">{label}</span>
      <span className="shrink-0 tabular-nums text-muted-foreground">
        {count}
      </span>
    </label>
  );
}

/** The filters of a category page, each with the products it would leave. */
export default function CategoryFilters({
  idPrefix,
  filters,
  facets,
  onChange,
}: CategoryFiltersProps) {
  return (
    <div className="flex flex-col gap-6">
      {facets.collections.length > 0 && (
        <fieldset>
          <legend className="mb-1 text-sm font-semibold">Colección</legend>
          {facets.collections.map((collection) => (
            <Option
              key={collection.slug}
              id={`${idPrefix}-collection-${collection.slug}`}
              label={collection.name}
              count={collection.count}
              checked={filters.collection === collection.slug}
              onCheckedChange={(checked) =>
                onChange({ collection: checked ? collection.slug : "" })
              }
            />
          ))}
        </fieldset>
      )}
      <fieldset>
        <legend className="mb-1 text-sm font-semibold">Disponibilidad</legend>
        {CATEGORY_TOGGLES.map((toggle) => (
          <Option
            key={toggle}
            id={`${idPrefix}-${toggle}`}
            label={CATEGORY_TOGGLE_LABELS[toggle]}
            count={facets.toggles[toggle]}
            checked={filters[toggle]}
            onCheckedChange={(checked) => onChange({ [toggle]: checked })}
          />
        ))}
      </fieldset>
    </div>
  );
}
