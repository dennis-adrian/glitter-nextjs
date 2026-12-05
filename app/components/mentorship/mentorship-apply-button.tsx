import Link from "next/link";

import { Button, buttonVariants } from "@/app/components/ui/button";
import {
  MENTORSHIP_APPLY_PATH,
  MENTORSHIP_COPY,
} from "@/app/lib/mentorship/definitions";
import type { MentorshipCallView } from "@/app/lib/mentorship/format";

type Props = {
  view: Pick<MentorshipCallView, "state" | "applyLabel">;
  variant?: "cta" | "secondary";
  size?: "sm" | "default" | "lg";
  /** "Postular" instead of the dated label: the header and the page's end. */
  compact?: boolean;
  className?: string;
};

/**
 * Every "Postular" button of the program. It follows the round's dates: a
 * link to the form while the round is open, and a disabled button before it
 * opens ("Postulá desde el 5 de diciembre") and after it closes
 * ("Convocatoria cerrada").
 */
export default function MentorshipApplyButton({
  view,
  variant = "cta",
  size = "lg",
  compact = false,
  className,
}: Props) {
  const label = compact ? MENTORSHIP_COPY.apply : view.applyLabel;

  if (view.state !== "open") {
    return (
      <Button
        type="button"
        variant={variant}
        size={size}
        wrap
        disabled
        className={className}
      >
        {label}
      </Button>
    );
  }

  return (
    <Link
      href={MENTORSHIP_APPLY_PATH}
      // The form is a dynamic page: prefetch all of it, not just its loading
      // state, so the click renders without a wait.
      prefetch
      className={buttonVariants({ variant, size, wrap: true, className })}
    >
      {label}
    </Link>
  );
}
