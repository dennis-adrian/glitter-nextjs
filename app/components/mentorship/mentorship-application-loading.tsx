import MentorshipFormShell from "@/app/components/mentorship/mentorship-form-shell";
import { Skeleton } from "@/app/components/ui/skeleton";

/**
 * What /apadrinamiento/postular shows the instant it is opened, while the
 * server reads the round: the form's own frame with placeholders, so the page
 * never sits blank after "Postular". No text of the program: this renders
 * before the feature flag is checked.
 */
export default function MentorshipApplicationLoading() {
  return (
    <MentorshipFormShell busy>
      <span className="sr-only">Cargando…</span>
      <div className="flex flex-col gap-2.5" aria-hidden>
        <Skeleton className="h-[34px] w-3/5" />
        <Skeleton className="h-5 w-full" />
      </div>
      <Skeleton className="h-[420px] w-full rounded-[20px]" aria-hidden />
    </MentorshipFormShell>
  );
}
