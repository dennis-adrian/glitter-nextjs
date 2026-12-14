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
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  GripVerticalIcon,
  ImagePlusIcon,
  MoreHorizontalIcon,
  StarIcon,
  TextCursorInputIcon,
  Trash2Icon,
} from "lucide-react";
import Image from "next/image";
import { useId, useState } from "react";

import { Button } from "@/app/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/app/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/app/components/ui/dropdown-menu";
import { Input } from "@/app/components/ui/input";
import { Label } from "@/app/components/ui/label";
import { Progress } from "@/app/components/ui/progress";
import { cn } from "@/app/lib/utils";

export type ProductPhoto = {
  id: number;
  url: string;
  /** Alt text. */
  alt: string;
};

export const MAX_PHOTO_ALT_LENGTH = 200;

type ProductPhotosCardProps = {
  photos: ProductPhoto[];
  maxCount: number;
  maxSizeMb: number;
  uploadingName: string | null;
  uploadingProgress: number;
  queuedNames: string[];
  deletingIds: Set<number>;
  onReorder: (photos: ProductPhoto[]) => void;
  onAltChange: (id: number, alt: string) => void;
  onDelete: (id: number) => void;
  onFilesSelected: (event: React.ChangeEvent<HTMLInputElement>) => void;
};

const keepTilesStill = () => null;

