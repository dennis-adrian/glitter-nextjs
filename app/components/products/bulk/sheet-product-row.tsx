"use client";

import Image from "next/image";
import { memo } from "react";

import SheetCell from "@/app/components/products/bulk/sheet-cell";
import SheetCollectionsCell from "@/app/components/products/bulk/sheet-collections-cell";
import SheetTextInput from "@/app/components/products/bulk/sheet-text-input";
import SheetWindowCell from "@/app/components/products/bulk/sheet-window-cell";
import { Button } from "@/app/components/ui/button";
import { Checkbox } from "@/app/components/ui/checkbox";
import { Input } from "@/app/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/app/components/ui/select";
import { TableCell, TableRow } from "@/app/components/ui/table";
import {
  isProductFieldChanged,
  parseSheetNumber,
  NO_PRODUCT_CATEGORY,
  PRODUCT_STATUS_OPTIONS,
  SHEET_COLUMNS,
  sheetCellKey,
  type CollectionOption,
  type ProductDraft,
  type ProductSheetField,
  type ProductStatus,
  type SheetCategoryOption,
  type SheetProduct,
} from "@/app/lib/products/bulk-edit";
import { formatMoney } from "@/app/lib/formatters";
import { priceWithDiscount } from "@/app/lib/products/discounted-price";
import { getStoreCategoryBadgeLabel } from "@/app/lib/store/category";

type SheetProductRowProps = {
  product: SheetProduct;
  row: number;
  draft: ProductDraft;
  baseline: ProductDraft;
  /** Categories of this product's store section. */
  categories: SheetCategoryOption[];
  collections: CollectionOption[];
  errors: ReadonlyMap<string, string>;
  variantStock: number;
  onChange: (productId: number, patch: Partial<ProductDraft>) => void;
};

const column = (field: ProductSheetField) => SHEET_COLUMNS.indexOf(field);
const selectTriggerClass = "h-9 px-2 text-sm";

