import type { Metadata } from "next";

import { AssignModeNav } from "@/app/components/volunteers/admin/tasks/assign-shift-list";
import VolunteerPeopleList from "@/app/components/volunteers/admin/tasks/people-list";
import {
  AssignStrip,
  NoCallState,
} from "@/app/components/volunteers/admin/tasks/task-layouts";
import { VolunteerTaskSummary } from "@/app/components/volunteers/admin/tasks/volunteer-task-frame";
import type { RawSearchParams } from "@/app/lib/credits/admin-definitions";
import {
  hasVolunteerListFilters,
  parseVolunteerListFilters,
  parseVolunteerPeopleSort,
  volunteerFilterOptions,
} from "@/app/lib/volunteers/admin-list-filters";
import { loadVolunteerTaskPage } from "@/app/lib/volunteers/admin-task-page";
import {
  countAcceptedPeople,
  fetchAcceptedPeoplePage,
} from "@/app/lib/volunteers/admin-task-queries";
import {
  remainingPlaces,
  VOLUNTEER_LIST_BATCH,
} from "@/app/lib/volunteers/admin-tasks";

export const metadata: Metadata = { title: "Asignar por persona" };

/**
 * Asignar, by person, below the tasks' header: accepted people, those
 * without shifts first unless `orden` says otherwise, narrowed by the URL's
 * search and filters.
 */
export default async function VolunteerPeoplePage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<RawSearchParams>;
}) {
  const { festivalId, call } = await loadVolunteerTaskPage(
    (await props.params).id,
  );
  const searchParams = await props.searchParams;
  const sort = parseVolunteerPeopleSort(searchParams.orden);
  const filters = parseVolunteerListFilters(searchParams, { people: true });
  const total = call.statusTotals.accepted;
  const [items, matches] = call.settings
    ? await Promise.all([
        fetchAcceptedPeoplePage(festivalId, [], VOLUNTEER_LIST_BATCH, {
          sort,
          filters,
        }),
        hasVolunteerListFilters(filters)
          ? countAcceptedPeople(festivalId, filters)
          : total,
      ])
    : [[], total];

  const summary = (
    <VolunteerTaskSummary
      task="asignar"
      pending={call.statusTotals.pending}
      places={remainingPlaces(call.shifts).places}
      strip={call.settings ? <AssignStrip call={call} /> : null}
    />
  );
  if (!call.settings) {
    return (
      <>
        {summary}
        <NoCallState festivalId={festivalId} />
      </>
    );
  }

  return (
    <div className="flex w-full max-w-2xl min-w-0 flex-col gap-3.5">
      {summary}
      <AssignModeNav
        festivalId={festivalId}
        mode="persona"
        withoutShifts={call.acceptedWithoutShifts}
      />
      <VolunteerPeopleList
        festivalId={festivalId}
        items={items}
        total={total}
        matches={matches}
        sort={sort}
        filters={filters}
        options={volunteerFilterOptions(call)}
        shifts={call.shifts}
      />
    </div>
  );
}
