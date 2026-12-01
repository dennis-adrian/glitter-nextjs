"use client";

import DeleteProductModal from "@/app/components/organisms/products/delete-product-modal";
import { Badge } from "@/app/components/ui/badge";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { Switch } from "@/app/components/ui/switch";
import { DataTableColumnHeader } from "@/app/components/ui/data_table/column-header";
import { formatMoney } from "@/app/lib/formatters";
import { priceWithDiscount } from "@/app/lib/products/discounted-price";
import {
  formatDiscount,
  formatDiscountWindow,
  matchesCollection,
  matchesProductCategory,
  matchesStockState,
  PRODUCT_STATUS_LABELS,
  type ProductListRow,
} from "@/app/lib/products/bulk-edit";
import { BaseProductWithImages } from "@/app/lib/products/definitions";
import {
  toggleProductVisibility,
  updateProductStock,
} from "@/app/lib/products/actions";
import {
  isLowStockLevel,
  isProductLowStock,
} from "@/app/lib/products/low-stock";
import { getProductEffectiveStock } from "@/app/lib/products/variants";
import { getStoreCategoryBadgeLabel } from "@/app/lib/store/category";
import { cn } from "@/lib/utils";
import { ColumnDef } from "@tanstack/react-table";
import { EditIcon, StarIcon, Trash2Icon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { toastActionError } from "@/app/lib/errors/action-error";

const STATUS_LABELS: Record<string, string> = PRODUCT_STATUS_LABELS;

export const columnTitles = {
  image: "Imagen",
  name: "Nombre",
  // "Categoría" is the product's kind; the store section is the "Tienda".
  storeCategory: "Tienda",
  productCategory: "Categoría",
  collections: "Colecciones",
  price: "Precio",
  discount: "Descuento",
  stock: "Stock",
  status: "Estado",
  isFeatured: "Destacado",
  isVisible: "Visible",
  actions: "",
};

function VisibilityToggle({ product }: { product: BaseProductWithImages }) {
  const [visible, setVisible] = useState(product.isVisible);
  const [loading, setLoading] = useState(false);

  async function handleToggle(checked: boolean) {
    const prev = visible;
    setLoading(true);
    setVisible(checked);
    try {
      const result = await toggleProductVisibility(product.id, checked);
      if (!result.success) {
        setVisible(prev);
        toast.error(result.message);
      }
    } catch (error) {
      setVisible(prev);
      console.error(error);
      toastActionError(error, "No se pudo actualizar la visibilidad.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Switch
      checked={visible}
      onCheckedChange={handleToggle}
      disabled={loading}
      aria-label={visible ? "Ocultar producto" : "Mostrar producto"}
    />
  );
}

function StockCell({ product }: { product: BaseProductWithImages }) {
  const hasVariants = (product.variants?.length ?? 0) > 0;
  const [stock, setStock] = useState(getProductEffectiveStock(product));
  const [editing, setEditing] = useState(false);
  const [inputValue, setInputValue] = useState(String(stock));
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const isLowStock = hasVariants
    ? isProductLowStock(product)
    : isLowStockLevel({
        stock,
        lowStockThreshold: product.lowStockThreshold,
      });

  if (hasVariants) {
    return (
      <Badge
        variant="outline"
        className={cn(
          "tabular-nums",
          stock === 0
            ? "border-red-300 text-red-700 dark:border-red-800 dark:text-red-300"
            : isLowStock
              ? "border-amber-300 text-amber-700 dark:border-amber-800 dark:text-amber-300"
              : "border-green-300 text-green-700 dark:border-green-800 dark:text-green-300",
        )}
      >
        {stock} unid. / {product.variants?.length ?? 0} variantes
      </Badge>
    );
  }

  function handleBadgeClick() {
    setInputValue(String(stock));
    setEditing(true);
    setTimeout(() => inputRef.current?.select(), 0);
  }

  async function handleCommit() {
    const parsed = parseInt(inputValue, 10);
    const newStock = isNaN(parsed) || parsed < 0 ? stock : parsed;
    setEditing(false);
    if (newStock === stock) return;

    const prev = stock;
    setStock(newStock);
    setLoading(true);
    try {
      const result = await updateProductStock(product.id, newStock);
      if (!result.success) {
        setStock(prev);
        toast.error(result.message);
      }
    } catch (error) {
      setStock(prev);
      toastActionError(error, "No se pudo actualizar el stock.");
    } finally {
      setLoading(false);
    }
  }

  if (editing) {
    return (
      // text-base at every width: iOS Safari zooms the page in, and does not
      // zoom back out, when it focuses a control with text under 16px. A phone
      // in landscape is already past `sm`, so the breakpoint is no guard.
      <Input
        ref={inputRef}
        type="number"
        min={0}
        value={inputValue}
        onChange={(e) => setInputValue(e.target.value)}
        onBlur={handleCommit}
        onKeyDown={(e) => {
          if (e.key === "Enter") handleCommit();
          if (e.key === "Escape") {
            setInputValue(String(stock));
            setEditing(false);
          }
        }}
        className="h-7 w-16 px-2 py-0 text-base"
        disabled={loading}
      />
    );
  }

  return (
    <Badge
      variant="outline"
      className={cn(
        "cursor-pointer tabular-nums",
        stock === 0
          ? "border-red-300 text-red-600 dark:border-red-800 dark:text-red-400"
          : isLowStock
            ? "border-amber-300 text-amber-600 dark:border-amber-800 dark:text-amber-400"
            : "border-green-300 text-green-600 dark:border-green-800 dark:text-green-400",
      )}
      onClick={handleBadgeClick}
    >
      {stock}
    </Badge>
  );
}

function ActionsCell({ product }: { product: BaseProductWithImages }) {
  const [openDelete, setOpenDelete] = useState(false);

  return (
    <div className="flex items-center gap-1">
      <Button asChild variant="ghost" size="icon" className="h-8 w-8">
        <Link
          href={`/dashboard/store/products/${product.id}/edit`}
          aria-label={`Editar ${product.name}`}
        >
          <EditIcon className="h-4 w-4" />
        </Link>
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8 text-destructive hover:text-destructive"
        aria-label={`Eliminar ${product.name}`}
        onClick={() => setOpenDelete(true)}
      >
        <Trash2Icon className="h-4 w-4" />
      </Button>
      <DeleteProductModal
        product={product}
        open={openDelete}
        setOpen={setOpenDelete}
      />
    </div>
  );
}

function DiscountCell({ product }: { product: ProductListRow }) {
  const discount = product.discount ?? 0;
  if (discount <= 0)
    return (
      <span className="text-muted-foreground">
        <span aria-hidden="true">—</span>
        <span className="sr-only">Sin descuento</span>
      </span>
    );

  const ended =
    product.discountEndsAt != null && product.discountEndsAt <= new Date();
  const window = formatDiscountWindow(
    product.discountStartsAt,
    product.discountEndsAt,
  );
  // What the listed price becomes while the discount runs.
  const finalPrice = priceWithDiscount(
    product.price,
    discount,
    product.discountUnit,
  );
  return (
    <div className="flex min-w-32 flex-col gap-0.5">
      <span
        className={cn(
          "font-medium tabular-nums",
          ended && "text-muted-foreground line-through",
        )}
      >
        {formatDiscount(discount, product.discountUnit)}
      </span>
      {finalPrice != null && !ended && (
        <span className="whitespace-nowrap text-sm tabular-nums">
          Queda en{" "}
          <span className="font-semibold">{formatMoney(finalPrice)}</span>
        </span>
      )}
      {window && (
        <span className="whitespace-normal text-xs text-muted-foreground">
          {ended ? "Ya terminó. " : ""}
          {window}
        </span>
      )}
    </div>
  );
}

export const columns: ColumnDef<ProductListRow>[] = [
  {
    accessorKey: "image",
    header: () => <span>{columnTitles.image}</span>,
    cell: ({ row }) => {
      const mainImage = row.original.images.find((img) => img.isMain);
      const firstImage = row.original.images[0];
      const imageUrl = mainImage?.imageUrl ?? firstImage?.imageUrl;

      return imageUrl ? (
        <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-md border">
          <Image
            src={imageUrl}
            alt={row.original.name}
            fill
            className="object-cover"
          />
        </div>
      ) : (
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md border bg-muted text-xs text-muted-foreground">
          —
        </div>
      );
    },
    enableSorting: false,
  },
  {
    accessorKey: "name",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={columnTitles.name} />
    ),
  },
  {
    accessorKey: "storeCategory",
    header: ({ column }) => (
      <DataTableColumnHeader
        column={column}
        title={columnTitles.storeCategory}
      />
    ),
    cell: ({ row }) => (
      <Badge variant="outline">
        {getStoreCategoryBadgeLabel(row.original.storeCategory)}
      </Badge>
    ),
  },
  {
    id: "productCategory",
    accessorFn: (row) => row.productCategoryName ?? "",
    header: ({ column }) => (
      <DataTableColumnHeader
        column={column}
        title={columnTitles.productCategory}
      />
    ),
    cell: ({ row }) =>
      row.original.productCategoryName ? (
        <span className="break-words">{row.original.productCategoryName}</span>
      ) : (
        <span className="text-muted-foreground">Sin categoría</span>
      ),
    filterFn: (row, _columnId, filterValue: string[]) =>
      matchesProductCategory(row.original, filterValue),
  },
  {
    // Hidden unless the admin turns it on; it exists so the list can be
    // filtered by collection.
    id: "collections",
    accessorFn: (row) => row.collectionNames.join(", "),
    header: () => <span>{columnTitles.collections}</span>,
    cell: ({ row }) =>
      row.original.collectionNames.length > 0 ? (
        <span className="break-words">
          {row.original.collectionNames.join(", ")}
        </span>
      ) : (
        <span className="text-muted-foreground">Ninguna</span>
      ),
    filterFn: (row, _columnId, filterValue: string[]) =>
      matchesCollection(row.original, filterValue),
    enableSorting: false,
  },
  {
    accessorKey: "price",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={columnTitles.price} />
    ),
    cell: ({ row }) => (
      <span className="tabular-nums">{formatMoney(row.original.price)}</span>
    ),
  },
  {
    accessorKey: "discount",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={columnTitles.discount} />
    ),
    cell: ({ row }) => <DiscountCell product={row.original} />,
  },
  {
    accessorKey: "stock",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={columnTitles.stock} />
    ),
    cell: ({ row }) => <StockCell product={row.original} />,
    filterFn: (row, _columnId, filterValue: string[]) =>
      matchesStockState(row.original, filterValue),
  },
  {
    accessorKey: "status",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={columnTitles.status} />
    ),
    cell: ({ row }) => (
      <Badge variant="outline">
        {STATUS_LABELS[row.original.status] ?? row.original.status}
      </Badge>
    ),
    filterFn: (row, _columnId, filterValue: string[]) => {
      if (filterValue.length === 0) return true;
      return filterValue.includes(row.original.status);
    },
  },
  {
    accessorKey: "isFeatured",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={columnTitles.isFeatured} />
    ),
    cell: ({ row }) =>
      row.original.isFeatured ? (
        <StarIcon className="h-4 w-4 text-amber-500 fill-amber-500" />
      ) : null,
  },
  {
    accessorKey: "isVisible",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={columnTitles.isVisible} />
    ),
    cell: ({ row }) => <VisibilityToggle product={row.original} />,
  },
  {
    accessorKey: "actions",
    header: () => null,
    cell: ({ row }) => <ActionsCell product={row.original} />,
    enableSorting: false,
    enableHiding: false,
  },
];
