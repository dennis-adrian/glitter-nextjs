"use client";

import {
  BanIcon,
  CheckCheckIcon,
  CheckCircleIcon,
  MoreHorizontalIcon,
  PackageCheckIcon,
  PackageIcon,
  PencilIcon,
  RotateCcwIcon,
  TruckIcon,
  UploadIcon,
} from "lucide-react";
import Link from "next/link";

import AdminVoucherUploadDialog from "@/app/components/organisms/orders/admin-voucher-upload-dialog";
import { Button } from "@/app/components/ui/button";
import { OrderStatus, OrderWithRelations } from "@/app/lib/orders/definitions";
import {
  canCancelOrderStatus,
  canTransitionOrderStatus,
  isPaidOrderStatus,
} from "@/app/lib/orders/status-transitions";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useState } from "react";
import UpdateOrderStatusModal from "@/app/components/organisms/orders/update-order-status-modal";

export function OrdersActionsCell({ order }: { order: OrderWithRelations }) {
  const [actionStatus, setActionStatus] = useState<OrderStatus | null>(null);
  const [openUpdateOrderStatusModal, setOpenUpdateOrderStatusModal] =
    useState(false);
  const [openVoucherUploadDialog, setOpenVoucherUploadDialog] = useState(false);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" className="h-8 w-8 p-0">
            <span className="sr-only">Open menu</span>
            <MoreHorizontalIcon className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>Acciones</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {["pending", "payment_verification", "processing"].includes(
            order.status,
          ) && (
            <DropdownMenuItem asChild>
              <Link href={`/dashboard/store/orders/${order.id}/edit`}>
                <PencilIcon className="mr-1 h-4 w-4" />
                Modificar pedido
              </Link>
            </DropdownMenuItem>
          )}
          {isPaidOrderStatus(order.status) && (
            <DropdownMenuItem asChild>
              <Link href={`/dashboard/store/orders/${order.id}/return`}>
                <RotateCcwIcon className="mr-1 h-4 w-4" />
                Registrar devolución
              </Link>
            </DropdownMenuItem>
          )}
          {order.status === "pending" && (
            <DropdownMenuItem
              onClick={() => {
                setActionStatus("processing");
                setOpenUpdateOrderStatusModal(true);
              }}
            >
              <CheckCircleIcon className="h-4 w-4 mr-1" />
              Aceptar pedido
            </DropdownMenuItem>
          )}
          {order.status === "processing" && (
            <DropdownMenuItem
              onClick={() => {
                setActionStatus("paid");
                setOpenUpdateOrderStatusModal(true);
              }}
            >
              <CheckCheckIcon className="h-4 w-4 mr-1" />
              Confirmar pago
            </DropdownMenuItem>
          )}
          {["pending", "payment_verification"].includes(order.status) && (
            <DropdownMenuItem
              onClick={() => {
                setActionStatus("paid");
                setOpenUpdateOrderStatusModal(true);
              }}
            >
              <CheckCheckIcon className="h-4 w-4 mr-1" />
              Marcar como pagado
            </DropdownMenuItem>
          )}
          {canTransitionOrderStatus(order.status, "preparing") && (
            <DropdownMenuItem
              onClick={() => {
                setActionStatus("preparing");
                setOpenUpdateOrderStatusModal(true);
              }}
            >
              <PackageIcon className="h-4 w-4 mr-1" />
              Marcar en preparación
            </DropdownMenuItem>
          )}
          {canTransitionOrderStatus(order.status, "ready") && (
            <DropdownMenuItem
              onClick={() => {
                setActionStatus("ready");
                setOpenUpdateOrderStatusModal(true);
              }}
            >
              <PackageCheckIcon className="h-4 w-4 mr-1" />
              Marcar como listo para entregar
            </DropdownMenuItem>
          )}
          {canTransitionOrderStatus(order.status, "delivered") && (
            <DropdownMenuItem
              onClick={() => {
                setActionStatus("delivered");
                setOpenUpdateOrderStatusModal(true);
              }}
            >
              <TruckIcon className="h-4 w-4 mr-1" />
              Marcar como entregado
            </DropdownMenuItem>
          )}
          {!["cancelled", "delivered"].includes(order.status) && (
            <DropdownMenuItem onClick={() => setOpenVoucherUploadDialog(true)}>
              <UploadIcon className="h-4 w-4 mr-1" />
              Subir comprobante
            </DropdownMenuItem>
          )}
          {canCancelOrderStatus(order.status) && (
            <DropdownMenuItem
              onClick={() => {
                setActionStatus("cancelled");
                setOpenUpdateOrderStatusModal(true);
              }}
            >
              <BanIcon className="h-4 w-4 mr-1 " />
              <span>Cancelar pedido</span>
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <UpdateOrderStatusModal
        order={order}
        open={openUpdateOrderStatusModal}
        newStatus={actionStatus}
        setOpen={setOpenUpdateOrderStatusModal}
      />
      <AdminVoucherUploadDialog
        order={order}
        open={openVoucherUploadDialog}
        setOpen={setOpenVoucherUploadDialog}
      />
    </>
  );
}
