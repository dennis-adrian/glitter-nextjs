"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDownToLineIcon,
  ArrowUpToLineIcon,
  GripVerticalIcon,
} from "lucide-react";
import Image from "next/image";

import MediaPlaceholder from "@/app/components/atoms/media-placeholder";
import type { ShowcaseProduct } from "@/app/lib/products/ordering-definitions";
import { cn } from "@/app/lib/utils";

type ShowcaseProductCardProps = {
  product: ShowcaseProduct;
  position: number;
  total: number;
  disabled: boolean;
  onMoveFirst: () => void;
  onMoveLast: () => void;
};

const controlClasses =
  "flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-disabled:cursor-default aria-disabled:opacity-40 aria-disabled:hover:bg-transparent aria-disabled:hover:text-muted-foreground";

export default function ShowcaseProductCard({
  product,
  position,
  total,
  disabled,
  onMoveFirst,
  onMoveLast,
}: ShowcaseProductCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: product.id,
    disabled,
    attributes: { roleDescription: "producto ordenable" },
  });

  const isFirst = position === 1;
  const isLast = position === total;
  const notes = [
    product.isVisible ? null : "Oculto",
    product.outOfStock ? "Agotado" : null,
  ].filter(Boolean);

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "relative flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card",
        isDragging && "z-10 opacity-90 shadow-lg",
      )}
    >
      <div className="relative aspect-square bg-muted">
        {product.imageUrl ? (
          <Image
            src={product.imageUrl}
            alt=""
            fill
            className={cn(
              "object-cover",
              (!product.isVisible || product.outOfStock) && "opacity-60",
            )}
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 20vw"
          />
        ) : (
          <MediaPlaceholder className="rounded-none border-0" />
        )}
        <span
          aria-hidden="true"
          className="absolute left-2 top-2 flex h-6 min-w-6 items-center justify-center rounded-md bg-background/95 px-1.5 text-xs font-semibold tabular-nums shadow-sm"
        >
          {position}
        </span>
      </div>
      <div className="min-w-0 flex-1 space-y-0.5 p-2">
        <p className="break-words text-sm font-medium leading-snug">
          <span className="sr-only">Posición {position}: </span>
          {product.name}
        </p>
        {notes.length ? (
          <p className="text-xs text-muted-foreground">{notes.join(" · ")}</p>
        ) : null}
      </div>
      <div className="flex items-center justify-between gap-1 border-t p-1">
        {/* Only the handle takes over touch, so the rest of the card scrolls the page. */}
        <button
          type="button"
          className={cn(
            controlClasses,
            "touch-none cursor-grab active:cursor-grabbing",
          )}
          aria-label={`Arrastrar ${product.name}`}
          title="Arrastrar para reordenar"
          {...attributes}
          {...listeners}
        >
          <GripVerticalIcon className="size-5" aria-hidden="true" />
        </button>
        <div className="flex items-center gap-1">
          {/* aria-disabled keeps keyboard focus on the button once the card
              reaches the end it moves to. */}
          <button
            type="button"
            className={controlClasses}
            aria-label={`Mover ${product.name} al principio`}
            aria-disabled={disabled || isFirst}
            title={isFirst ? "Ya es el primero" : "Mover al principio"}
            onClick={() => {
              if (!disabled && !isFirst) onMoveFirst();
            }}
          >
            <ArrowUpToLineIcon className="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            className={controlClasses}
            aria-label={`Mover ${product.name} al final`}
            aria-disabled={disabled || isLast}
            title={isLast ? "Ya es el último" : "Mover al final"}
            onClick={() => {
              if (!disabled && !isLast) onMoveLast();
            }}
          >
            <ArrowDownToLineIcon className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </li>
  );
}
