import { Badge } from "@/app/components/ui/badge";
import type { BaseProduct } from "@/app/lib/products/definitions";
import { cn } from "@/app/lib/utils";

type ProductDiscountBadgeProps = {
  value: number;
  unit: BaseProduct["discountUnit"];
  className?: string;
};

// An amount reads as money (3.50); a percentage drops the padding (12.5).
function formatDiscount(value: number, unit: BaseProduct["discountUnit"]) {
  const rounded = Math.round(value * 100) / 100;
  if (unit !== "amount" || Number.isInteger(rounded)) return String(rounded);
  return rounded.toFixed(2);
}

/** The discount stamp that sits next to a struck price. */
export function ProductDiscountBadge({
  value,
  unit,
  className,
}: ProductDiscountBadgeProps) {
  if (!(value > 0)) return null;

  const formatted = formatDiscount(value, unit);
  const label = unit === "amount" ? `Bs${formatted}` : `${formatted}%`;

  return (
    <Badge
      variant="destructive"
      className={cn("rounded-[0.25rem] px-1.5 py-0 font-semibold", className)}
    >
      <span className="sr-only">Descuento de {label}</span>
      <span aria-hidden>-{label}</span>
    </Badge>
  );
}
