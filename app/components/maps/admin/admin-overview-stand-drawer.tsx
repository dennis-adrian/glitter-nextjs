"use client";

import { formatDisplayDate } from "@/app/lib/formatters";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ClockIcon, ExternalLinkIcon, HistoryIcon } from "lucide-react";

import { StandWithReservationsWithParticipants } from "@/app/api/stands/definitions";
import { InvoiceWithTender } from "@/app/data/invoices/definitions";
import { updateStand } from "@/app/api/stands/actions";
import { StandStatusBadge } from "@/app/components/stands/status-badge";
import { ReservationStatus } from "@/app/components/reservations/cells/status";
import ConfirmReservationModal from "@/app/components/payments/confirm-reservation-modal";
import {
  DrawerDialog,
  DrawerDialogContent,
  DrawerDialogDescription,
  DrawerDialogHeader,
  DrawerDialogTitle,
} from "@/app/components/ui/drawer-dialog";
import { useMediaQuery } from "@/app/hooks/use-media-query";
import { Button } from "@/app/components/ui/button";
import { Avatar, AvatarImage } from "@/app/components/ui/avatar";
import { Badge } from "@/app/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/app/components/ui/select";
import { reservationStandLabel } from "@/app/lib/reservations/member-stands";
import { cn } from "@/app/lib/utils";
import { toastActionError } from "@/app/lib/errors/action-error";
import { StandOpenedNoticeDialog } from "@/app/components/maps/admin/stand-opened-notice";
import type { StandOpening } from "@/app/lib/stands/stand-openings";

type AdminOverviewStandDrawerProps = {
  stand: StandWithReservationsWithParticipants | null;
  invoice: InvoiceWithTender | null;
  cancelledInvoices: InvoiceWithTender[];
  sectorName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dueDate?: Date | null;
  isOverdue?: boolean;
};

const STAND_STATUS_OPTIONS = [
  { value: "available", label: "Disponible" },
  { value: "held", label: "En espera" },
  { value: "reserved", label: "Reservado" },
  { value: "confirmed", label: "Confirmado" },
  { value: "disabled", label: "Deshabilitado" },
] as const;

const CATEGORY_LABELS: Record<string, string> = {
  illustration: "Ilustración",
  gastronomy: "Gastronomía",
  entrepreneurship: "Emprendimiento",
  new_artist: "Artista nuevo",
  none: "Sin categoría",
};

function formatPrice(amount: number) {
  return new Intl.NumberFormat("es-BO", {
    style: "currency",
    currency: "BOB",
    minimumFractionDigits: 2,
  }).format(amount);
}

