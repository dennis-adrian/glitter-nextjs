"use client";

import { Button } from "@/app/components/ui/button";
import { Checkbox } from "@/app/components/ui/checkbox";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/app/components/ui/popover";
import type { CollectionOption } from "@/app/lib/products/bulk-edit";

type SheetCollectionsCellProps = {
  row: number;
  column: number;
  cellKey: string;
  rowLabel: string;
  collections: CollectionOption[];
  value: number[];
  onChange: (collectionIds: number[]) => void;
};

/** The product's collections: a summary that opens the list to tick. */
export default function SheetCollectionsCell({
  row,
  column,
  cellKey,
  rowLabel,
  collections,
  value,
  onChange,
}: SheetCollectionsCellProps) {
  const names = collections
    .filter((collection) => value.includes(collection.id))
    .map((collection) => collection.name);
  const summary =
    names.length === 0
      ? "Ninguna"
      : names.length === 1
        ? names[0]
        : `${names.length} colecciones`;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          wrap
          data-sheet-row={row}
          data-sheet-column={column}
          data-sheet-key={cellKey}
          aria-label={`Colecciones de ${rowLabel}: ${names.join(", ") || "ninguna"}`}
          className="min-h-9 w-40 justify-start rounded-md border-input px-2 py-1 text-left text-sm font-normal text-foreground"
        >
          <span className="min-w-0 break-words">{summary}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="max-h-72 w-64 max-w-[calc(100vw-2rem)] overflow-y-auto p-2"
      >
        {collections.length === 0 ? (
          <p className="p-2 text-sm text-muted-foreground">
            Todavía no hay colecciones.
          </p>
        ) : (
          <ul className="flex flex-col">
            {collections.map((collection) => {
              const checked = value.includes(collection.id);
              return (
                <li key={collection.id}>
                  <label className="flex min-h-10 cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent">
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(next) =>
                        onChange(
                          next === true
                            ? [...value, collection.id].sort((a, b) => a - b)
                            : value.filter((id) => id !== collection.id),
                        )
                      }
                    />
                    <span className="min-w-0 break-words">
                      {collection.name}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
