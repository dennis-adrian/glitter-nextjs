import { ChevronLeftIcon } from "lucide-react";
import Link from "next/link";

import MentorshipApplyButton from "@/app/components/mentorship/mentorship-apply-button";
import {
  MENTORSHIP_APPLY_PATH,
  MENTORSHIP_COPY,
  MENTORSHIP_PATH,
} from "@/app/lib/mentorship/definitions";
import type { MentorshipCallView } from "@/app/lib/mentorship/format";

const linkClassName =
  "inline-flex min-h-11 items-center text-sm font-semibold text-brand-ink hover:underline";

/**
 * The bases page's own links, under the site's navigation: the way back to
 * the program and the dated "Postular" button. The landing has neither: its
 * hero already carries both buttons. Reached from the application form,
 * it is one link back to the form.
 */
export default function MentorshipProgramBar({
  view,
  fromForm = false,
}: {
  view: Pick<MentorshipCallView, "state" | "applyLabel">;
  /** Opened from the application form: one link, back to it. */
  fromForm?: boolean;
}) {
  if (fromForm) {
    return (
      <nav
        aria-label={MENTORSHIP_COPY.programLink}
        className="bg-brand-lavender px-4 pt-3 sm:px-6"
      >
        <div className="mx-auto flex max-w-[1120px]">
          <Link
            href={MENTORSHIP_APPLY_PATH}
            className={`${linkClassName} gap-1`}
          >
            <ChevronLeftIcon className="size-4 shrink-0" aria-hidden />
            {MENTORSHIP_COPY.backToApplication}
          </Link>
        </div>
      </nav>
    );
  }

  return (
    <nav
      aria-label={MENTORSHIP_COPY.programLink}
      className="bg-brand-lavender px-4 pt-3 sm:px-6"
    >
      <div className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-end gap-x-4 gap-y-1">
        <Link href={MENTORSHIP_PATH} className={linkClassName}>
          {MENTORSHIP_COPY.programLink}
        </Link>
        {/* "Postular" while open; before and after, the label says why the
            button is off: the opening date, or that the round closed. */}
        <MentorshipApplyButton
          view={view}
          size="default"
          compact={view.state === "open"}
        />
      </div>
    </nav>
  );
}
