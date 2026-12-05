import Link from "next/link";
import type { ReactNode } from "react";

import GlitterLogo from "@/app/components/landing/glitter-logo";

/**
 * The frame of /apadrinamiento/postular, which shows no site navigation
 * (`data-bare-page`): a header and one narrow column.
 *
 * The header is the logo alone on the screens that end the form (closed,
 * under 18, received) and while it loads. The form passes its own: the
 * volunteer form's bar on a phone (back, step count, exit, progress) and
 * logo plus "Salir del formulario" on desktop.
 */
export default function MentorshipFormShell({
  children,
  header,
  busy,
}: {
  children: ReactNode;
  header?: ReactNode;
  busy?: boolean;
}) {
  return (
    <div
      className="flex min-h-dvh flex-col bg-brand-lavender text-sm leading-5 text-brand-neutral-strong"
      aria-busy={busy || undefined}
    >
      {header ?? (
        <header className="px-4 py-3 sm:px-6 sm:py-4">
          <div className="mx-auto flex max-w-[1120px] items-center">
            <MentorshipFormLogo />
          </div>
        </header>
      )}
      <main className="mx-auto flex w-full max-w-[640px] flex-col gap-5 px-4 pt-5 pb-8 sm:px-6 sm:pt-8 sm:pb-14">
        {children}
      </main>
    </div>
  );
}

export function MentorshipFormLogo() {
  return (
    <Link href="/" aria-label="Productora Glitter, inicio">
      <GlitterLogo height={40} width={40} variant="dark" />
    </Link>
  );
}

export const mentorshipScreenTitleClassName =
  "font-display text-[32px] leading-[34px] font-extrabold break-words text-brand-ink outline-none";
