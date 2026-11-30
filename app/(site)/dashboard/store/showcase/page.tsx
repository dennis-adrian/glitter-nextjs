import type { Metadata } from "next";
import { redirect } from "next/navigation";

import ShowcaseOrderEditor from "@/app/components/store/showcase/showcase-order-editor";
import {
  resolveShowcaseContext,
  showcaseContextKey,
} from "@/app/lib/products/ordering-definitions";
import {
  fetchShowcaseContextGroups,
  fetchShowcaseProducts,
} from "@/app/lib/products/ordering-queries";
import { getCurrentUserProfile } from "@/app/lib/users/helpers";

export const metadata: Metadata = { title: "Vitrina" };

type Props = {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

export default async function ShowcasePage({ searchParams }: Props) {
  const profile = await getCurrentUserProfile();
  if (profile?.role !== "admin") redirect("/dashboard/store");

  const [params, groups] = await Promise.all([
    searchParams,
    fetchShowcaseContextGroups(),
  ]);
  const context = resolveShowcaseContext(params, groups);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold" data-installed-title="">
          Vitrina
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Decidí en qué orden aparecen los productos en la tienda, dentro de
          cada categoría y de cada colección.
        </p>
      </div>
      {context ? (
        <ShowcaseOrderEditor
          // A different list is a different editor: its unsaved order must
          // not leak into the next one.
          key={showcaseContextKey(context)}
          groups={groups}
          context={context}
          products={await fetchShowcaseProducts(context)}
        />
      ) : null}
    </div>
  );
}
