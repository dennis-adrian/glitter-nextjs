import SuppliesAccessNotice from "@/app/components/organisms/store/supplies-access-notice";
import { isSignedIn } from "@/app/lib/impersonation/viewer";
import { getCurrentUserProfile } from "@/app/lib/users/helpers";

/**
 * Insumos is for verified profiles only. Every page of the section goes
 * through this, so a category page cannot be a way around the rule.
 */
export default async function SuppliesAccess({
  returnTo,
  children,
}: {
  returnTo: string;
  children: React.ReactNode;
}) {
  // getCurrentUserProfile() returns null both when signed out and when the
  // profile lookup fails, so authentication state comes from Clerk directly.
  const signedIn = await isSignedIn();
  const profile = await getCurrentUserProfile();

  if (profile?.status !== "verified") {
    return (
      <SuppliesAccessNotice
        variant={signedIn ? "unverified" : "signed_out"}
        returnTo={returnTo}
      />
    );
  }

  return <>{children}</>;
}
