import { notFound, redirect } from "next/navigation";

import AdminReturnOrderForm from "@/app/components/organisms/orders/admin-return-order-form";
import { fetchOrder } from "@/app/lib/orders/actions";
import { isPaidOrderStatus } from "@/app/lib/orders/status-transitions";
import { getCurrentUserProfile } from "@/app/lib/users/helpers";
import { ScreenTitle } from "@/app/components/navbar/screen-bar";

export default async function AdminOrderReturnPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const profile = await getCurrentUserProfile();
  if (!profile || profile.role !== "admin") redirect("/dashboard/store/orders");
  const { id } = await params;
  const order = await fetchOrder(Number(id));
  if (!order || !isPaidOrderStatus(order.status)) notFound();

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <ScreenTitle title={`Registrar devolución · pedido #${order.id}`} />
      <div>
        <h1 className="text-xl font-semibold" data-installed-title="">
          Registrar devolución · pedido #{order.id}
        </h1>
        <p className="text-sm text-muted-foreground">
          Disponible para pedidos pagados o entregados. Solo administradores
          pueden registrar devoluciones.
        </p>
      </div>
      <AdminReturnOrderForm order={order} />
    </div>
  );
}
