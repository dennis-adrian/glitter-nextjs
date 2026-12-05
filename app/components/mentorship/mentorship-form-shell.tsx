import Link from "next/link";
import type { ReactNode } from "react";

import GlitterLogo from "@/app/components/landing/glitter-logo";
import {
  MENTORSHIP_BASES_PATH,
  MENTORSHIP_COPY,
  MENTORSHIP_PATH,
} from "@/app/lib/mentorship/definitions";

const linkClassName =
  "inline-flex min-h-11 items-center text-sm font-semibold text-brand-ink hover:underline";

/**
 * The frame of /apadrinamiento/postular, which shows no site navigation: the
 * logo, the way back to the program and its bases, and one narrow column.
 */
export default function MentorshipFormShell({
  children,
  busy,
}: {
  children: ReactNode;
  busy?: boolean;
}) {
  return (
    <div
      className="flex min-h-dvh flex-col bg-brand-lavender text-sm leading-5 text-brand-neutral-strong"
      aria-busy={busy || undefined}
    >
      <header className="px-4 py-3 sm:px-6 sm:py-4">
        <div className="mx-auto flex max-w-[1120px] flex-wrap items-center gap-x-4 gap-y-1">
          <Link
            href="/"
            aria-label="Productora Glitter, inicio"
            className="mr-auto"
          >
            <GlitterLogo height={40} width={40} variant="dark" />
          </Link>
          {/* The loading frame names nothing: the flag is not checked yet. */}
          {busy ? (
            <span className="min-h-11" />
          ) : (
            <>
              <Link href={MENTORSHIP_PATH} className={linkClassName}>
                {MENTORSHIP_COPY.programLink}
              </Link>
              <Link href={MENTORSHIP_BASES_PATH} className={linkClassName}>
                {MENTORSHIP_COPY.basesLink}
              </Link>
            </>
          )}
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-[640px] flex-col gap-5 px-4 pt-2 pb-8 sm:px-6 sm:pt-8 sm:pb-14">
        {children}
      </main>
    </div>
  );
}

export const mentorshipScreenTitleClassName =
  "font-display text-[32px] leading-[34px] font-extrabold break-words text-brand-ink outline-none";
