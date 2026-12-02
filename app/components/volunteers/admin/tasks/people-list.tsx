"use client";

import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback } from "react";

import { Badge } from "@/app/components/ui/badge";
import InfiniteList from "@/app/components/volunteers/admin/tasks/infinite-list";
import VolunteerListControls, {
  NoMatches,
} from "@/app/components/volunteers/admin/tasks/list-controls";
import { loadVolunteerPeoplePage } from "@/app/lib/volunteers/admin-actions";
import {
  DEFAULT_VOLUNTEER_PEOPLE_SORT,
  hasVolunteerListFilters,
  NO_VOLUNTEER_LIST_FILTERS,
  VOLUNTEER_PEOPLE_SORTS,
  type VolunteerFilterOptions,
  type VolunteerListFilters,
  type VolunteerPeopleSort,
} from "@/app/lib/volunteers/admin-list-filters";
import type {
  VolunteerPersonItem,
  VolunteerTaskShift,
} from "@/app/lib/volunteers/admin-task-queries";
import {
  busiestDayOverLimit,
  formatWeekdayName,
  plural,
  volunteerPeopleHref,
  volunteerPeopleQuery,
  volunteerPersonHref,
  VOLUNTEER_LIST_BATCH,
} from "@/app/lib/volunteers/admin-tasks";
import {
  compareShiftsByStart,
  formatShiftStartShort,
} from "@/app/lib/volunteers/format";

function PersonCard({
  festivalId,
  person,
  shifts,
  listQuery,
}: {
  festivalId: number;
  person: VolunteerPersonItem;
  shifts: VolunteerTaskShift[];
  /** The list's order and filters, for the way back and flipping. */
  listQuery: string;
}) {
  const marked = shifts.filter(
    (shift) => shift.isActive && person.availableShiftIds.includes(shift.id),
  ).length;
  const held = shifts
    .filter((shift) => person.assignedShiftIds.includes(shift.id))
    .sort(compareShiftsByStart);
  const over = busiestDayOverLimit(held);
  return (
    <Link
      href={volunteerPersonHref(
        festivalId,
        person.id,
        { kind: "personas" },
        null,
        listQuery,
      )}
      className="flex min-w-0 items-center gap-3 rounded-lg border bg-card px-4 py-3 text-card-foreground shadow-xs transition-colors hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          <strong className="font-semibold break-words wrap-anywhere">
            {person.fullName}
          </strong>
          {held.length === 0 && <Badge variant="amber">Sin turnos</Badge>}
          {over && (
            <Badge variant="outline">
              {over.count} turnos el {formatWeekdayName(over.day)}
            </Badge>
          )}
        </span>
        {held.length === 0 ? (
          <span className="break-words text-muted-foreground">
            1ª {person.firstChoiceRoleName} · puede{" "}
            {plural(marked, "turno", "turnos")}
          </span>
        ) : (
          <>
            <span className="break-words text-muted-foreground">
              {person.assignedRoleName ?? "Sin rol"} ·{" "}
              {plural(held.length, "turno asignado", "turnos asignados")} ·
              puede {plural(marked, "turno", "turnos")}
            </span>
            <span className="break-words">
              {held.map(formatShiftStartShort).join(" · ")}
            </span>
          </>
        )}
      </span>
      <ChevronRightIcon
        aria-hidden="true"
        className="size-4 shrink-0 text-muted-foreground"
      />
    </Link>
  );
}

/**
 * "Elegí una persona para darle turnos": the accepted people the search and
 * filters leave, those without shifts first unless another order is picked,
 * loading more as it scrolls.
 */
export default function VolunteerPeopleList({
  festivalId,
  items,
  total,
  matches = total,
  sort = DEFAULT_VOLUNTEER_PEOPLE_SORT,
  filters = NO_VOLUNTEER_LIST_FILTERS,
  options,
  shifts,
}: {
  festivalId: number;
  items: VolunteerPersonItem[];
  /** Every accepted person. */
  total: number;
  /** Those the search and filters leave. */
  matches?: number;
  sort?: VolunteerPeopleSort;
  filters?: VolunteerListFilters;
  /** The roles and shifts the filters offer. */
  options: VolunteerFilterOptions;
  shifts: VolunteerTaskShift[];
}) {
  const router = useRouter();
  const view = volunteerPeopleQuery(sort, filters);
  const loadMore = useCallback(
    (seenIds: number[]) =>
      loadVolunteerPeoplePage({ festivalId, view, seenIds }),
    [festivalId, view],
  );
  const show = (
    next: { sort: VolunteerPeopleSort; filters: VolunteerListFilters },
    how: "typed" | "picked" = "picked",
  ) => {
    const href = volunteerPeopleHref(festivalId, next.sort, next.filters);
    // Typing rewrites the entry it started from; the page stays where it is.
    if (how === "typed") router.replace(href, { scroll: false });
    else router.push(href, { scroll: false });
  };
  return (
    <section
      aria-labelledby="people-title"
      className="flex min-w-0 flex-col gap-2"
    >
      <h2 id="people-title" className="text-lg leading-7 font-semibold">
        Elegí una persona para darle turnos
      </h2>
      {total === 0 ? (
        <p className="text-muted-foreground">
          Todavía no hay personas aceptadas.
        </p>
      ) : (
        <>
          <VolunteerListControls
            sort={sort}
            sorts={VOLUNTEER_PEOPLE_SORTS}
            filters={filters}
            options={options}
            people
            onChange={show}
            className="mb-1.5"
          />
          {hasVolunteerListFilters(filters) && (
            <p aria-live="polite" className="text-muted-foreground">
              {matches} de{" "}
              {plural(total, "persona aceptada", "personas aceptadas")}
            </p>
          )}
          <InfiniteList
            // Another order or other filters are another list.
            key={view}
            initialItems={items}
            batchSize={VOLUNTEER_LIST_BATCH}
            loadMore={loadMore}
            loadingLabel="Cargando más personas"
            className="gap-2"
            skeletonClassName="mt-2"
            empty={
              <NoMatches
                filters={filters}
                noun="persona aceptada"
                onClear={() =>
                  show({ sort, filters: NO_VOLUNTEER_LIST_FILTERS })
                }
              />
            }
            renderItem={(person) => (
              <PersonCard
                festivalId={festivalId}
                person={person}
                shifts={shifts}
                listQuery={view}
              />
            )}
          />
        </>
      )}
    </section>
  );
}
