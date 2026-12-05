import Link from "next/link";

import MentorshipApplyButton from "@/app/components/mentorship/mentorship-apply-button";
import { buttonVariants } from "@/app/components/ui/button";
import {
  MENTORSHIP_BASES_TITLE,
  MENTORSHIP_BASES_VERSION_LINE,
  mentorshipBases,
} from "@/app/lib/mentorship/content";
import {
  MENTORSHIP_APPLY_PATH,
  MENTORSHIP_BASES_PDF_PATH,
  MENTORSHIP_COPY,
} from "@/app/lib/mentorship/definitions";
import type { MentorshipCallView } from "@/app/lib/mentorship/format";
import { cn } from "@/app/lib/utils";

function DownloadBasesLink({ size }: { size?: "lg" }) {
  return (
    <a
      href={MENTORSHIP_BASES_PDF_PATH}
      download
      className={buttonVariants({ variant: "outline", size })}
    >
      {MENTORSHIP_COPY.downloadBases}
    </a>
  );
}

/**
 * /apadrinamiento/bases: the full rules, rendered from the same sections the
 * PDF is built from (`mentorshipBases`), for the same round.
 */
export default function MentorshipBases({
  view,
  fromForm = false,
}: {
  view: MentorshipCallView;
  /**
   * Opened from the application form: the way on is back to the form, and
   * "Postular" would make no sense to someone already applying.
   */
  fromForm?: boolean;
}) {
  const sections = mentorshipBases(view);
  return (
    <div className="bg-brand-elevated text-base leading-[26px] text-brand-neutral-strong">
      <section className="bg-brand-lavender px-4 pt-6 pb-10 sm:px-6 sm:pt-8 sm:pb-12">
        <div className="mx-auto flex max-w-[1120px] flex-wrap items-end gap-6">
          <div className="flex min-w-0 flex-[999_1_420px] flex-col gap-3">
            <h1 className="font-display text-[clamp(36px,5vw,52px)] leading-[1.02] font-extrabold tracking-[-1px] break-words text-brand-ink">
              {MENTORSHIP_BASES_TITLE}
            </h1>
            <p className="text-sm leading-5 break-words">
              {MENTORSHIP_BASES_VERSION_LINE}
            </p>
          </div>
          <DownloadBasesLink />
        </div>
      </section>

      <div className="px-4 pt-10 pb-14 sm:px-6 sm:pt-12 sm:pb-18">
        <div className="mx-auto flex max-w-[1120px] flex-wrap items-start gap-x-12 gap-y-8">
          <nav
            aria-label="Contenido"
            className="min-w-0 flex-[1_1_240px] rounded-[20px] border border-brand-border bg-brand-card px-6 py-4 text-sm leading-5 lg:sticky lg:top-24"
          >
            <ol>
              {sections.map((section) => (
                <li key={section.id}>
                  <a
                    href={`#${section.id}`}
                    className="flex min-h-9 items-center py-1.5 break-words hover:text-primary hover:underline"
                  >
                    {section.heading}
                  </a>
                </li>
              ))}
            </ol>
          </nav>

          <article className="flex max-w-[720px] min-w-0 flex-[999_1_560px] flex-col gap-9">
            {sections.map((section) => (
              <section
                key={section.id}
                id={section.id}
                aria-labelledby={`${section.id}-title`}
                className={cn(
                  "flex scroll-mt-24 flex-col gap-2.5 break-words",
                  section.highlighted &&
                    "rounded-[20px] bg-brand-coral-soft p-5 sm:p-6",
                )}
              >
                <h2
                  id={`${section.id}-title`}
                  className="font-display text-[26px] leading-8 font-bold text-brand-ink"
                >
                  {section.heading}
                </h2>
                {section.blocks.map((block, blockIndex) =>
                  block.type === "paragraph" ? (
                    <p key={blockIndex}>{block.text}</p>
                  ) : (
                    <ul
                      key={blockIndex}
                      className="flex list-disc flex-col gap-1.5 pl-[22px] marker:text-brand-primary"
                    >
                      {block.items.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  ),
                )}
              </section>
            ))}

            <div className="flex flex-wrap gap-3 pt-2">
              {fromForm ? (
                <Link
                  href={MENTORSHIP_APPLY_PATH}
                  className={buttonVariants({ variant: "cta", size: "lg" })}
                >
                  {MENTORSHIP_COPY.backToApplication}
                </Link>
              ) : (
                <MentorshipApplyButton
                  view={view}
                  compact={view.state === "open"}
                />
              )}
              <DownloadBasesLink size="lg" />
            </div>
          </article>
        </div>
      </div>
    </div>
  );
}
