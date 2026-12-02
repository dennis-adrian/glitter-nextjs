"use client";

import {
  BadgePercentIcon,
  EyeIcon,
  EyeOffIcon,
  FolderIcon,
  PercentIcon,
  StarIcon,
  StarOffIcon,
  TableIcon,
  TagIcon,
  Trash2Icon,
  WalletIcon,
  XIcon,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import BulkCategoryDialog from "@/app/components/products/bulk/bulk-category-dialog";
import BulkCampaignDialog from "@/app/components/products/bulk/bulk-campaign-dialog";
import BulkCollectionDialog from "@/app/components/products/bulk/bulk-collection-dialog";
import BulkDeleteDialog from "@/app/components/products/bulk/bulk-delete-dialog";
import BulkDiscountDialog from "@/app/components/products/bulk/bulk-discount-dialog";
import BulkPriceDialog from "@/app/components/products/bulk/bulk-price-dialog";
import { useBulkAction } from "@/app/components/products/bulk/use-bulk-action";
import { Button } from "@/app/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/app/components/ui/dropdown-menu";
import { bulkToggleProductVisibility } from "@/app/lib/products/actions";
import { bulkSetProductFeatured } from "@/app/lib/products/bulk-actions";
import {
  BULK_MAX_PRODUCTS,
  bulkEditHref,
  categoryActionBlockedReason,
  campaignActionBlockedReason,
  collectionActionBlockedReason,
  type CampaignOption,
  type CollectionOption,
  type ProductListRow,
  type SheetCategoryOption,
} from "@/app/lib/products/bulk-edit";
import { cn } from "@/lib/utils";

type DialogKey =
  | "price"
  | "discount"
  | "category"
  | "collection"
  | "campaign"
  | "delete";

type BarAction = {
  key: string;
  label: string;
  icon: LucideIcon;
  /** Why it cannot run on this selection; the control stays, disabled. */
  blocked?: string | null;
  destructive?: boolean;
  separated?: boolean;
} & ({ href: string } | { onSelect: () => void });

type ProductsBulkBarProps = {
  selected: ProductListRow[];
  categories: SheetCategoryOption[];
  collections: CollectionOption[];
  campaigns: CampaignOption[];
  onClear: () => void;
  /**
   * `inline` sits above the table, which keeps itself inside the viewport.
   * `floating` pins to the bottom of the screen, over a list that scrolls
   * with the page.
   */
  placement: "inline" | "floating";
};

export default function ProductsBulkBar({
  selected,
  categories,
  collections,
  campaigns,
  onClear,
  placement,
}: ProductsBulkBarProps) {
  const [dialog, setDialog] = useState<DialogKey | null>(null);
  const { pending, run } = useBulkAction(onClear);

  // A dialog that is open keeps the bar, and itself, mounted while the
  // selection it was opened for is cleared underneath it.
  if (selected.length === 0 && dialog === null) return null;

  const ids = selected.map((row) => row.id);
  const count = selected.length;
  const overLimit =
    count > BULK_MAX_PRODUCTS
      ? `Elegí hasta ${BULK_MAX_PRODUCTS} productos por vez.`
      : null;

  function setVisibility(visible: boolean) {
    void run(
      () => bulkToggleProductVisibility(ids, visible),
      "No se pudo actualizar la visibilidad.",
    );
  }

  function setFeatured(isFeatured: boolean) {
    void run(
      () => bulkSetProductFeatured({ ids, isFeatured }),
      "No se pudo cambiar el destacado.",
    );
  }

  const actions: BarAction[] = [
    {
      key: "price",
      label: "Precio",
      icon: WalletIcon,
      blocked: overLimit,
      onSelect: () => setDialog("price"),
    },
    {
      key: "discount",
      label: "Descuento",
      icon: PercentIcon,
      blocked: overLimit,
      onSelect: () => setDialog("discount"),
    },
    {
      key: "category",
      label: "Categoría",
      icon: TagIcon,
      blocked: overLimit ?? categoryActionBlockedReason(selected),
      onSelect: () => setDialog("category"),
    },
    {
      key: "collection",
      label: "Colección",
      icon: FolderIcon,
      blocked: overLimit ?? collectionActionBlockedReason(selected),
      onSelect: () => setDialog("collection"),
    },
    {
      key: "campaign",
      label: "Campaña",
      icon: BadgePercentIcon,
      blocked: overLimit ?? campaignActionBlockedReason(selected),
      onSelect: () => setDialog("campaign"),
    },
    {
      key: "show",
      label: "Mostrar",
      icon: EyeIcon,
      separated: true,
      onSelect: () => setVisibility(true),
    },
    {
      key: "hide",
      label: "Ocultar",
      icon: EyeOffIcon,
      onSelect: () => setVisibility(false),
    },
    {
      key: "feature",
      label: "Destacar",
      icon: StarIcon,
      blocked: overLimit,
      separated: true,
      onSelect: () => setFeatured(true),
    },
    {
      key: "unfeature",
      label: "Quitar destacado",
      icon: StarOffIcon,
      blocked: overLimit,
      onSelect: () => setFeatured(false),
    },
    {
      key: "sheet",
      label: "Editar en planilla",
      icon: TableIcon,
      blocked: overLimit,
      separated: true,
      href: bulkEditHref(ids),
    },
    {
      key: "delete",
      label: "Eliminar",
      icon: Trash2Icon,
      destructive: true,
      separated: true,
      onSelect: () => setDialog("delete"),
    },
  ];
  const blockedNotes = actions.filter((action) => action.blocked);
  const countLabel = `${count} seleccionado${count === 1 ? "" : "s"}`;
  const dialogProps = {
    open: true,
    onOpenChange: (open: boolean) => {
      if (!open) setDialog(null);
    },
    selected,
    onDone: onClear,
  };

  return (
    <>
      {count > 0 && placement === "inline" && (
        <div
          role="region"
          aria-label="Acciones para los productos seleccionados"
          className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-2"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-1 text-sm font-medium tabular-nums">
              {countLabel}
            </span>
            {actions.map((action) => {
              const Icon = action.icon;
              const className = cn(
                action.destructive &&
                  "border-destructive/30 text-destructive hover:bg-destructive/10",
              );
              const content = (
                <>
                  <Icon aria-hidden="true" className="mr-1 h-4 w-4" />
                  {action.label}
                </>
              );
              return "href" in action && !action.blocked ? (
                <Button
                  key={action.key}
                  asChild
                  size="sm"
                  variant="outline"
                  className={className}
                >
                  <Link href={action.href}>{content}</Link>
                </Button>
              ) : (
                <Button
                  key={action.key}
                  type="button"
                  size="sm"
                  variant="outline"
                  className={className}
                  disabled={pending || Boolean(action.blocked)}
                  aria-describedby={
                    action.blocked ? `bulk-blocked-${action.key}` : undefined
                  }
                  onClick={"onSelect" in action ? action.onSelect : undefined}
                >
                  {content}
                </Button>
              );
            })}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="ml-auto"
              onClick={onClear}
            >
              <XIcon aria-hidden="true" className="mr-1 h-4 w-4" />
              Quitar selección
            </Button>
          </div>
          {blockedNotes.length > 0 && (
            <ul className="flex flex-col gap-0.5 px-1 text-xs text-muted-foreground">
              {blockedNotes.map((action) => (
                <li key={action.key} id={`bulk-blocked-${action.key}`}>
                  <span className="font-medium">{action.label}:</span>{" "}
                  {action.blocked}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {count > 0 && placement === "floating" && (
        <div
          role="region"
          aria-label="Acciones para los productos seleccionados"
          className="fixed inset-x-3 bottom-[calc(var(--app-bottom-chrome,0px)+env(safe-area-inset-bottom)+0.75rem)] z-40 mx-auto flex max-w-md items-center gap-2 rounded-full border bg-background py-1.5 pl-4 pr-1.5 shadow-lg"
        >
          <span className="min-w-0 flex-1 text-sm font-medium tabular-nums">
            {countLabel}
          </span>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                size="sm"
                className="h-10"
                disabled={pending}
              >
                Acciones
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              side="top"
              className="max-h-[70dvh] w-64 overflow-y-auto"
            >
              {actions.map((action) => {
                const Icon = action.icon;
                const content = (
                  <>
                    <Icon
                      aria-hidden="true"
                      className="mt-0.5 h-4 w-4 shrink-0"
                    />
                    <span className="flex min-w-0 flex-col">
                      {action.label}
                      {action.blocked && (
                        <span className="whitespace-normal text-xs text-muted-foreground">
                          {action.blocked}
                        </span>
                      )}
                    </span>
                  </>
                );
                const itemClass = cn(
                  "items-start gap-2 py-2.5",
                  action.destructive &&
                    "text-destructive focus:text-destructive",
                  // Radix dims a disabled item; the reason has to stay readable.
                  action.blocked &&
                    "data-[disabled]:opacity-100 [&>svg]:opacity-50",
                );
                return (
                  <div key={action.key}>
                    {action.separated && <DropdownMenuSeparator />}
                    {"href" in action && !action.blocked ? (
                      <DropdownMenuItem asChild className={itemClass}>
                        <Link href={action.href}>{content}</Link>
                      </DropdownMenuItem>
                    ) : (
                      <DropdownMenuItem
                        className={itemClass}
                        disabled={Boolean(action.blocked)}
                        onSelect={
                          "onSelect" in action ? action.onSelect : undefined
                        }
                      >
                        {content}
                      </DropdownMenuItem>
                    )}
                  </div>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label="Quitar selección"
            onClick={onClear}
          >
            <XIcon aria-hidden="true" className="h-4 w-4" />
          </Button>
        </div>
      )}

      {dialog === "price" && <BulkPriceDialog {...dialogProps} />}
      {dialog === "discount" && <BulkDiscountDialog {...dialogProps} />}
      {dialog === "category" && (
        <BulkCategoryDialog {...dialogProps} categories={categories} />
      )}
      {dialog === "collection" && (
        <BulkCollectionDialog {...dialogProps} collections={collections} />
      )}
      {dialog === "campaign" && (
        <BulkCampaignDialog {...dialogProps} campaigns={campaigns} />
      )}
      {dialog === "delete" && <BulkDeleteDialog {...dialogProps} />}
    </>
  );
}
