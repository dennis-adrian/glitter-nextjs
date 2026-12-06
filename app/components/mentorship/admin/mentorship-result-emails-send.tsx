"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import MentorshipConfirmDialog from "@/app/components/mentorship/admin/mentorship-confirm-dialog";
import { Button } from "@/app/components/ui/button";
import { toastActionError } from "@/app/lib/errors/action-error";
import { sendMentorshipResultEmails } from "@/app/lib/mentorship/admin-actions";
import {
  formatMentorshipEmailCount,
  MENTORSHIP_RESULT_SEND_BATCH,
  MENTORSHIP_REVIEW_COPY,
  type MentorshipResultEmailKind,
  mentorshipSendSummary,
  type MentorshipSendTally,
} from "@/app/lib/mentorship/review";

export type MentorshipResultRecipient = {
  applicationId: number;
  kind: MentorshipResultEmailKind;
};

/** The tally so far, and how many recipients were worked through. */
type Progress = MentorshipSendTally & { done: number };

/**
 * "Enviar resultados": asks once, with what is about to leave and every
 * warning, then sends exactly the recipients this screen listed, a few per
 * request. Stopping half-way loses nothing: what was sent is recorded, and
 * pressing again sends only the rest.
 */
export default function MentorshipResultEmailsSend({
  callId,
  recipients,
  reviewed,
  summary,
  warnings,
  blockedReason,
}: {
  callId: number;
  /**
   * What the emails' text depends on, and the results day the warnings were
   * worked out from, as this page showed them.
   */
  reviewed: { places: number; confirmBy: string | null; resultsOn: string };
  /** Who the page listed under "Para enviar", with the email each gets. */
  recipients: MentorshipResultRecipient[];
  /** "3 correos: 1 «Quedaste en el programa»…" */
  summary: string;
  warnings: string[];
  /** Why nothing can be sent yet; the button is then disabled. */
  blockedReason: string | null;
}) {
  const router = useRouter();
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const isSending = progress !== null;

  const send = async () => {
    const tally: Progress = {
      done: 0,
      sent: 0,
      failed: 0,
      skipped: 0,
      unconfirmed: 0,
    };
    setProgress({ ...tally });
    try {
      for (
        let start = 0;
        start < recipients.length;
        start += MENTORSHIP_RESULT_SEND_BATCH
      ) {
        const batch = recipients.slice(
          start,
          start + MENTORSHIP_RESULT_SEND_BATCH,
        );
        const result = await sendMentorshipResultEmails({
          callId,
          recipients: batch,
          reviewed,
        });
        if (!result.success) {
          // A request that stopped half-way still says what it did.
          for (const { outcome } of result.outcomes ?? []) tally[outcome] += 1;
          toast.error(
            tally.sent > 0
              ? `${result.message} ${mentorshipSendSummary(tally)}`
              : result.message,
          );
          return;
        }
        for (const { outcome } of result.outcomes) tally[outcome] += 1;
        tally.done += batch.length;
        setProgress({ ...tally });
      }
      const message = mentorshipSendSummary(tally);
      if (tally.failed + tally.unconfirmed > 0) toast.warning(message);
      else toast.success(message);
    } catch (error) {
      toastActionError(error, MENTORSHIP_REVIEW_COPY.genericError);
    } finally {
      setProgress(null);
      router.refresh();
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Button
        type="button"
        wrap
        className="min-h-11 self-start max-md:w-full md:min-h-10"
        disabled={
          isSending || blockedReason !== null || recipients.length === 0
        }
        onClick={() => setIsConfirmOpen(true)}
      >
        {isSending
          ? `Enviando… ${progress.done} de ${recipients.length}`
          : `Enviar ${formatMentorshipEmailCount(recipients.length)}`}
      </Button>
      <p role="status" className="text-sm break-words text-muted-foreground">
        {isSending
          ? "No cierres esta página hasta que termine."
          : (blockedReason ?? "")}
      </p>

      <MentorshipConfirmDialog
        open={isConfirmOpen}
        onOpenChange={setIsConfirmOpen}
        title={`¿Enviar ${formatMentorshipEmailCount(recipients.length)}?`}
        warnings={warnings}
        confirmLabel={`Enviar ${formatMentorshipEmailCount(recipients.length)}`}
        onConfirm={() => {
          setIsConfirmOpen(false);
          void send();
        }}
      >
        <p className="break-words">{summary}</p>
        <p className="break-words">
          Cada persona recibe el correo que ves al lado de su nombre. Un correo
          enviado no se puede deshacer.
        </p>
      </MentorshipConfirmDialog>
    </div>
  );
}
