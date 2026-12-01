"use client";

import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";

import {
  buildShowcaseAnnouncements,
  positionMessage,
  showcaseScreenReaderInstructions,
} from "@/app/components/store/showcase/announcements";
import ShowcaseContextPicker from "@/app/components/store/showcase/showcase-context-picker";
import ShowcaseDiscardDialog from "@/app/components/store/showcase/showcase-discard-dialog";
import ShowcaseProductCard from "@/app/components/store/showcase/showcase-product-card";
import ShowcaseSaveBar from "@/app/components/store/showcase/showcase-save-bar";
import { Alert, AlertDescription, AlertTitle } from "@/app/components/ui/alert";
import { Button } from "@/app/components/ui/button";
import { toastActionError } from "@/app/lib/errors/action-error";
import {
  saveCategoryProductOrder,
  saveCollectionProductOrder,
} from "@/app/lib/products/ordering";
import {
  showcaseContextHref,
  type ShowcaseContext,
  type ShowcaseContextGroup,
  type ShowcaseProduct,
} from "@/app/lib/products/ordering-definitions";

type ShowcaseOrderEditorProps = {
  groups: ShowcaseContextGroup[];
  context: ShowcaseContext;
  /** The context's products in their saved order. */
  products: ShowcaseProduct[];
};

/** Past this many cards the save bar is repeated under the grid. */
const LONG_GRID = 8;

export default function ShowcaseOrderEditor({
  groups,
  context,
  products,
}: ShowcaseOrderEditorProps) {
  const router = useRouter();
  const [items, setItems] = useState(products);
  const [saved, setSaved] = useState(products);
  const [previousProducts, setPreviousProducts] = useState(products);
  const [stale, setStale] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [pendingContext, setPendingContext] = useState<ShowcaseContext | null>(
    null,
  );
  const [saving, startSaving] = useTransition();
  const [navigating, startNavigating] = useTransition();

  // Fresh server data (after a save or a reload) replaces what is on screen.
  if (products !== previousProducts) {
    setPreviousProducts(products);
    setSaved(products);
    setItems(products);
    setStale(false);
  }

  const dirty = items.some((item, index) => item.id !== saved[index]?.id);

  // Closing or reloading the tab with an unsaved order asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const announcements = useMemo(
    () => buildShowcaseAnnouncements(items),
    [items],
  );

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = items.findIndex((item) => item.id === active.id);
    const to = items.findIndex((item) => item.id === over.id);
    if (from < 0 || to < 0) return;
    setItems(arrayMove(items, from, to));
  }

  function moveTo(product: ShowcaseProduct, to: number) {
    const from = items.findIndex((item) => item.id === product.id);
    if (from < 0 || from === to) return;
    setItems(arrayMove(items, from, to));
    setAnnouncement(positionMessage(product.name, to + 1, items.length));
  }

  function goTo(next: ShowcaseContext) {
    startNavigating(() => {
      router.push(showcaseContextHref(next));
    });
  }

  function save() {
    const orderedIds = items.map((item) => item.id);
    startSaving(async () => {
      try {
        const result =
          context.kind === "collection"
            ? await saveCollectionProductOrder({
                collectionId: context.collectionId,
                orderedIds,
              })
            : await saveCategoryProductOrder({
                storeCategory: context.storeCategory,
                productCategoryId: context.productCategoryId,
                orderedIds,
              });
        if (!result.success) {
          if (result.stale) setStale(true);
          else toast.error(result.message);
          return;
        }
        toast.success(result.message);
        // The action revalidates this page; until its data lands, what is on
        // screen is what was saved.
        setSaved(items);
        router.refresh();
      } catch (error) {
        toastActionError(error, "No se pudo guardar el orden.");
      }
    });
  }

  const saveBar = (
    <ShowcaseSaveBar
      dirty={dirty}
      saving={saving}
      blockedReason={
        stale ? "Recargá los productos antes de guardar." : undefined
      }
      onSave={save}
      onReset={() => {
        setItems(saved);
        setAnnouncement("Se deshicieron los cambios.");
      }}
    />
  );

  return (
    <div className="space-y-4">
      <ShowcaseContextPicker
        groups={groups}
        active={context}
        disabled={saving || navigating}
        onSelect={(next) => {
          if (dirty) setPendingContext(next);
          else goTo(next);
        }}
      />

      {stale ? (
        <Alert variant="destructive">
          <AlertTitle>Los productos de esta lista cambiaron</AlertTitle>
          <AlertDescription className="space-y-3">
            <p>
              Alguien agregó, quitó o movió un producto mientras ordenabas.
              Recargá la lista para ver cómo quedó; el orden que armaste no se
              guardó.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => router.refresh()}
            >
              Recargar productos
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      {items.length === 0 ? (
        <p className="rounded-xl border p-8 text-center text-sm text-muted-foreground">
          Esta lista todavía no tiene productos para ordenar.
        </p>
      ) : (
        <>
          {saveBar}
          <p className="text-sm text-muted-foreground">
            Arrastrá cada producto desde su manija, o usá los botones para
            mandarlo al principio o al final. El número es la posición en la
            tienda.
          </p>
          <DndContext
            // A fixed id: dnd-kit's own counter differs between the server
            // and the browser, which breaks hydration of `aria-describedby`.
            id="showcase-order"
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
            accessibility={{
              announcements,
              screenReaderInstructions: showcaseScreenReaderInstructions,
            }}
          >
            <SortableContext
              items={items.map((item) => item.id)}
              strategy={rectSortingStrategy}
            >
              <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {items.map((product, index) => (
                  <ShowcaseProductCard
                    key={product.id}
                    product={product}
                    position={index + 1}
                    total={items.length}
                    disabled={saving || stale}
                    onMoveFirst={() => moveTo(product, 0)}
                    onMoveLast={() => moveTo(product, items.length - 1)}
                  />
                ))}
              </ol>
            </SortableContext>
          </DndContext>
          {items.length > LONG_GRID ? saveBar : null}
        </>
      )}

      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>

      <ShowcaseDiscardDialog
        open={pendingContext !== null}
        onCancel={() => setPendingContext(null)}
        onDiscard={() => {
          const next = pendingContext;
          setPendingContext(null);
          if (next) goTo(next);
        }}
      />
    </div>
  );
}
