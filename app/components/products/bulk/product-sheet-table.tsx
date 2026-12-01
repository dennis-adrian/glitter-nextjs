"use client";

import { useMemo } from "react";

import SheetColumnFill, {
  type SheetFillField,
} from "@/app/components/products/bulk/sheet-column-fill";
import SheetProductRow from "@/app/components/products/bulk/sheet-product-row";
import SheetVariantRow from "@/app/components/products/bulk/sheet-variant-row";
import { handleSheetKeyDown } from "@/app/components/products/bulk/use-sheet-navigation";
import {
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
} from "@/app/components/ui/table";
import {
  parseSheetNumber,
  selectionSections,
  SHEET_COLUMNS,
  SHEET_FIELD_LABELS,
  type CollectionOption,
  type ProductDraft,
  type SheetCategoryOption,
  type SheetDraft,
  type SheetProduct,
  type VariantDraft,
} from "@/app/lib/products/bulk-edit";
import type { StoreCategory } from "@/app/lib/store/category";

const FILL_FIELDS: readonly string[] = [
  "category",
  "price",
  "discount",
  "window",
  "status",
  "availableDate",
  "featured",
] satisfies SheetFillField[];

const HEADER_LABELS = {
  ...SHEET_FIELD_LABELS,
  window: "Vigencia del descuento",
};

type ProductSheetTableProps = {
  products: SheetProduct[];
  baseline: SheetDraft;
  draft: SheetDraft;
  categories: SheetCategoryOption[];
  collections: CollectionOption[];
  errors: ReadonlyMap<string, string>;
  onProductChange: (productId: number, patch: Partial<ProductDraft>) => void;
  onVariantChange: (variantId: number, patch: Partial<VariantDraft>) => void;
  onFillColumn: (patch: Partial<ProductDraft>) => void;
};

export default function ProductSheetTable({
  products,
  baseline,
  draft,
  categories,
  collections,
  errors,
  onProductChange,
  onVariantChange,
  onFillColumn,
}: ProductSheetTableProps) {
  // Stable lists per section, so a keystroke re-renders one row, not all.
  const categoriesBySection = useMemo(() => {
    const bySection: Record<StoreCategory, SheetCategoryOption[]> = {
      merch: [],
      supplies: [],
    };
    for (const category of categories)
      bySection[category.storeCategory].push(category);
    return bySection;
  }, [categories]);

  const presaleCount = products.filter(
    (product) => draft.products[product.id]?.status === "presale",
  ).length;
  const sections = selectionSections(products);
  const fillCategories =
    sections.length === 1 ? categoriesBySection[sections[0]] : null;

  // Each product row is followed by its variants; `row` is the grid position
  // the arrow keys count in.
  const rows: { product: SheetProduct; row: number }[] = [];
  for (const product of products) {
    const previous = rows.at(-1);
    rows.push({
      product,
      row: previous ? previous.row + 1 + previous.product.variants.length : 0,
    });
  }
  const last = rows.at(-1);
  const rowCount = last ? last.row + 1 + last.product.variants.length : 0;

  return (
    <div
      className="min-h-0 flex-1"
      onKeyDownCapture={(event) => handleSheetKeyDown(event, rowCount)}
    >
      {/* The one scroll box: both ways inside it, never the page. */}
      <Table
        wrapperClassName="h-full overscroll-contain border-y"
        className="w-max min-w-full border-separate border-spacing-0"
      >
        <TableHeader className="sticky top-0 z-20 bg-background">
          <TableRow>
            <TableHead
              scope="col"
              className="sticky left-0 z-30 w-36 min-w-36 border-b border-r bg-background sm:w-64 sm:min-w-64"
            >
              Producto
            </TableHead>
            {SHEET_COLUMNS.map((field) => (
              <TableHead
                key={field}
                scope="col"
                className="whitespace-nowrap border-b bg-background px-1.5"
              >
                <span className="flex items-center gap-1">
                  {HEADER_LABELS[field]}
                  {FILL_FIELDS.includes(field) && (
                    <SheetColumnFill
                      field={field as SheetFillField}
                      productCount={products.length}
                      presaleCount={presaleCount}
                      categories={fillCategories}
                      onApply={onFillColumn}
                    />
                  )}
                </span>
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody className="[&_td]:border-b">
          {rows.flatMap(({ product, row }) => {
            const productDraft = draft.products[product.id];
            const productBaseline = baseline.products[product.id];
            if (!productDraft || !productBaseline) return [];
            const variantStock = product.variants.reduce(
              (total, variant) =>
                total +
                (parseSheetNumber(draft.variants[variant.id]?.stock ?? "") ??
                  0),
              0,
            );
            return [
              <SheetProductRow
                key={`p${product.id}`}
                product={product}
                row={row}
                draft={productDraft}
                baseline={productBaseline}
                categories={categoriesBySection[product.storeCategory]}
                collections={collections}
                errors={errors}
                variantStock={variantStock}
                onChange={onProductChange}
              />,
              ...product.variants.flatMap((variant, index) => {
                const variantDraft = draft.variants[variant.id];
                const variantBaseline = baseline.variants[variant.id];
                if (!variantDraft || !variantBaseline) return [];
                return [
                  <SheetVariantRow
                    key={`v${variant.id}`}
                    variant={variant}
                    productName={product.name}
                    productPrice={productDraft.price}
                    productDiscount={productDraft.discount}
                    productDiscountUnit={productDraft.discountUnit}
                    row={row + 1 + index}
                    draft={variantDraft}
                    baseline={variantBaseline}
                    errors={errors}
                    onChange={onVariantChange}
                  />,
                ];
              }),
            ];
          })}
        </TableBody>
      </Table>
    </div>
  );
}
