import { ArrowUpRightIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";

import DeleteScheduleEntry from "@/app/components/festivals/schedule/delete-schedule-entry";
import ScheduleCategoryIcon from "@/app/components/festivals/schedule/schedule-category-icon";
import ScheduleEntryDialog from "@/app/components/festivals/schedule/schedule-entry-dialog";
import PageBreadcrumbs from "@/app/components/navbar/page-breadcrumbs";
import { buttonVariants } from "@/app/components/ui/button";
import {
  POSTGRES_INT_MAX,
  SCHEDULE_COPY,
  festivalDayKeys,
  groupScheduleByDay,
  scheduleDayLabel,
  scheduleEntryLabel,
} from "@/app/lib/festival_schedule/definitions";
import { fetchFestivalSchedule } from "@/app/lib/festival_schedule/queries";
import { fetchFestivalWithDates } from "@/app/lib/festivals/actions";
import { formatTime } from "@/app/lib/formatters";
import { requireAdminOrFestivalAdmin } from "@/app/lib/users/helpers";
import { cn } from "@/app/lib/utils";

export const metadata: Metadata = { title: SCHEDULE_COPY.title };

const ParamsSchema = z.object({
  id: z.coerce.number().int().positive().max(POSTGRES_INT_MAX),
});

type PageProps = { params: Promise<{ id: string }> };

function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The festival's public schedule, day by day, for staff to fill in. */
export default async function SchedulePage({ params }: PageProps) {
  // The dashboard layout checks this too, but a layout is not a boundary.
  const profile = await requireAdminOrFestivalAdmin();
  if (!profile) redirect("/");

  const parsed = ParamsSchema.safeParse(await params);
  if (!parsed.success) notFound();
  const festivalId = parsed.data.id;

  const [festival, entries] = await Promise.all([
    fetchFestivalWithDates(festivalId),
    fetchFestivalSchedule(festivalId),
  ]);
  if (!festival) notFound();

  const days = festivalDayKeys(festival.festivalDates);
  const grouped = new Map(
    groupScheduleByDay(entries).map((day) => [day.day, day.entries]),
  );
  // Every festival day, filled or not, then any day the dates moved off.
  const allDays = [...new Set([...days, ...grouped.keys()])].sort();
  const isPublic = festival.status !== "draft";

  return (
    <div className="container flex flex-col gap-6 p-3 pb-10 md:p-6">
      <div className="flex flex-col gap-3">
        <PageBreadcrumbs
          labels={{ [`/dashboard/festivals/${festivalId}`]: festival.name }}
        />
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex min-w-0 flex-[1_1_20rem] flex-col gap-1">
            <h1
              data-installed-title=""
              className="font-display text-2xl font-bold md:text-3xl"
            >
              {SCHEDULE_COPY.title}
            </h1>
            <p className="text-sm text-muted-foreground">
              {SCHEDULE_COPY.adminSubtitle}
            </p>
          </div>
          <div className="flex max-w-full flex-wrap gap-2">
            {isPublic && entries.length > 0 ? (
              <Link
                href={`/festivals/${festivalId}#cronograma`}
                className={cn(buttonVariants({ variant: "outline", wrap: true }))}
              >
                Ver en la página
                <ArrowUpRightIcon className="ml-2 h-4 w-4 shrink-0" aria-hidden />
              </Link>
            ) : null}
            {days.length > 0 ? (
              <ScheduleEntryDialog festivalId={festivalId} days={days} />
            ) : null}
          </div>
        </div>
      </div>

      {days.length === 0 ? (
        <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
          {SCHEDULE_COPY.noDates}
        </p>
      ) : null}

      {allDays.map((day) => {
        const dayEntries = grouped.get(day) ?? [];
        return (
          <section
            key={day}
            aria-labelledby={`schedule-day-${day}`}
            className="min-w-0 rounded-xl border bg-card"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b p-4">
              <h2
                id={`schedule-day-${day}`}
                className="min-w-0 font-display text-lg font-bold"
              >
                {capitalize(scheduleDayLabel(day))}
                {days.includes(day) ? null : (
                  <span className="block text-xs font-normal text-muted-foreground">
                    Ya no es un día del festival.
                  </span>
                )}
              </h2>
            </div>
            {dayEntries.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground">
                Nada cargado para este día.
              </p>
            ) : (
              <ul className="divide-y">
                {dayEntries.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex flex-wrap items-start gap-x-4 gap-y-2 p-4"
                  >
                    <div className="w-20 shrink-0 text-sm font-semibold tabular-nums">
                      {formatTime(entry.startsAt)}
                      {entry.endsAt ? (
                        <span className="block text-xs font-normal text-muted-foreground">
                          a {formatTime(entry.endsAt)}
                        </span>
                      ) : null}
                    </div>
                    <div className="flex min-w-0 flex-[1_1_12rem] flex-col gap-0.5">
                      <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                        <ScheduleCategoryIcon
                          category={entry.category}
                          className="size-3.5 shrink-0"
                        />
                        <span className="min-w-0 break-words">
                          {scheduleEntryLabel(entry)}
                        </span>
                      </span>
                      <span className="break-words font-medium">
                        {entry.title}
                      </span>
                      {entry.location ? (
                        <span className="break-words text-sm text-muted-foreground">
                          {entry.location}
                        </span>
                      ) : null}
                      {entry.description ? (
                        <span className="break-words text-sm text-muted-foreground">
                          {entry.description}
                        </span>
                      ) : null}
                    </div>
                    <div className="ml-auto flex shrink-0 gap-1">
                      <ScheduleEntryDialog
                        festivalId={festivalId}
                        days={days}
                        entry={entry}
                      />
                      <DeleteScheduleEntry
                        festivalId={festivalId}
                        entryId={entry.id}
                        title={entry.title}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
