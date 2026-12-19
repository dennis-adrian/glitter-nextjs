import {
  getProgressColor,
  getStatusColor,
} from "@/app/components/organisms/orders/order_totals_card/utils";

import { Badge } from "@/app/components/ui/badge";
import { Progress } from "@/app/components/ui/progress";
import { OrderStatus } from "@/app/lib/orders/definitions";
import { getOrderStatusLabel } from "@/app/lib/orders/utils";
import {
  AlertCircleIcon,
  CheckCircleIcon,
  ClockIcon,
  CogIcon,
  CreditCardIcon,
  PackageCheckIcon,
  PackageIcon,
  ScanIcon,
} from "lucide-react";

type StatusPercentageProps = {
  status: OrderStatus;
  percentage: number;
  total: number;
};
export default function StatusPercentage({
  status,
  percentage,
  total,
}: StatusPercentageProps) {
  const getStatusIcon = (status: OrderStatus) => {
    switch (status) {
      case "pending":
        return <ClockIcon className="h-4 w-4 text-muted-foreground" />;
      case "paid":
        return (
          <CreditCardIcon className="h-4 w-4 text-amber-700 dark:text-amber-300" />
        );
      case "processing":
        return <CogIcon className="h-4 w-4 text-blue-600" />;
      case "preparing":
        return <PackageIcon className="h-4 w-4 text-indigo-600" />;
      case "ready":
        return <PackageCheckIcon className="h-4 w-4 text-teal-600" />;
      case "delivered":
        return <CheckCircleIcon className="h-4 w-4 text-green-600" />;
      case "payment_verification":
        return <ScanIcon className="h-4 w-4 text-purple-600" />;
      case "cancelled":
        return <AlertCircleIcon className="h-4 w-4 text-red-600" />;
      default:
        return <ClockIcon className="h-4 w-4 text-muted-foreground" />;
    }
  };

  const Icon = getStatusIcon(status);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          {Icon}
          <span className="text-sm font-medium">
            {getOrderStatusLabel(status)}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className={getStatusColor(status)}>
            {total}
          </Badge>
          <span className="text-xs text-muted-foreground w-10 text-right">
            {percentage.toFixed(0)}%
          </span>
        </div>
      </div>
      <Progress
        value={percentage}
        className="h-2"
        indicatorClassName={getProgressColor(status)}
      />
    </div>
  );
}