function SheetProductRow({
  product,
  row,
  draft,
  baseline,
  categories,
  collections,
  errors,
  variantStock,
  onChange,
}: SheetProductRowProps) {
  const key = (field: ProductSheetField) =>
    sheetCellKey({ kind: "product", id: product.id, field });
  const cell = (field: ProductSheetField) => ({
    changed: isProductFieldChanged(field, baseline, draft),
    error: errors.get(key(field)),
  });
  const control = (field: ProductSheetField) => ({
    row,
    column: column(field),
    cellKey: key(field),
  });
  const attrs = (field: ProductSheetField) => ({
    "data-sheet-row": row,
    "data-sheet-column": column(field),
    "data-sheet-key": key(field),
  });
  const set = (patch: Partial<ProductDraft>) => onChange(product.id, patch);
  const hasVariants = product.variants.length > 0;
  const isMerch = product.storeCategory === "merch";
  const isPresale = draft.status === "presale";
  // What the price in the draft becomes with the discount in the draft, as
  // typed, before anything is saved.
  const draftPrice = parseSheetNumber(draft.price);
  const draftDiscount = parseSheetNumber(draft.discount);
  const finalPrice =
    draftPrice == null || draftDiscount == null
      ? null
      : priceWithDiscount(draftPrice, draftDiscount, draft.discountUnit);

  return (
    <TableRow>
      <TableCell
        scope="row"
        className="sticky left-0 z-10 w-36 min-w-36 max-w-36 border-r bg-background p-2 align-top sm:w-64 sm:min-w-64 sm:max-w-64"
      >
        {/* The image stays with the name while the columns scroll: it is
            what tells apart products whose names are nearly the same. */}
        <div className="flex flex-col gap-1.5 sm:flex-row sm:gap-3">
          {product.imageUrl ? (
            <div className="relative size-10 shrink-0 overflow-hidden rounded-md border sm:size-14">
              <Image
                src={product.imageUrl}
                alt=""
                fill
                sizes="56px"
                className="object-cover"
              />
            </div>
          ) : (
            <div
              aria-hidden="true"
              className="flex size-10 shrink-0 items-center justify-center rounded-md border bg-muted text-xs text-muted-foreground sm:size-14"
            >
              —
            </div>
          )}
          <div className="min-w-0">
            <span className="block break-words font-medium">
              {product.name}
            </span>
            <span className="block text-xs text-muted-foreground">
              {getStoreCategoryBadgeLabel(product.storeCategory)}
            </span>
          </div>
        </div>
      </TableCell>

      <SheetCell {...cell("category")}>
        <Select
          value={
            draft.productCategoryId == null
              ? NO_PRODUCT_CATEGORY
              : String(draft.productCategoryId)
          }
          onValueChange={(value) =>
            set({
              productCategoryId:
                value === NO_PRODUCT_CATEGORY ? null : Number(value),
            })
          }
        >
          <SelectTrigger
            {...attrs("category")}
            aria-label={`Categoría de ${product.name}`}
            className={`${selectTriggerClass} w-40`}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_PRODUCT_CATEGORY}>Sin categoría</SelectItem>
            {categories.map((category) => (
              <SelectItem key={category.id} value={String(category.id)}>
                {category.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </SheetCell>

      <SheetCell {...cell("price")}>
        <SheetTextInput
          {...control("price")}
          aria-label={`Precio de ${product.name}, en bolivianos`}
          value={draft.price}
          invalid={errors.has(key("price"))}
          onValueChange={(price) => set({ price })}
          className="w-24"
        />
      </SheetCell>

      <SheetCell {...cell("discount")}>
        <div className="flex w-32 items-center gap-1">
          <SheetTextInput
            {...control("discount")}
            aria-label={`Descuento de ${product.name}, en ${draft.discountUnit === "percentage" ? "porcentaje" : "bolivianos"}`}
            placeholder="0"
            value={draft.discount}
            invalid={errors.has(key("discount"))}
            onValueChange={(discount) => set({ discount })}
            className="min-w-0"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={
              draft.discountUnit === "percentage"
                ? `El descuento de ${product.name} es un porcentaje. Cambiar a bolivianos`
                : `El descuento de ${product.name} es en bolivianos. Cambiar a porcentaje`
            }
            onClick={() =>
              set({
                discountUnit:
                  draft.discountUnit === "percentage" ? "amount" : "percentage",
              })
            }
            className="h-9 w-10 shrink-0 rounded-md border-input px-0 text-sm text-foreground"
          >
            {draft.discountUnit === "percentage" ? "%" : "Bs"}
          </Button>
        </div>
        {finalPrice != null && (
          <p className="mt-1 whitespace-nowrap text-xs text-muted-foreground tabular-nums">
            Queda en{" "}
            <span className="font-semibold text-foreground">
              {formatMoney(finalPrice)}
            </span>
          </p>
        )}
      </SheetCell>

      <SheetCell {...cell("window")}>
        <SheetWindowCell
          {...control("window")}
          rowLabel={product.name}
          startsAt={draft.discountStartsAt}
          endsAt={draft.discountEndsAt}
          onChange={({ startsAt, endsAt }) =>
            set({ discountStartsAt: startsAt, discountEndsAt: endsAt })
          }
        />
      </SheetCell>

      {hasVariants ? (
        <SheetCell>
          <p className="w-20 whitespace-normal py-1.5 text-xs text-muted-foreground">
            <span className="block text-sm tabular-nums text-foreground">
              {variantStock}
            </span>
            Suma de sus variantes
          </p>
        </SheetCell>
      ) : (
        <SheetCell {...cell("stock")}>
          <SheetTextInput
            {...control("stock")}
            inputMode="numeric"
            aria-label={`Stock de ${product.name}`}
            value={draft.stock}
            invalid={errors.has(key("stock"))}
            onValueChange={(stock) => set({ stock })}
            className="w-20"
          />
        </SheetCell>
      )}

      <SheetCell {...cell("status")}>
        <Select
          value={draft.status}
          onValueChange={(status) => set({ status: status as ProductStatus })}
        >
          <SelectTrigger
            {...attrs("status")}
            aria-label={`Estado de ${product.name}`}
            className={`${selectTriggerClass} w-36`}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PRODUCT_STATUS_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </SheetCell>

      <SheetCell {...cell("availableDate")}>
        <Input
          type="date"
          {...attrs("availableDate")}
          aria-label={`Fecha de disponibilidad de ${product.name}`}
          aria-describedby={
            isPresale ? undefined : `${key("availableDate")}-locked`
          }
          aria-invalid={errors.has(key("availableDate")) ? true : undefined}
          disabled={!isPresale}
          value={draft.availableDate}
          onChange={(event) => set({ availableDate: event.target.value })}
          // text-base at every width: iOS zooms into a control with smaller text.
          className="h-9 w-40 px-2 text-base"
        />
        {!isPresale && (
          <p
            id={`${key("availableDate")}-locked`}
            className="mt-1 w-40 whitespace-normal text-xs text-muted-foreground"
          >
            Solo para productos en preventa.
          </p>
        )}
      </SheetCell>

      <SheetCell {...cell("featured")}>
        {/* The label widens the target to the cell's height. */}
        <label className="flex h-9 w-16 cursor-pointer items-center justify-center">
          <Checkbox
            {...attrs("featured")}
            checked={draft.isFeatured}
            onCheckedChange={(value) => set({ isFeatured: value === true })}
            aria-label={`Destacar ${product.name}`}
          />
        </label>
      </SheetCell>

      {isMerch ? (
        <SheetCell {...cell("collections")}>
          <SheetCollectionsCell
            {...control("collections")}
            rowLabel={product.name}
            collections={collections}
            value={draft.collectionIds}
            onChange={(collectionIds) => set({ collectionIds })}
          />
        </SheetCell>
      ) : (
        <SheetCell>
          <p className="w-40 whitespace-normal py-1.5 text-xs text-muted-foreground">
            Las colecciones son solo de Tiendita.
          </p>
        </SheetCell>
      )}
    </TableRow>
  );
}

export default memo(SheetProductRow);
