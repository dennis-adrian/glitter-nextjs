import { MapPinIcon } from "lucide-react";

import ScheduleCategoryIcon from "@/app/components/festivals/schedule/schedule-category-icon";
import {
  SCHEDULE_COPY,
  groupScheduleByDay,
  scheduleEntryLabel,
  type ScheduleEntry,
} from "@/app/lib/festival_schedule/definitions";
import { fetchFestivalSchedule } from "@/app/lib/festival_schedule/queries";
import { formatTime } from "@/app/lib/formatters";
import { cn } from "@/app/lib/utils";

function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function Entry({ entry }: { entry: ScheduleEntry }) {
  return (
    <li className="flex gap-3 py-3 sm:gap-4">
      {/* Wide enough for "12:30 PM" at this size, so titles line up. */}
      <div className="w-18 shrink-0 text-sm font-semibold tabular-nums text-brand-ink">
        <time dateTime={entry.startsAt.toISOString()}>
          {formatTime(entry.startsAt)}
        </time>
        {entry.endsAt ? (
          <span className="block text-xs font-normal text-brand-neutral">
            a {formatTime(entry.endsAt)}
          </span>
        ) : null}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-brand-primary">
          <ScheduleCategoryIcon
            category={entry.category}
            className="size-3.5 shrink-0"
          />
          <span className="min-w-0 break-words">
            {scheduleEntryLabel(entry)}
          </span>
        </span>
        <span className="break-words font-semibold text-brand-ink">
          {entry.title}
        </span>
        {entry.description ? (
          <span className="break-words text-sm text-brand-neutral">
            {entry.description}
          </span>
        ) : null}
        {entry.location ? (
          <span className="flex items-start gap-1 text-xs text-brand-neutral">
            <MapPinIcon className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-words">{entry.location}</span>
          </span>
        ) : null}
      </div>
    </li>
  );
}

/**
 * "Cronograma" on the public festival page: what happens each day and at
 * what time. Nothing at all while the schedule is empty, so a festival that
 * has not announced it shows no empty heading.
 */
export default async function FestivalSchedule({
  festivalId,
}: {
  festivalId: number;
}) {
  const days = groupScheduleByDay(await fetchFestivalSchedule(festivalId));
  if (days.length === 0) return null;

  return (
    <section
      id="cronograma"
      tabIndex={-1}
      aria-labelledby="festival-schedule-title"
      className="scroll-mt-24 space-y-5 outline-none"
    >
      <div className="max-w-2xl">
        <h2
          id="festival-schedule-title"
          className="font-display text-3xl font-bold tracking-tight sm:text-4xl"
        >
          {SCHEDULE_COPY.title}
        </h2>
        <p className="mt-2 text-sm text-muted-foreground sm:text-base">
          {SCHEDULE_COPY.publicLead}
        </p>
      </div>
      <div
        className={cn(
          "grid items-start gap-4",
          days.length > 1 && "md:grid-cols-2",
        )}
      >
        {days.map((day) => (
          <section
            key={day.day}
            aria-labelledby={`festival-schedule-${day.day}`}
            className="min-w-0 rounded-2xl border border-brand-border bg-brand-card p-4 sm:p-5"
          >
            <h3
              id={`festival-schedule-${day.day}`}
              className="font-display text-lg font-bold text-brand-ink"
            >
              {capitalize(day.label)}
            </h3>
            <ol className="mt-1 divide-y divide-brand-border">
              {day.entries.map((entry) => (
                <Entry key={entry.id} entry={entry} />
              ))}
            </ol>
          </section>
        ))}
      </div>
    </section>
  );
}
