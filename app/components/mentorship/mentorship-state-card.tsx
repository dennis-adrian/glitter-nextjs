import type { ReactNode } from "react";

import { mentorshipScreenTitleClassName } from "@/app/components/mentorship/mentorship-form-shell";

/**
 * A screen that ends or interrupts the form: the round closed, the applicant
 * is under 18, the application was received. One card: title, a few lines
 * and the ways out.
 */
export default function MentorshipStateCard({
  title,
  icon,
  children,
  actions,
  status,
}: {
  title: string;
  icon?: ReactNode;
  children: ReactNode;
  actions: ReactNode;
  /** Announced when it replaces the form (`role="status"`). */
  status?: boolean;
}) {
  return (
    <div
      role={status ? "status" : undefined}
      className="flex flex-col items-start gap-4 rounded-[20px] border border-brand-border bg-brand-card px-6 py-7 text-base leading-6"
    >
      {icon}
      <h1
        tabIndex={-1}
        data-mentorship-focus
        className={mentorshipScreenTitleClassName}
      >
        {title}
      </h1>
      <div className="flex flex-col gap-4 break-words text-brand-neutral-strong">
        {children}
      </div>
      <div className="flex w-full flex-col gap-3 pt-2 sm:w-auto sm:flex-row sm:flex-wrap">
        {actions}
      </div>
    </div>
  );
}
