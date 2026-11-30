"use client";

import { ArrowLeftIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";

import ProductSheetTable from "@/app/components/products/bulk/product-sheet-table";
import SheetLeaveDialog from "@/app/components/products/bulk/sheet-leave-dialog";
import { Button } from "@/app/components/ui/button";
import { toastActionError } from "@/app/lib/errors/action-error";
import { saveProductSheet } from "@/app/lib/products/bulk-actions";
import {
  applyDraftToProducts,
  buildSheetPatch,
  changedSheetCells,
  describeSheetError,
  sheetCellKey,
  toSheetDraft,
  type CollectionOption,
  type ProductDraft,
  type SheetCategoryOption,
  type SheetCellError,
  type SheetDraft,
  type SheetProduct,
  type VariantDraft,
} from "@/app/lib/products/bulk-edit";

/** How many problems the header spells out before it counts the rest. */
const LISTED_ERRORS = 4;

const subscribeNever = () => () => {};

type ProductSheetProps = {
  products: SheetProduct[];
  categories: SheetCategoryOption[];
  collections: CollectionOption[];
  /** Ids from the link that no longer exist. */
  missingCount: number;
  backHref: string;
};

/**
 * The full-screen spreadsheet for a selection of products. It covers the
 * site's own navigation, so the only ways out are its buttons, which ask
 * before unsaved changes are lost.
 */
export default function ProductSheet({
  products,
  categories,
  collections,
  missingCount,
  backHref,
}: ProductSheetProps) {
  const router = useRouter();
  const [rows, setRows] = useState(products);
  const [baseline, setBaseline] = useState(() => toSheetDraft(products));
  const [draft, setDraft] = useState(baseline);
  const [errors, setErrors] = useState<SheetCellError[]>([]);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState<"leave" | "discard" | null>(
    null,
  );
  // The overlay is portaled to <body>, which only exists in the browser.
  const mounted = useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );

  const changeCount = useMemo(
    () => changedSheetCells(rows, baseline, draft).length,
    [rows, baseline, draft],
  );
  const errorsByCell = useMemo(
    () => new Map(errors.map((error) => [sheetCellKey(error), error.message])),
    [errors],
  );
  const dirty = changeCount > 0;

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  useEffect(() => {
    // The page under the overlay must not scroll behind it.
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  const changeProduct = useCallback(
    (productId: number, patch: Partial<ProductDraft>) =>
      setDraft((current) => ({
        ...current,
        products: {
          ...current.products,
          [productId]: { ...current.products[productId], ...patch },
        },
      })),
    [],
  );
  const changeVariant = useCallback(
    (variantId: number, patch: Partial<VariantDraft>) =>
      setDraft((current) => ({
        ...current,
        variants: {
          ...current.variants,
          [variantId]: { ...current.variants[variantId], ...patch },
        },
      })),
    [],
  );
  const fillColumn = useCallback(
    (patch: Partial<ProductDraft>) =>
      setDraft((current) => {
        const next: SheetDraft["products"] = {};
        for (const [id, row] of Object.entries(current.products))
          next[Number(id)] = { ...row, ...patch };
        return { ...current, products: next };
      }),
    [],
  );

  function focusCell(error: SheetCellError) {
    document
      .querySelector<HTMLElement>(`[data-sheet-key="${sheetCellKey(error)}"]`)
      ?.focus();
  }

  function reject(found: SheetCellError[], message: string) {
    setErrors(found);
    toast.error(message);
    // After the render that paints the errors.
    if (found[0]) requestAnimationFrame(() => focusCell(found[0]));
  }

  async function save() {
    const { patch, errors: found } = buildSheetPatch(rows, baseline, draft, {
      categorySections: new Map(
        categories.map((category) => [category.id, category.storeCategory]),
      ),
      collectionIds: new Set(collections.map((collection) => collection.id)),
    });
    if (found.length > 0) {
      reject(
        found,
        found.length === 1
          ? describeSheetError(found[0])
          : `Hay ${found.length} celdas con problemas. No se guardó nada.`,
      );
      return;
    }

    setSaving(true);
    try {
      const result = await saveProductSheet(patch);
      if (!result.success) {
        reject(result.errors ?? [], result.message);
        return;
      }
      const saved = applyDraftToProducts(rows, draft);
      const savedDraft = toSheetDraft(saved);
      setRows(saved);
      setBaseline(savedDraft);
      setDraft(savedDraft);
      setErrors([]);
      toast.success(result.message);
    } catch (error) {
      toastActionError(error, "No se pudieron guardar los cambios.");
    } finally {
      setSaving(false);
    }
  }

  function leave() {
    if (dirty) setConfirming("leave");
    else router.push(backHref);
  }

  if (!mounted) return null;

  const productLabel =
    rows.length === 1 ? "1 producto" : `${rows.length} productos`;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Editar productos en planilla"
      className="fixed inset-0 z-50 flex flex-col bg-background pt-[env(safe-area-inset-top)]"
    >
      <header className="flex flex-col gap-2 px-3 py-3 md:px-6">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={leave}
            disabled={saving}
          >
            <ArrowLeftIcon aria-hidden="true" className="mr-1 h-4 w-4" />
            Productos
          </Button>
          <div className="min-w-0 flex-1 basis-40">
            <h1 className="text-base font-semibold md:text-lg">
              Editando {productLabel}
            </h1>
            <p
              role="status"
              className="text-sm text-muted-foreground tabular-nums"
            >
              {changeCount === 0
                ? "Sin cambios por guardar"
                : changeCount === 1
                  ? "1 cambio sin guardar"
                  : `${changeCount} cambios sin guardar`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!dirty || saving}
              onClick={() => setConfirming("discard")}
            >
              Descartar
            </Button>
            <Button
              type="button"
              size="sm"
              wrap
              disabled={!dirty || saving}
              onClick={save}
            >
              {saving
                ? "Guardando…"
                : changeCount === 0
                  ? "Guardar"
                  : changeCount === 1
                    ? "Guardar 1 cambio"
                    : `Guardar ${changeCount} cambios`}
            </Button>
          </div>
        </div>

        {missingCount > 0 && (
          <p className="text-sm text-muted-foreground">
            {missingCount === 1
              ? "1 producto de la selección ya no existe y no aparece acá."
              : `${missingCount} productos de la selección ya no existen y no aparecen acá.`}
          </p>
        )}

        {errors.length > 0 && (
          <div
            role="alert"
            className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm"
          >
            <p className="font-medium text-destructive">
              No se guardó nada. Corregí{" "}
              {errors.length === 1 ? "esta celda" : "estas celdas"} y volvé a
              guardar:
            </p>
            <ul className="mt-1 flex flex-col gap-1">
              {errors.slice(0, LISTED_ERRORS).map((error) => (
                <li key={sheetCellKey(error)}>
                  <button
                    type="button"
                    className="break-words text-left underline underline-offset-2"
                    onClick={() => focusCell(error)}
                  >
                    {describeSheetError(error)}
                  </button>
                </li>
              ))}
            </ul>
            {errors.length > LISTED_ERRORS && (
              <p className="mt-1 text-muted-foreground">
                y {errors.length - LISTED_ERRORS} más, marcadas en la planilla.
              </p>
            )}
          </div>
        )}
      </header>

      <ProductSheetTable
        products={rows}
        baseline={baseline}
        draft={draft}
        categories={categories}
        collections={collections}
        errors={errorsByCell}
        onProductChange={changeProduct}
        onVariantChange={changeVariant}
        onFillColumn={fillColumn}
      />

      <footer className="px-3 py-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)] text-xs text-muted-foreground md:px-6">
        Tab y las flechas te mueven entre celdas; Enter baja una fila. Las
        variantes heredan el precio del producto salvo que tengan uno propio.
      </footer>

      <SheetLeaveDialog
        open={confirming !== null}
        onOpenChange={(open) => {
          if (!open) setConfirming(null);
        }}
        changeCount={changeCount}
        intent={confirming ?? "leave"}
        onConfirm={() => {
          if (confirming === "leave") {
            router.push(backHref);
            return;
          }
          setDraft(baseline);
          setErrors([]);
          setConfirming(null);
        }}
      />
    </div>,
    document.body,
  );
}
