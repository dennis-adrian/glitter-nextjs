import Link from "next/link";

import MentorshipApplyButton from "@/app/components/mentorship/mentorship-apply-button";
import {
  MENTORSHIP_BASES_PATH,
  MENTORSHIP_COPY,
  MENTORSHIP_PATH,
} from "@/app/lib/mentorship/definitions";
import type { MentorshipCallView } from "@/app/lib/mentorship/format";

const linkClassName =
  "inline-flex min-h-11 items-center text-sm font-semibold text-brand-ink hover:underline";

/**
 * The program's own links, under the site's navigation: the other page of
 * the pair (landing or bases) and the dated "Postular" button.
 */
export default function MentorshipProgramBar({
  view,
  page,
}: {
  view: Pick<MentorshipCallView, "state" | "applyLabel">;
  page: "landing" | "bases";
}) {
  return (
    <nav
      aria-label={MENTORSHIP_COPY.programLink}
      className="bg-brand-lavender px-4 pt-3 sm:px-6"
    >
      <div className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-end gap-x-4 gap-y-1">
        {page === "bases" ? (
          <Link href={MENTORSHIP_PATH} className={linkClassName}>
            {MENTORSHIP_COPY.programLink}
          </Link>
        ) : (
          <Link href={MENTORSHIP_BASES_PATH} className={linkClassName}>
            {MENTORSHIP_COPY.basesLink}
          </Link>
        )}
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
