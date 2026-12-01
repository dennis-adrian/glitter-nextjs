import { FC } from "react";
import { Badge } from "@/components/ui/badge";
import { AlertCircleIcon, ClockIcon } from "lucide-react";
import { BaseProduct } from "@/lib/products/definitions";

type ProductStatusBadgeProps = {
  status: BaseProduct["status"];
  stock: number;
};

// The discount is not a status: it is stamped next to the price it comes off
// (see ProductDiscountBadge), so a product's status never hides it.
export const ProductStatusBadge: FC<ProductStatusBadgeProps> = ({
  status,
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

  if (status === "presale") {
    return (
      <Badge variant="secondary" className="font-medium">
        <ClockIcon className="h-3 w-3 mr-1" />
        Pre-venta
      </Badge>
    );
  }

  return null;
};
