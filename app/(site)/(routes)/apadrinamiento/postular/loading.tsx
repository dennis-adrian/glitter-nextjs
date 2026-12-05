import MentorshipApplicationLoading from "@/app/components/mentorship/mentorship-application-loading";

/**
 * The form's instant state on navigation from /apadrinamiento.
 * `data-bare-page` hides the site navigation at once, as the page itself does.
 */
export default function Loading() {
  return (
    <div data-bare-page="">
      <MentorshipApplicationLoading />
    </div>
  );
}
