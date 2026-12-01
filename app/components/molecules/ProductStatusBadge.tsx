import { FC } from "react";
import { Badge } from "@/components/ui/badge";
import { AlertCircleIcon, ClockIcon, TagIcon } from "lucide-react";
import { BaseProduct } from "@/lib/products/definitions";

type ProductStatusBadgeProps = {
  status: BaseProduct["status"];
  discount?: number | null;
  discountUnit?: BaseProduct["discountUnit"];
  stock: number;
};

function formatDiscount(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? rounded.toString() : rounded.toFixed(2);
}

export const ProductStatusBadge: FC<ProductStatusBadgeProps> = ({
  status,
  discount,
  discountUnit = "percentage",
  stock,
}) => {
  if (stock <= 0) {
    return (
      <Badge className="font-medium bg-muted text-muted-foreground">
        <AlertCircleIcon className="h-3 w-3 mr-1" />
        Agotado
      </Badge>
    );
  }

  // A discount is charged whatever the product's status, so it is advertised
  // whatever the status too: a presale item on discount carries both badges.
  const hasDiscount = discount != null && discount > 0;
  const isPresale = status === "presale";
  if (!hasDiscount && !isPresale) return null;

  const discountLabel = hasDiscount
    ? discountUnit === "amount"
      ? `Bs${formatDiscount(discount)}`
      : `${formatDiscount(discount)}%`
    : null;

  return (
    <>
      {isPresale && (
        <Badge className="bg-amber-500 font-medium">
          <ClockIcon className="h-3 w-3 mr-1" />
          Pre-venta
        </Badge>
      )}
      {discountLabel && (
        <Badge variant="destructive" className="font-medium">
          <TagIcon className="h-3 w-3 mr-1" aria-hidden />
          <span className="sr-only">Descuento de {discountLabel}</span>
          <span aria-hidden>-{discountLabel}</span>
        </Badge>
      )}
    </>
  );
};