export default function AdminOverviewStandDrawer({
  stand,
  invoice,
  cancelledInvoices,
  sectorName,
  open,
  onOpenChange,
  dueDate,
  isOverdue,
}: AdminOverviewStandDrawerProps) {
  const router = useRouter();
  const [selectedStatus, setSelectedStatus] = useState<string>(
    stand?.status ?? "available",
  );
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const standLabel = invoice
    ? reservationStandLabel(invoice.reservation)
    : `${stand?.label ?? ""}${stand?.standNumber ?? ""}`;
  const [isSavingStatus, setIsSavingStatus] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  /** A status save that opened the stand: the notice is offered. */
  const [standOpening, setStandOpening] = useState<StandOpening | null>(null);

  useEffect(() => {
    if (stand?.status) setSelectedStatus(stand.status);
  }, [stand?.id, stand?.status]);

  if (!stand) return null;

  const canConfirm = invoice?.reservation.status === "verification_payment";
  const paymentVoucher = invoice?.payments?.[0]?.voucherUrl;

  const handleStatusSave = async () => {
    if (selectedStatus === stand.status) return;
    setIsSavingStatus(true);
    try {
      const res = await updateStand({
        id: stand.id,
        label: stand.label ?? "S",
        standNumber: stand.standNumber,
        status: selectedStatus as
          | "available"
          | "held"
          | "reserved"
          | "confirmed"
          | "disabled",
        price: stand.price ?? undefined,
        standCategory: stand.standCategory ?? undefined,
      });
      if (res.success) {
        toast.success("Estado actualizado");
        router.refresh();
        if (res.opening) setStandOpening(res.opening);
      } else {
        toast.error(res.message);
        setSelectedStatus(stand.status);
      }
    } catch (error) {
      toastActionError(error, "Error al actualizar el estado");
      setSelectedStatus(stand.status);
    } finally {
      setIsSavingStatus(false);
    }
  };

  return (
    <>
      <DrawerDialog
        isDesktop={isDesktop}
        open={open}
        onOpenChange={onOpenChange}
      >
        <DrawerDialogContent
          isDesktop={isDesktop}
          className="sm:max-w-lg"
          // The shared content prevents outside dismissal, which suits a dialog
          // holding unsaved input. This one is a browse surface an admin opens
          // stand after stand, so clicking the map again closes it as the plain
          // drawer always did.
          onPointerDownOutside={() => {}}
          onInteractOutside={() => {}}
        >
          <DrawerDialogHeader isDesktop={isDesktop}>
            <DrawerDialogTitle isDesktop={isDesktop}>
              {/* A full table is one clickable unit on the map, so the title
                  names every stand its reservation holds rather than the half
                  the group happened to dispatch. */}
              Espacio {standLabel} — Sector {sectorName}
            </DrawerDialogTitle>
            <DrawerDialogDescription isDesktop={isDesktop}>
              Estado del espacio y la reserva que lo ocupa.
            </DrawerDialogDescription>
          </DrawerDialogHeader>

          {/* Padding only below md: the dialog this becomes on desktop already
              carries p-6, and keeping the drawer's own inset there indented the
              body past its title. */}
          <div className="max-h-[70vh] space-y-4 overflow-y-auto px-4 pb-6 md:px-0 md:pb-0">
            {/* Stand meta */}
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
              {stand.standCategory && (
                <span>
                  Categoría:{" "}
                  <strong className="text-foreground">
                    {CATEGORY_LABELS[stand.standCategory] ??
                      stand.standCategory}
                  </strong>
                </span>
              )}
              {stand.price != null && (
                <span>
                  Precio:{" "}
                  <strong className="text-foreground">
                    {formatPrice(stand.price)}
                  </strong>
                </span>
              )}
            </div>

            {/* Stand status update */}
            <div className="rounded-lg border p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Estado del espacio</span>
                <StandStatusBadge status={stand.status} />
              </div>
              <div className="flex gap-2">
                <Select
                  value={selectedStatus}
                  onValueChange={setSelectedStatus}
                >
                  <SelectTrigger className="flex-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {STAND_STATUS_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  size="sm"
                  onClick={handleStatusSave}
                  disabled={isSavingStatus || selectedStatus === stand.status}
                >
                  {isSavingStatus ? "Guardando…" : "Guardar"}
                </Button>
              </div>
            </div>

            {/* Reservation section */}
            {invoice ? (
              <div className="rounded-lg border p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">
                    Reserva{" "}
                    <span className="text-muted-foreground font-normal">
                      #{invoice.reservation.id}
                    </span>
                  </span>
                  <ReservationStatus reservation={invoice.reservation} />
                </div>

                {/* Primary user */}
                <div className="space-y-2">
                  <p className="text-xs text-muted-foreground">Participantes</p>
                  <div className="flex items-center gap-2">
                    <Avatar className="h-8 w-8">
                      <AvatarImage
                        src={invoice.user.imageUrl ?? undefined}
                        alt={invoice.user.displayName ?? ""}
                      />
                    </Avatar>
                    <span className="text-sm">
                      {invoice.user.displayName}{" "}
                      <span className="text-muted-foreground text-xs">
                        (titular)
                      </span>
                    </span>
                  </div>
                  {invoice.reservation.participants
                    .filter((p) => p.user.id !== invoice.user.id)
                    .map((p) => (
                      <div key={p.id} className="flex items-center gap-2">
                        <Avatar className="h-8 w-8">
                          <AvatarImage
                            src={p.user.imageUrl ?? undefined}
                            alt={p.user.displayName ?? ""}
                          />
                        </Avatar>
                        <span className="text-sm">{p.user.displayName}</span>
                      </div>
                    ))}
                </div>

                {/* Invoice amount */}
                <div className="flex items-center justify-between text-sm pt-2 border-t">
                  <span className="text-muted-foreground">Monto</span>
                  <span className="font-semibold">
                    {formatPrice(invoice.amount)}
                  </span>
                </div>

                {/* Payment due date */}
                {dueDate && (
                  <div className="flex items-center justify-between text-sm pt-2 border-t">
                    <span className="text-muted-foreground flex items-center gap-1.5">
                      <ClockIcon className="h-3.5 w-3.5" />
                      Fecha límite de pago
                    </span>
                    <span
                      className={cn("", isOverdue ? "text-destructive" : "")}
                    >
                      {formatDisplayDate(dueDate, {
                        timeZone: "America/La_Paz",
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                )}

                {/* Payment voucher */}
                {paymentVoucher && (
                  <a
                    href={paymentVoucher}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline"
                  >
                    Ver comprobante de pago
                    <ExternalLinkIcon className="h-3.5 w-3.5" />
                  </a>
                )}

                {/* Confirm button */}
                {canConfirm && (
                  <Button
                    className="w-full mt-2"
                    onClick={() => {
                      onOpenChange(false);
                      setShowConfirmModal(true);
                    }}
                  >
                    Confirmar reserva
                  </Button>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground text-center py-2">
                Sin reserva activa
              </p>
            )}

            {cancelledInvoices.length > 0 && (
              <div className="rounded-lg border p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <HistoryIcon className="h-4 w-4 text-muted-foreground" />
                  <span className="text-sm font-medium">
                    Historial de reservas
                  </span>
                </div>

                <div className="divide-y">
                  {cancelledInvoices.map((cancelledInvoice) => (
                    <div
                      key={cancelledInvoice.reservation.id}
                      className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-sm font-medium">
                          Reserva #{cancelledInvoice.reservation.id}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {cancelledInvoice.user.displayName}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatDisplayDate(
                            cancelledInvoice.reservation.updatedAt,
                            {
                              timeZone: "America/La_Paz",
                              day: "numeric",
                              month: "long",
                              year: "numeric",
                            },
                          )}
                        </p>
                      </div>
                      <Badge variant="destructive">Cancelada</Badge>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </DrawerDialogContent>
      </DrawerDialog>

      <StandOpenedNoticeDialog
        opening={standOpening}
        onClose={() => setStandOpening(null)}
      />

      {invoice && showConfirmModal && (
        <ConfirmReservationModal
          invoice={invoice}
          featureCredits={invoice.featureCredits}
          show={showConfirmModal}
          onOpenChange={(isOpen) => {
            setShowConfirmModal(isOpen);
            if (!isOpen) {
              onOpenChange(false);
              router.refresh();
            }
          }}
        />
      )}
    </>
  );
}