const tileControlClasses =
  "flex size-8 items-center justify-center rounded-md bg-background/95 text-foreground shadow-sm transition-colors hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function PhotoTile({
  photo,
  index,
  total,
  deleting,
  onMove,
  onEditAlt,
  onDelete,
}: {
  photo: ProductPhoto;
  index: number;
  total: number;
  deleting: boolean;
  onMove: (to: number) => void;
  onEditAlt: () => void;
  onDelete: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
    isOver,
  } = useSortable({
    id: photo.id,
    disabled: deleting,
    attributes: { roleDescription: "foto ordenable" },
  });
  const isCover = index === 0;
  const label = isCover ? "la portada" : `la foto ${index + 1}`;

  return (
    <li
      ref={setNodeRef}
      // Translate only: the cover is a bigger tile, and a full transform
      // would stretch a small one into its shape while it passes over.
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        "relative aspect-square min-w-0 overflow-hidden rounded-lg border bg-muted",
        isCover && "col-span-2 row-span-2 border-2 border-primary",
        isDragging && "z-10 opacity-90 shadow-lg",
        // Where the photo would land. The other tiles stay put during a drag
        // (see the sorting strategy), so this is the only cue.
        isOver && !isDragging && "ring-2 ring-primary ring-offset-2",
        deleting && "opacity-50",
      )}
    >
      <Image
        src={photo.url}
        alt={photo.alt}
        fill
        className="object-cover"
        sizes={
          isCover
            ? "(max-width: 640px) 66vw, 360px"
            : "(max-width: 640px) 33vw, 180px"
        }
      />
      {/* Only the handle takes over touch, so the rest of the tile scrolls the page. */}
      <button
        type="button"
        className={cn(
          tileControlClasses,
          "absolute left-1.5 top-1.5 w-auto gap-0.5 px-1.5 text-xs font-semibold tabular-nums touch-none cursor-grab active:cursor-grabbing",
          isCover && "bg-primary text-primary-foreground hover:bg-primary",
        )}
        aria-label={`Arrastrar ${label} para cambiar el orden`}
        title="Arrastrar para reordenar"
        {...attributes}
        {...listeners}
      >
        <GripVerticalIcon className="size-4 shrink-0" aria-hidden="true" />
        <span aria-hidden="true">{isCover ? "Portada" : index + 1}</span>
      </button>
      {!deleting && (
        <DropdownMenu>
          <DropdownMenuTrigger
            className={cn(tileControlClasses, "absolute right-1.5 top-1.5")}
            aria-label={`Opciones de ${label}`}
          >
            <MoreHorizontalIcon className="size-4" aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {!isCover && (
              <DropdownMenuItem onSelect={() => onMove(0)}>
                <StarIcon className="mr-2 size-4" aria-hidden="true" />
                Usar como portada
              </DropdownMenuItem>
            )}
            {index > 0 && (
              <DropdownMenuItem onSelect={() => onMove(index - 1)}>
                <ArrowLeftIcon className="mr-2 size-4" aria-hidden="true" />
                Mover antes
              </DropdownMenuItem>
            )}
            {index < total - 1 && (
              <DropdownMenuItem onSelect={() => onMove(index + 1)}>
                <ArrowRightIcon className="mr-2 size-4" aria-hidden="true" />
                Mover después
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onSelect={onEditAlt}>
              <TextCursorInputIcon className="mr-2 size-4" aria-hidden="true" />
              Texto alternativo
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onSelect={onDelete}
            >
              <Trash2Icon className="mr-2 size-4" aria-hidden="true" />
              Eliminar
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {photo.alt.trim() && (
        <span
          className="absolute bottom-1.5 left-1.5 rounded bg-background/95 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide shadow-sm"
          title={`Texto alternativo: ${photo.alt}`}
        >
          Alt
        </span>
      )}
    </li>
  );
}

function PendingTile({ name, progress }: { name: string; progress: number }) {
  return (
    <li className="flex aspect-square min-w-0 flex-col items-center justify-center gap-2 rounded-lg border bg-muted p-2">
      <p className="w-full truncate text-center text-xs text-muted-foreground">
        {name}
      </p>
      <Progress value={progress} className="h-1.5" />
    </li>
  );
}

/**
 * The product's gallery. The order on screen is the order in the store, and
 * the first photo is the cover: there is no separate "main photo" to pick.
 */
export default function ProductPhotosCard({
  photos,
  maxCount,
  maxSizeMb,
  uploadingName,
  uploadingProgress,
  queuedNames,
  deletingIds,
  onReorder,
  onAltChange,
  onDelete,
  onFilesSelected,
}: ProductPhotosCardProps) {
  const [altPhotoId, setAltPhotoId] = useState<number | null>(null);
  const [altDraft, setAltDraft] = useState("");
  const [announcement, setAnnouncement] = useState("");
  // dnd-kit numbers its own ids, and the server's count differs from the
  // browser's: a fixed one keeps the two renders the same.
  const dndId = useId();
  const altPhoto = photos.find((photo) => photo.id === altPhotoId) ?? null;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const total = photos.length + (uploadingName ? 1 : 0) + queuedNames.length;
  const canAddMore = total < maxCount;

  function move(from: number, to: number) {
    if (from === to || from < 0 || to < 0 || to >= photos.length) return;
    onReorder(arrayMove(photos, from, to));
    setAnnouncement(
      to === 0
        ? "La foto ahora es la portada."
        : `Foto movida a la posición ${to + 1} de ${photos.length}.`,
    );
  }

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    move(
      photos.findIndex((photo) => photo.id === active.id),
      photos.findIndex((photo) => photo.id === over.id),
    );
  }

  return (
    <section className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="text-base font-semibold">Fotos</h3>
        <p className="text-xs text-muted-foreground">
          {photos.length} de {maxCount} · hasta {maxSizeMb} MB cada una
        </p>
      </div>
      <p className="text-sm text-muted-foreground break-words">
        La primera foto es la portada: es la que se ve en el catálogo y al
        compartir el enlace. Arrastrá una foto desde su esquina para cambiar el
        orden, o usá su menú.
      </p>

      <DndContext
        id={dndId}
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <SortableContext
          items={photos.map((photo) => photo.id)}
          // No tile moves aside during a drag. The stock strategies assume
          // equal tiles and slide the small ones over the cover, which is
          // four times their size.
          strategy={keepTilesStill}
        >
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {photos.map((photo, index) => (
              <PhotoTile
                key={photo.id}
                photo={photo}
                index={index}
                total={photos.length}
                deleting={deletingIds.has(photo.id)}
                onMove={(to) => move(index, to)}
                onEditAlt={() => {
                  setAltDraft(photo.alt);
                  setAltPhotoId(photo.id);
                }}
                onDelete={() => onDelete(photo.id)}
              />
            ))}
            {uploadingName && (
              <PendingTile name={uploadingName} progress={uploadingProgress} />
            )}
            {queuedNames.map((name, index) => (
              <PendingTile key={`${name}-${index}`} name={name} progress={0} />
            ))}
            {canAddMore && (
              <li
                className={cn(
                  "min-w-0",
                  // An empty gallery shows one wide drop zone, not a lone tile.
                  total === 0 ? "col-span-full" : "aspect-square",
                )}
              >
                <label
                  className={cn(
                    "flex h-full cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed p-2 text-center text-xs text-muted-foreground transition-colors hover:bg-muted/50 focus-within:ring-2 focus-within:ring-ring",
                    total === 0 && "min-h-32 text-sm",
                  )}
                >
                  <ImagePlusIcon className="size-5" aria-hidden="true" />
                  {total === 0 ? "Agregar fotos" : "Agregar"}
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="sr-only"
                    onChange={onFilesSelected}
                  />
                </label>
              </li>
            )}
          </ul>
        </SortableContext>
      </DndContext>
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>

      <Dialog
        open={altPhoto !== null}
        onOpenChange={(open) => {
          if (!open) setAltPhotoId(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Texto alternativo</DialogTitle>
            <DialogDescription>
              Describí lo que se ve en la foto. Lo leen los lectores de pantalla
              y los buscadores, y aparece si la foto no carga.
            </DialogDescription>
          </DialogHeader>
          {altPhoto && (
            <div className="flex min-w-0 items-start gap-3">
              <span className="relative size-20 shrink-0 overflow-hidden rounded-md border bg-muted">
                <Image
                  src={altPhoto.url}
                  alt=""
                  fill
                  sizes="80px"
                  className="object-cover"
                />
              </span>
              <div className="grid min-w-0 flex-1 gap-2">
                <Label htmlFor="product-photo-alt">
                  Descripción de la foto
                </Label>
                <Input
                  id="product-photo-alt"
                  value={altDraft}
                  maxLength={MAX_PHOTO_ALT_LENGTH}
                  placeholder="Ej: Calendario colgado en una pared"
                  onChange={(event) => setAltDraft(event.target.value)}
                  onKeyDown={(event) => {
                    // Enter would submit the product form around the dialog.
                    if (event.key !== "Enter") return;
                    event.preventDefault();
                    onAltChange(altPhoto.id, altDraft.trim());
                    setAltPhotoId(null);
                  }}
                />
                <p className="text-xs text-muted-foreground">
                  {altDraft.length} / {MAX_PHOTO_ALT_LENGTH}
                </p>
              </div>
            </div>
          )}
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setAltPhotoId(null)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={() => {
                if (altPhoto) onAltChange(altPhoto.id, altDraft.trim());
                setAltPhotoId(null);
              }}
            >
              Listo
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
