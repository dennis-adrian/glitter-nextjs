"use client";

import {
  ChevronDownIcon,
  HashIcon,
  LayersIcon,
  SignpostIcon,
  TableIcon,
  TagIcon,
  Trash2Icon,
  Unlink2Icon,
  WalletIcon,
  XIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import {
  bulkUpdateStands,
  deleteStands,
  renumberStandsSequentially,
} from "@/app/api/stands/actions";
import {
  declareFullTablePairAction,
  dissolveFullTablePairAction,
  setFullTablePriceAction,
} from "@/app/lib/stands/pricing-actions";
import StandPriceDialog from "@/app/components/maps/admin/stand-price-dialog";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/app/components/ui/select";

import {
  CATEGORY_OPTIONS,
  CONFIRMATION_THRESHOLD,
  STAND_STATUS_OPTIONS,
  StandCategory,
  StandStatus,
  formatPrice,
  getCategoryLabel,
  standDisplayLabel,
} from "@/app/components/maps/admin/stand-manage/shared";

import type { StandRow } from "@/app/components/maps/admin/stand-manage/columns";
import {
  type FullTableInfo,
  fullTablePriceSelection,
  isBookedRow,
  rowsBookedAsTable,
} from "@/app/components/maps/admin/stand-manage/full-table";
import { toastActionError } from "@/app/lib/errors/action-error";
import type { StandOpening } from "@/app/lib/stands/stand-openings";

type Props = {
  festivalId: number;
  selectedIds: number[];
  selectedRows: StandRow[];
  fullTableByStandId: Map<number, FullTableInfo>;
  rowsById: Map<number, StandRow>;
  hasReservation: boolean;
  onCleared?: () => void;
  onDone?: () => void;
  onOptimisticStatus?: (ids: number[], status: StandStatus) => void;
  onOptimisticCategory?: (ids: number[], category: StandCategory) => void;
  onFailure?: () => void;
  /**
   * A save that opened reservable stands: the parent offers the notice, in
   * a dialog that outlives this menu (it unmounts once the selection clears).
   */
  onStandOpening?: (opening: StandOpening) => void;
};

type DialogKey =
  | null
  | "status"
  | "price"
  | "label"
  | "category"
  | "renumber"
  | "delete"
  | "declareFullTable"
  | "dissolveFullTable"
  | "fullTablePrice";

/**
 * A menu item that is never hidden: an action an admin cannot take right now
 * still says so, and says why, rather than disappearing and reading as a
 * feature that does not exist.
 */
function DisabledReason({ reason }: { reason: string }) {
  return (
    <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
      {reason}
    </span>
  );
}

function confirmationNote(count: number) {
  if (count <= CONFIRMATION_THRESHOLD) return null;
  return (
    <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
      Vas a aplicar este cambio a <strong>{count}</strong> espacios. Verifica
      antes de guardar.
    </p>
  );
}

export default function StandBulkActionsMenu({
  festivalId,
  selectedIds,
  selectedRows,
  fullTableByStandId,
  rowsById,
  hasReservation,
  onCleared,
  onDone,
  onOptimisticStatus,
  onOptimisticCategory,
  onFailure,
  onStandOpening,
}: Props) {
  const [dialog, setDialog] = useState<DialogKey>(null);
  const [pending, setPending] = useState(false);

  const [status, setStatus] = useState<StandStatus>("available");
  const [fullTablePrice, setFullTablePrice] = useState("");
  const [label, setLabel] = useState("");
  const [category, setCategory] = useState<StandCategory>("illustration");
  const [renumberStart, setRenumberStart] = useState(1);

  const count = selectedIds.length;

  /**
   * Every stand a price change has to touch: the selection, plus the companion
   * of any full-table half in it.
   *
   * A pair must end up with the same prices, so editing one half alone is
   * always refused. Widening the write here — and naming the companion in the
   * dialog — is what makes a paired stand repriceable from this table at all.
   */
  const priceTargets = useMemo(() => {
    const targets = new Map<number, StandRow>();
    for (const row of selectedRows) {
      targets.set(row.id, row);
      const companion = fullTableByStandId.get(row.id)?.companion;
      if (companion) targets.set(companion.id, companion);
    }
    return [...targets.values()];
  }, [selectedRows, fullTableByStandId]);

  const addedCompanions = useMemo(
    () => priceTargets.filter((row) => !selectedIds.includes(row.id)),
    [priceTargets, selectedIds],
  );

  const selectedFullTableGroupIds = useMemo(
    () => [
      ...new Set(
        selectedIds
          .map((id) => fullTableByStandId.get(id)?.groupId)
          .filter((id): id is number => id != null),
      ),
    ],
    [selectedIds, fullTableByStandId],
  );

  // A half booked on its own blocks neither declaring nor splitting; only a
  // reservation on both halves does (the server also refuses a live hold).
  const selectedBookedAsTable = useMemo(
    () => rowsBookedAsTable(selectedRows, rowsById.values()),
    [selectedRows, rowsById],
  );
  const bookedSelectedRows = useMemo(
    () => selectedRows.filter(isBookedRow),
    [selectedRows],
  );

  const declareReason = useMemo(() => {
    if (count !== 2) {
      return `Seleccioná exactamente dos espacios (llevás ${count}).`;
    }
    if (selectedFullTableGroupIds.length > 0) {
      return "Alguno de los espacios ya es mitad de una mesa completa.";
    }
    if (selectedBookedAsTable.length > 0) {
      return "Hay una reserva que ocupa dos espacios a la vez.";
    }
    return null;
  }, [count, selectedFullTableGroupIds, selectedBookedAsTable]);

  const dissolveGroupId = selectedFullTableGroupIds[0] ?? null;
  const dissolveMembers = useMemo(() => {
    if (dissolveGroupId == null) return [];
    return [...rowsById.values()].filter(
      (row) => fullTableByStandId.get(row.id)?.groupId === dissolveGroupId,
    );
  }, [dissolveGroupId, rowsById, fullTableByStandId]);
  const bookedDissolveMembers = useMemo(
    () => dissolveMembers.filter(isBookedRow),
    [dissolveMembers],
  );

  const dissolveReason = useMemo(() => {
    if (selectedFullTableGroupIds.length === 0) {
      return "Ningún espacio seleccionado es mitad de una mesa completa.";
    }
    if (selectedFullTableGroupIds.length > 1) {
      return "La selección abarca más de una mesa completa.";
    }
    return null;
  }, [selectedFullTableGroupIds]);

  const deleteReason = hasReservation
    ? "No se pueden eliminar espacios con reservas"
    : selectedFullTableGroupIds.length > 0
      ? "Separá la mesa completa antes de eliminar sus espacios."
      : null;

  const selectedFullTable =
    dissolveGroupId == null
      ? null
      : (fullTableByStandId.get(selectedIds[0]) ??
        [...fullTableByStandId.values()].find(
          (info) => info.groupId === dissolveGroupId,
        ) ??
        null);

  // Every selected stand must be a half of some table; the price then reaches
  // each table the selection touches, so a whole row of tables is one edit.
  const priceTableSelection = useMemo(
    () => fullTablePriceSelection(selectedIds, fullTableByStandId),
    [selectedIds, fullTableByStandId],
  );
  const priceTableReason = priceTableSelection.reason;
  const tablesToPrice = useMemo(() => {
    const members = new Map<number, StandRow[]>();
    for (const groupId of priceTableSelection.groupIds) {
      members.set(groupId, []);
    }
    for (const row of rowsById.values()) {
      const groupId = fullTableByStandId.get(row.id)?.groupId;
      if (groupId != null) members.get(groupId)?.push(row);
    }
    return priceTableSelection.groupIds.map((groupId) => {
      const rows = (members.get(groupId) ?? []).sort(
        (a, b) => a.standNumber - b.standNumber || a.id - b.id,
      );
      return {
        groupId,
        members: rows,
        fullTablePrice: rows[0]
          ? (fullTableByStandId.get(rows[0].id)?.fullTablePrice ?? null)
          : null,
      };
    });
  }, [priceTableSelection, rowsById, fullTableByStandId]);
  // Seed the field only when every table already agrees on a price; a mixed
  // selection starts empty rather than suggesting one of the old prices.
  const currentTablePrices = useMemo(
    () => new Set(tablesToPrice.map((table) => table.fullTablePrice)),
    [tablesToPrice],
  );
  const sharedCurrentTablePrice =
    currentTablePrices.size === 1 ? [...currentTablePrices][0] : null;

  async function runBulk(
    fn: () => Promise<{
      success: boolean;
      message: string;
      problems?: string[];
      opening?: StandOpening | null;
    }>,
    onSuccess?: () => void,
  ) {
    if (count === 0) return;
    setPending(true);
    try {
      const res = await fn();
      if (res.success) {
        toast.success(res.message);
        onSuccess?.();
        setDialog(null);
        onDone?.();
        if (res.opening) onStandOpening?.(res.opening);
      } else {
        // Every refusal reason at once, so one fix pass is enough.
        toast.error(
          res.problems?.length
            ? `${res.message} ${res.problems.join(" ")}`
            : res.message,
        );
        onFailure?.();
      }
    } catch (error) {
      toastActionError(error, "Error al aplicar el cambio. Intenta de nuevo.");
      onFailure?.();
    } finally {
      setPending(false);
    }
  }

  if (count === 0) return null;

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">
          {count} espacio{count !== 1 ? "s" : ""} seleccionado
          {count !== 1 ? "s" : ""}
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="secondary" size="sm" disabled={pending}>
                Editar selección
                <ChevronDownIcon className="ml-1 h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => setDialog("status")}>
                <SignpostIcon className="mr-2 h-4 w-4" />
                Cambiar estado
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setDialog("category")}>
                <LayersIcon className="mr-2 h-4 w-4" />
                Cambiar categoría
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setDialog("price")}>
                <WalletIcon className="mr-2 h-4 w-4" />
                Establecer precio
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setDialog("label")}>
                <TagIcon className="mr-2 h-4 w-4" />
                Establecer etiqueta
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                disabled={declareReason != null}
                onSelect={() => setDialog("declareFullTable")}
              >
                <TableIcon className="mr-2 h-4 w-4 shrink-0" />
                <span>
                  Convertir en mesa completa
                  {declareReason && <DisabledReason reason={declareReason} />}
                </span>
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={priceTableReason != null}
                onSelect={() => {
                  setFullTablePrice(
                    sharedCurrentTablePrice != null
                      ? String(sharedCurrentTablePrice)
                      : "",
                  );
                  setDialog("fullTablePrice");
                }}
              >
                <WalletIcon className="mr-2 h-4 w-4 shrink-0" />
                <span>
                  {priceTableSelection.groupIds.length > 1
                    ? `Precio de las mesas completas (${priceTableSelection.groupIds.length})`
                    : "Precio de la mesa completa"}
                  {priceTableReason && (
                    <DisabledReason reason={priceTableReason} />
                  )}
                </span>
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={dissolveReason != null}
                onSelect={() => setDialog("dissolveFullTable")}
              >
                <Unlink2Icon className="mr-2 h-4 w-4 shrink-0" />
                <span>
                  Separar la mesa completa
                  {dissolveReason && <DisabledReason reason={dissolveReason} />}
                </span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setDialog("renumber")}>
                <HashIcon className="mr-2 h-4 w-4" />
                Renumerar en secuencia
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Button
            variant="destructive"
            size="sm"
            disabled={pending || deleteReason != null}
            title={deleteReason ?? undefined}
            onClick={() => setDialog("delete")}
          >
            <Trash2Icon className="mr-1 h-4 w-4" />
            Eliminar
          </Button>

          {onCleared && (
            <Button variant="ghost" size="sm" onClick={onCleared}>
              <XIcon className="mr-1 h-4 w-4" />
              Limpiar
            </Button>
          )}
        </div>
      </div>

      <Dialog
        open={dialog === "status"}
        onOpenChange={(o) => !o && setDialog(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cambiar estado ({count})</DialogTitle>
          </DialogHeader>
          {confirmationNote(count)}
          <div className="grid gap-2">
            <Label>Estado</Label>
            <Select
              value={status}
              onValueChange={(v) => setStatus(v as StandStatus)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STAND_STATUS_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>
              Cancelar
            </Button>
            <Button
              disabled={pending}
              onClick={() => {
                onOptimisticStatus?.(selectedIds, status);
                void runBulk(() =>
                  bulkUpdateStands({
                    festivalId,
                    standIds: selectedIds,
                    patch: { status },
                  }),
                );
              }}
            >
              {pending ? "Guardando…" : "Guardar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={dialog === "category"}
        onOpenChange={(o) => !o && setDialog(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cambiar categoría ({count})</DialogTitle>
          </DialogHeader>
          {confirmationNote(count)}
          <div className="grid gap-2">
            <Label>Categoría</Label>
            <Select
              value={category}
              onValueChange={(v) => setCategory(v as StandCategory)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CATEGORY_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>
              Cancelar
            </Button>
            <Button
              disabled={pending}
              onClick={() => {
                onOptimisticCategory?.(selectedIds, category);
                void runBulk(() =>
                  bulkUpdateStands({
                    festivalId,
                    standIds: selectedIds,
                    patch: { standCategory: category },
                  }),
                );
              }}
            >
              {pending ? "Guardando…" : "Guardar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* The map editor's dialog, reused rather than reimplemented: it already
          handles both prices, seeds only fields the whole selection agrees on,
          and surfaces the server's pair refusals in full. */}
      <StandPriceDialog
        stands={priceTargets.map((row) => ({
          id: row.id,
          label: row.label,
          standNumber: row.standNumber,
          standCategory: row.standCategory,
          individualPrice: row.individualPrice,
          sharedPrice: row.sharedPrice,
        }))}
        open={dialog === "price"}
        onOpenChange={(next) => setDialog(next ? "price" : null)}
        notice={
          addedCompanions.length > 0 ? (
            <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
              Las dos mitades de una mesa completa deben quedar al mismo precio,
              así que este cambio también alcanza a{" "}
              <strong>
                {addedCompanions.map(standDisplayLabel).join(", ")}
              </strong>
              . Si querés precios distintos, separá la mesa primero.
            </p>
          ) : undefined
        }
        onSaved={() => {
          setDialog(null);
          onDone?.();
        }}
      />

      <Dialog
        open={dialog === "label"}
        onOpenChange={(o) => !o && setDialog(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Establecer etiqueta ({count})</DialogTitle>
            <DialogDescription>
              Reemplaza la etiqueta completa de todos los espacios
              seleccionados.
            </DialogDescription>
          </DialogHeader>
          {confirmationNote(count)}
          <div className="grid gap-2">
            <Label htmlFor="bulk-label">Etiqueta</Label>
            <Input
              id="bulk-label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="p. ej. S"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>
              Cancelar
            </Button>
            <Button
              disabled={pending || !label.trim()}
              onClick={() => {
                const trimmed = label.trim();
                void runBulk(
                  () =>
                    bulkUpdateStands({
                      festivalId,
                      standIds: selectedIds,
                      patch: { label: trimmed },
                    }),
                  () => setLabel(""),
                );
              }}
            >
              {pending ? "Guardando…" : "Guardar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={dialog === "renumber"}
        onOpenChange={(o) => !o && setDialog(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Renumerar en secuencia ({count})</DialogTitle>
            <DialogDescription>
              El primer espacio seleccionado (por número de stand, luego ID)
              recibirá el número inicial; los siguientes serán consecutivos.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="renumber-start">Número inicial</Label>
            <Input
              id="renumber-start"
              type="number"
              min={1}
              value={renumberStart}
              onChange={(e) =>
                setRenumberStart(Math.max(1, Number(e.target.value) || 1))
              }
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>
              Cancelar
            </Button>
            <Button
              disabled={pending}
              onClick={() =>
                void runBulk(() =>
                  renumberStandsSequentially({
                    festivalId,
                    standIds: selectedIds,
                    startNumber: renumberStart,
                  }),
                )
              }
            >
              {pending ? "Aplicando…" : "Aplicar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={dialog === "declareFullTable"}
        onOpenChange={(o) => !o && setDialog(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Convertir en mesa completa</DialogTitle>
            <DialogDescription>
              Los dos espacios pasan a ser una sola mesa de 240 × 60 cm que un
              participante puede tomar entera pagando con créditos. Se agrupan y
              se declaran en un solo paso.
            </DialogDescription>
          </DialogHeader>

          <ul className="space-y-2 text-sm">
            {selectedRows.map((row) => (
              <li key={row.id} className="rounded-md border p-3">
                <p className="font-medium">{standDisplayLabel(row)}</p>
                <p className="text-muted-foreground">
                  {getCategoryLabel(row.standCategory as StandCategory)} ·
                  individual {formatPrice(row.individualPrice)}
                  {row.sharedPrice != null
                    ? ` · compartido ${formatPrice(row.sharedPrice)}`
                    : " · sin precio compartido"}
                </p>
              </li>
            ))}
          </ul>

          <p className="text-xs text-muted-foreground">
            Ambas mitades deben coincidir en categoría, sector, tipo de
            participación, subcategorías y precios, y estar alineadas en el
            plano. Si algo no coincide, el servidor lo rechaza y te dice
            exactamente qué.
          </p>

          {declareReason == null && bookedSelectedRows.length > 0 && (
            <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
              {bookedSelectedRows.length === 1
                ? `${standDisplayLabel(bookedSelectedRows[0])} tiene una reserva vigente. Declarar la mesa no la cambia: sigue en ese espacio, con el mismo precio. Mientras siga vigente, la mesa no se ofrece entera y el otro espacio se reserva como media mesa. Cuando la mesa tenga precio, esa reserva se va a poder ampliar a mesa completa.`
                : `${bookedSelectedRows.map(standDisplayLabel).join(" y ")} tienen reservas vigentes distintas. Declarar la mesa no las cambia: cada una sigue en su espacio, con el mismo precio. La mesa no se ofrece entera mientras alguna siga vigente.`}
            </p>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>
              Cancelar
            </Button>
            <Button
              disabled={pending || declareReason != null}
              onClick={() =>
                void runBulk(() =>
                  declareFullTablePairAction({ standIds: selectedIds }),
                )
              }
            >
              {pending ? "Declarando…" : "Declarar mesa completa"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={dialog === "fullTablePrice"}
        onOpenChange={(o) => !o && setDialog(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {tablesToPrice.length > 1
                ? `Precio de las mesas completas (${tablesToPrice.length})`
                : "Precio de la mesa completa"}
            </DialogTitle>
            <DialogDescription>
              Lo que cuesta reservar la mesa entera. Reemplaza el precio
              individual de sus dos mitades en el cobro, no se suma a él. Los
              créditos de la función se cobran aparte.
              {tablesToPrice.length > 1 &&
                " El mismo precio se aplica a cada una de las mesas."}
            </DialogDescription>
          </DialogHeader>

          {tablesToPrice.length > 0 && (
            <ul className="max-h-56 space-y-1 overflow-y-auto text-sm">
              {tablesToPrice.map((table) => (
                <li
                  key={table.groupId}
                  className="flex flex-wrap items-baseline justify-between gap-x-3 rounded-md border px-3 py-2"
                >
                  <span className="font-medium">
                    {table.members.map(standDisplayLabel).join(" + ")}
                  </span>
                  <span className="text-muted-foreground">
                    {table.members[0] &&
                      `individual ${formatPrice(table.members[0].individualPrice)} c/u · `}
                    {table.fullTablePrice != null
                      ? `mesa ${formatPrice(table.fullTablePrice)}`
                      : "sin precio de mesa"}
                  </span>
                </li>
              ))}
            </ul>
          )}

          {currentTablePrices.size > 1 && (
            <p className="text-xs text-muted-foreground">
              Las mesas seleccionadas no tienen el mismo precio hoy; al guardar
              todas quedan con el que cargues.
            </p>
          )}

          <div className="grid gap-2">
            <Label htmlFor="full-table-price">Precio de la mesa (BOB)</Label>
            <Input
              id="full-table-price"
              type="number"
              min={0}
              step="0.01"
              inputMode="decimal"
              value={fullTablePrice}
              onChange={(e) => setFullTablePrice(e.target.value)}
              placeholder="Dejalo vacío para dejar de ofrecerla"
            />
            <p className="text-xs text-muted-foreground">
              Sin precio, la mesa no se le ofrece a nadie y sus mitades se
              reservan por separado.
            </p>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>
              Cancelar
            </Button>
            <Button
              disabled={pending || priceTableSelection.groupIds.length === 0}
              onClick={() =>
                void runBulk(() =>
                  setFullTablePriceAction({
                    groupIds: priceTableSelection.groupIds,
                    price:
                      fullTablePrice.trim() === ""
                        ? null
                        : Number(fullTablePrice),
                  }),
                )
              }
            >
              {pending ? "Guardando…" : "Guardar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={dialog === "dissolveFullTable"}
        onOpenChange={(o) => !o && setDialog(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Separar la mesa completa</DialogTitle>
            <DialogDescription>
              Los espacios vuelven a ser independientes: dejan de ser una mesa
              completa y dejan de estar agrupados. Cada uno se puede reservar y
              cotizar por separado.
              {selectedFullTable?.fullTablePrice != null &&
                ` El precio de la mesa (${formatPrice(selectedFullTable.fullTablePrice)}) se descarta: si la volvés a declarar, hay que cargarlo de nuevo.`}
            </DialogDescription>
          </DialogHeader>

          <ul className="space-y-2 text-sm">
            {dissolveMembers.map((row) => (
              <li key={row.id} className="rounded-md border p-3">
                <p className="font-medium">{standDisplayLabel(row)}</p>
                <p className="text-muted-foreground">
                  {getCategoryLabel(row.standCategory as StandCategory)} ·
                  individual {formatPrice(row.individualPrice)}
                </p>
              </li>
            ))}
          </ul>

          {bookedDissolveMembers.length > 0 && (
            <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
              {bookedDissolveMembers.map(standDisplayLabel).join(" y ")}{" "}
              {bookedDissolveMembers.length === 1
                ? "tiene una reserva vigente. La reserva no cambia, pero deja de poder ampliarse a mesa completa. Si te equivocaste, podés volver a declarar la mesa enseguida."
                : "tienen reservas vigentes. Las reservas no cambian, y si te equivocaste podés volver a declarar la mesa enseguida."}
            </p>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={pending || dissolveGroupId == null}
              onClick={() =>
                void runBulk(() =>
                  dissolveFullTablePairAction({ groupId: dissolveGroupId }),
                )
              }
            >
              {pending ? "Separando…" : "Separar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={dialog === "delete"}
        onOpenChange={(o) => !o && setDialog(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Eliminar {count} espacio(s)</DialogTitle>
            <DialogDescription>
              Esta acción no se puede deshacer. No podés eliminar espacios con
              reservas ni mitades de una mesa completa.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={pending || deleteReason != null}
              onClick={() => void runBulk(() => deleteStands(selectedIds))}
            >
              {pending ? "Eliminando…" : "Eliminar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
