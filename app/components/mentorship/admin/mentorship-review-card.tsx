"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import MentorshipConfirmDialog from "@/app/components/mentorship/admin/mentorship-confirm-dialog";
import MentorshipStatusBadge from "@/app/components/mentorship/admin/mentorship-status-badge";
import { Button } from "@/app/components/ui/button";
import { SectionCard } from "@/app/components/volunteers/admin/tasks/application-sections";
import { toastActionError } from "@/app/lib/errors/action-error";
import { updateMentorshipApplicationStatus } from "@/app/lib/mentorship/admin-actions";
import {
  formatMentorshipDateTime,
  MENTORSHIP_STATUS_LABELS,
  mentorshipCallResultsAdminPath,
  type MentorshipApplicationStatus,
} from "@/app/lib/mentorship/admin-definitions";
import {
  MENTORSHIP_RESULT_EMAIL_LABELS,
  MENTORSHIP_REVIEW_COPY,
  MENTORSHIP_STATUS_ACTION_LABELS,
  type MentorshipSentResultEmail,
} from "@/app/lib/mentorship/review";

/** The buttons, in the order a review usually goes. */
const ACTIONS: MentorshipApplicationStatus[] = [
  "shortlisted",
  "accepted",
  "waitlist",
  "rejected",
  "pending",
];

const linkClass =
  "font-semibold text-primary underline-offset-2 hover:underline focus-visible:underline";

/**
 * "Revisión": the application's status, who last changed it, the result
 * emails it was sent, and a button per other status. A change that needs a
 * confirmation (past the round's places, or after a result went out) asks
 * first. No button here sends an email.
 */
export default function MentorshipReviewCard({
  callId,
  applicationId,
  status,
  reviewedAt,
  reviewerName,
  resultEmails,
}: {
  callId: number;
  applicationId: number;
  status: MentorshipApplicationStatus;
  reviewedAt: Date | null;
  reviewerName: string | null;
  resultEmails: MentorshipSentResultEmail[];
}) {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();
  const [pending, setPending] = useState<{
    status: MentorshipApplicationStatus;
    /** The status the warnings were worked out from. */
    from: MentorshipApplicationStatus;
    warnings: string[];
  } | null>(null);

  // A warning is about leaving one status for another. If the status moved
  // under the open dialog, it is no longer the question being asked.
  const asking = pending && pending.from === status ? pending : null;

  const change = (
    next: MentorshipApplicationStatus,
    from: MentorshipApplicationStatus = status,
    confirmedWarnings: string[] | null = null,
  ) =>
    startSaving(async () => {
      try {
        const result = await updateMentorshipApplicationStatus({
          callId,
          applicationId,
          status: next,
          expectedStatus: from,
          confirmedWarnings,
        });
        if (result.success) {
          toast.success(result.message);
          router.refresh();
          return;
        }
        if (result.warnings) {
          setPending({ status: next, from, warnings: result.warnings });
          return;
        }
        toast.error(result.message);
        // The status may have moved under this screen: show how it stands.
        router.refresh();
      } catch (error) {
        toastActionError(error, MENTORSHIP_REVIEW_COPY.genericError);
      }
    });

  return (
    <SectionCard id="mentorship-review" title="Revisión">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <MentorshipStatusBadge status={status} />
        <p className="min-w-0 break-words text-muted-foreground">
          {reviewedAt
            ? `Último cambio: ${reviewerName ? `${reviewerName}, ` : ""}${formatMentorshipDateTime(reviewedAt)}`
            : "Todavía nadie cambió el estado."}
        </p>
      </div>

      {resultEmails.length === 0 ? (
        <p className="break-words text-muted-foreground">
          Todavía no se le envió ningún correo de resultado.
        </p>
      ) : (
        <ul className="flex flex-col gap-1">
          {resultEmails.map((email) => (
            <li key={email.kind} className="break-words">
              Recibió el correo{" "}
              <strong className="font-semibold">
                «{MENTORSHIP_RESULT_EMAIL_LABELS[email.kind]}»
              </strong>{" "}
              el {formatMentorshipDateTime(email.sentAt)}
              {email.sentByName ? ` (lo envió ${email.sentByName})` : ""}.
            </li>
          ))}
        </ul>
      )}

      <div
        role="group"
        aria-label="Cambiar el estado"
        className="grid min-w-0 grid-cols-1 gap-2 min-[400px]:grid-cols-2 md:flex md:flex-wrap"
      >
        {ACTIONS.filter((action) => action !== status).map((action) => (
          <Button
            key={action}
            type="button"
            wrap
            variant={action === "accepted" ? "default" : "outline"}
            className="min-h-11 md:min-h-10"
            disabled={isSaving}
            onClick={() => change(action)}
          >
            {MENTORSHIP_STATUS_ACTION_LABELS[action]}
          </Button>
        ))}
      </div>

      <p className="text-sm break-words text-muted-foreground">
        Cambiar el estado no envía ningún correo. Los resultados se envían
        aparte, desde{" "}
        <Link
          href={mentorshipCallResultsAdminPath(callId)}
          className={linkClass}
        >
          Correos de resultado
        </Link>
        .
      </p>

      <MentorshipConfirmDialog
        open={asking !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
        title={
          asking ? `¿Pasar a «${MENTORSHIP_STATUS_LABELS[asking.status]}»?` : ""
        }
        warnings={asking?.warnings ?? []}
        confirmLabel={
          asking ? MENTORSHIP_STATUS_ACTION_LABELS[asking.status] : ""
        }
        onConfirm={() => {
          if (!asking) return;
          setPending(null);
          // Exactly what was read: the server saves only if it still holds.
          change(asking.status, asking.from, asking.warnings);
        }}
      />
    </SectionCard>
  );
}
