"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/app/components/ui/button";
import { toastActionError } from "@/app/lib/errors/action-error";
import { resolveMentorshipResultEmail } from "@/app/lib/mentorship/admin-actions";
import {
  MENTORSHIP_REVIEW_COPY,
  type MentorshipResultEmailKind,
} from "@/app/lib/mentorship/review";

/**
 * The two answers to "did that email arrive?" for a send nobody could
 * confirm. Neither sends anything: one records the email as sent, the other
 * forgets the attempt.
 */
export default function MentorshipResultEmailResolve({
  callId,
  applicationId,
  kind,
  claimedAt,
}: {
  callId: number;
  applicationId: number;
  kind: MentorshipResultEmailKind;
  /** The attempt this row shows: the answer is about that one only. */
  claimedAt: Date;
}) {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();

  const resolve = (delivered: boolean) =>
    startSaving(async () => {
      try {
        const result = await resolveMentorshipResultEmail({
          callId,
          applicationId,
          kind,
          claimedAt: claimedAt.toISOString(),
          delivered,
        });
        if (result.success) toast.success(result.message);
        else toast.error(result.message);
        router.refresh();
      } catch (error) {
        toastActionError(error, MENTORSHIP_REVIEW_COPY.genericError);
      }
    });

  return (
    <div className="mt-2 flex min-w-0 flex-wrap gap-2">
      <Button
        type="button"
        variant="outline"
        wrap
        className="min-h-11 max-md:flex-1 max-md:basis-32 md:min-h-10"
        disabled={isSaving}
        onClick={() => resolve(true)}
      >
        Sí le llegó
      </Button>
      <Button
        type="button"
        variant="outline"
        wrap
        className="min-h-11 max-md:flex-1 max-md:basis-32 md:min-h-10"
        disabled={isSaving}
        onClick={() => resolve(false)}
      >
        No le llegó
      </Button>
    </div>
  );
}
