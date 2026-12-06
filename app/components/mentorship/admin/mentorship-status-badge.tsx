import { Badge } from "@/app/components/ui/badge";
import {
  MENTORSHIP_STATUS_LABELS,
  type MentorshipApplicationStatus,
} from "@/app/lib/mentorship/admin-definitions";
import type { MentorshipCallState } from "@/app/lib/mentorship/definitions";

const STATUS_VARIANTS = {
  pending: "amber",
  shortlisted: "illustration",
  accepted: "green",
  waitlist: "outline",
  rejected: "red",
} as const satisfies Record<MentorshipApplicationStatus, string>;

/** An application's status as a pill: "Pendiente", "Preseleccionada"… */
export default function MentorshipStatusBadge({
  status,
  className,
}: {
  status: MentorshipApplicationStatus;
  className?: string;
}) {
  return (
    <Badge variant={STATUS_VARIANTS[status]} className={className}>
      {MENTORSHIP_STATUS_LABELS[status]}
    </Badge>
  );
}

const CALL_STATES = {
  upcoming: { label: "Todavía no abre", variant: "outline" },
  open: { label: "Convocatoria abierta", variant: "green" },
  closed: { label: "Convocatoria cerrada", variant: "secondary" },
} as const satisfies Record<
  MentorshipCallState,
  { label: string; variant: string }
>;

/** Whether the round is receiving applications, as a pill. */
export function MentorshipCallStateBadge({
  state,
  className,
}: {
  state: MentorshipCallState;
  className?: string;
}) {
  const { label, variant } = CALL_STATES[state];
  return (
    <Badge variant={variant} size="lg" className={className}>
      {label}
    </Badge>
  );
}
