import {
  AlertCircleIcon,
  CheckCircleIcon,
  ClockIcon,
  CogIcon,
  CreditCardIcon,
  PackageCheckIcon,
  PackageIcon,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "../ui/badge";
import StatusDot, { type StatusTone } from "@/app/components/atoms/status-dot";
import { OrderStatus } from "@/app/lib/orders/definitions";
import { getOrderStatusLabel } from "@/app/lib/orders/utils";

type StatusPresentation = {
  tone: StatusTone;
  icon: LucideIcon;
  /** Pill colours, kept next to the tone so the two appearances can't drift. */
  pill: string;
};

const STATUS_PRESENTATION: Record<OrderStatus, StatusPresentation> = {
  pending: {
    tone: "neutral",
    icon: ClockIcon,
    pill: "text-gray-500 border-gray-200 bg-gray-50 dark:text-muted-foreground dark:border-border dark:bg-muted/60",
  },
  payment_verification: {
    tone: "info",
    icon: CogIcon,
    pill: "text-blue-600 border-blue-200 bg-blue-50 dark:text-blue-300 dark:border-blue-900 dark:bg-blue-950/40",
  },
  processing: {
    tone: "info",
    icon: CogIcon,
    pill: "text-blue-600 border-blue-200 bg-blue-50 dark:text-blue-300 dark:border-blue-900 dark:bg-blue-950/40",
  },
  paid: {
    tone: "warning",
    icon: CreditCardIcon,
    pill: "text-amber-700 border-amber-200 bg-amber-50 dark:text-amber-300 dark:border-amber-900 dark:bg-amber-950/40",
  },
  preparing: {
    tone: "info",
    icon: PackageIcon,
    pill: "text-indigo-700 border-indigo-200 bg-indigo-50 dark:text-indigo-300 dark:border-indigo-900 dark:bg-indigo-950/40",
  },
  ready: {
    tone: "success",
    icon: PackageCheckIcon,
    pill: "text-teal-700 border-teal-200 bg-teal-50 dark:text-teal-300 dark:border-teal-900 dark:bg-teal-950/40",
  },
  delivered: {
    tone: "success",
    icon: CheckCircleIcon,
    pill: "text-green-700 border-green-200 bg-green-50 dark:text-green-300 dark:border-green-900 dark:bg-green-950/40",
  },
  cancelled: {
    tone: "danger",
    icon: AlertCircleIcon,
    pill: "text-red-600 border-red-200 bg-red-50 dark:text-red-300 dark:border-red-900 dark:bg-red-950/40",
  },
};

const UNKNOWN_PRESENTATION: StatusPresentation = {
  tone: "neutral",
  icon: ClockIcon,
  pill: "",
};

type OrderStatusBadgeProps = {
  status: OrderStatus;
  /**
   * `dot` for lists, where the status repeats on every row; `pill` for detail
   * screens, where it is the headline fact rather than a column to scan.
   */
  appearance?: "pill" | "dot";
};

export default function OrderStatusBadge({
  status,
  appearance = "pill",
}: OrderStatusBadgeProps) {
  const statusLabel = getOrderStatusLabel(status);
  const presentation = STATUS_PRESENTATION[status] ?? UNKNOWN_PRESENTATION;

  if (appearance === "dot") {
    return <StatusDot tone={presentation.tone} label={statusLabel} />;
  }

  const Icon = presentation.icon;
  return (
    <Badge variant="outline" className={`gap-1 ${presentation.pill}`}>
      <Icon className="h-3 w-3" />
      {statusLabel}
    </Badge>
  );
}
