import LineupExportDialog from "@/app/components/festivals/participants/lineup-export-dialog";
import ParticipantsTable from "@/app/components/festivals/participants/table";
import TableSkeleton from "@/app/components/users/skeletons/table";
import {
  ParticipantsParamsSchema,
  ParticipantsParamsSchemaType,
} from "@/app/(site)/dashboard/festivals/[id]/participants/schemas";
import { getCurrentUserProfile } from "@/app/lib/users/helpers";
import { notFound } from "next/navigation";
import { Suspense } from "react";

type PageProps = {
  params: Promise<ParticipantsParamsSchemaType>;
};
export default async function Page(props: PageProps) {
  const params = await props.params;
  const validatedParams = ParticipantsParamsSchema.safeParse(params);
  if (!validatedParams.success) notFound();
  const profile = await getCurrentUserProfile();

  return (
    <div className="container p-4 md:p6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold" data-installed-title="">
          Participantes
        </h1>
        <LineupExportDialog
          festivalId={validatedParams.data.id}
          isAdmin={profile?.role === "admin"}
        />
      </div>
      <Suspense fallback={<TableSkeleton />}>
        <ParticipantsTable festivalId={validatedParams.data.id} />
      </Suspense>
    </div>
  );
}
