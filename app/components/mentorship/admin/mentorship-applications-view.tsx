import Link from "next/link";

import MentorshipApplicationsList from "@/app/components/mentorship/admin/mentorship-applications-list";
import { mentorshipCallSummary } from "@/app/components/mentorship/admin/mentorship-calls-list";
import { MentorshipCallStateBadge } from "@/app/components/mentorship/admin/mentorship-status-badge";
import StatTile from "@/app/components/molecules/stat-tile";
import { buttonVariants } from "@/app/components/ui/button";
import { Card, CardContent, CardHeader } from "@/app/components/ui/card";
import {
  MENTORSHIP_STATUS_FILTER_LABELS,
  MENTORSHIP_STATUS_FILTERS,
  mentorshipCallAdminPath,
  mentorshipCallResultsAdminPath,
  mentorshipCallSettingsAdminPath,
  type MentorshipAdminCall,
  type MentorshipApplicationsPage,
  type MentorshipStatusTotals,
} from "@/app/lib/mentorship/admin-definitions";
import {
  mentorshipListHref,
  type MentorshipListFilters,
} from "@/app/lib/mentorship/admin-list-filters";
import {
  formatMentorshipIsoDate,
  mentorshipCallState,
} from "@/app/lib/mentorship/format";
import { cn } from "@/app/lib/utils";

/** Tiles shown on phones; the rest only from md up (the chips carry them). */
const PHONE_TILES = 2;

/**
 * How many applications the round holds, with no filter. On phones only the
 * total and the pending count show; the other states are on the chips below.
 */
function StatusTiles({
  totals,
  places,
}: {
  totals: MentorshipStatusTotals;
  places: number;
}) {
  const tiles = [
    { key: "all", label: "Postulaciones", value: totals.all },
    {
      key: "pending",
      label: "Pendientes",
      value: totals.pending,
      tone: totals.pending > 0 ? ("amber" as const) : undefined,
    },
    {
      key: "shortlisted",
      label: "Preseleccionadas",
      value: totals.shortlisted,
    },
    {
      key: "accepted",
      label: "Aceptadas",
      value: `${totals.accepted} de ${places}`,
    },
  ];
  return (
    <ul
      aria-label="Postulaciones por estado"
      className="grid grid-cols-2 gap-2 md:grid-cols-4 md:gap-3"
    >
      {tiles.map((tile, index) => (
        <li
          key={tile.key}
          className={cn("min-w-0", index >= PHONE_TILES && "max-md:hidden")}
        >
          <StatTile label={tile.label} value={tile.value} tone={tile.tone} />
        </li>
      ))}
    </ul>
  );
}

/**
 * The status chips, each with how many it holds under the search and the
 * other filters. Links, so a narrowed list can be shared or reloaded; the
 * search, the two filters and the pager live in the table below.
 */
function StatusChips({
  basePath,
  filters,
  counts,
}: {
  basePath: string;
  filters: MentorshipListFilters;
  counts: MentorshipApplicationsPage["counts"];
}) {
  return (
    <nav
      aria-label="Estado de las postulaciones"
      className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1 md:mx-0 md:flex-wrap md:overflow-visible md:px-0 md:pb-0 [&::-webkit-scrollbar]:hidden"
    >
      {MENTORSHIP_STATUS_FILTERS.map((status) => {
        const active = status === filters.status;
        return (
          <Link
            key={status}
            href={mentorshipListHref(basePath, filters, { status })}
            scroll={false}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none md:min-h-7",
              active
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border text-foreground hover:bg-muted",
            )}
          >
            {MENTORSHIP_STATUS_FILTER_LABELS[status]}{" "}
            <span className="tabular-nums">{counts[status]}</span>
          </Link>
        );
      })}
    </nav>
  );
}

/**
 * /dashboard/apadrinamiento/[callId], from plain data: the round, the stat
 * tiles, the links to its result emails and its setup, and the
 * "Postulaciones" card with its chips and list.
 */
export default function MentorshipApplicationsView({
  call,
  page,
  filters,
  now,
}: {
  call: MentorshipAdminCall;
  page: MentorshipApplicationsPage;
  filters: MentorshipListFilters;
  /** "Now", for whether the round is open; tests pin it. */
  now?: Date;
}) {
  const basePath = mentorshipCallAdminPath(call.id);

  return (
    <div className="container flex min-w-0 flex-col gap-4 p-3 pb-10 md:p-6">
      <div className="flex min-w-0 flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1
            className="text-2xl font-bold break-words md:text-3xl"
            data-installed-title=""
          >
            {call.title}
          </h1>
          <p className="mt-1 break-words text-muted-foreground">
            {mentorshipCallSummary(call)} · Resultados el{" "}
            {formatMentorshipIsoDate(call.resultsOn)}
          </p>
        </div>
        <MentorshipCallStateBadge
          state={mentorshipCallState(call, now)}
          className="shrink-0"
        />
      </div>

      <nav
        aria-label="Acciones de la convocatoria"
        className="flex min-w-0 flex-wrap gap-2"
      >
        <Link
          href={mentorshipCallResultsAdminPath(call.id)}
          className={buttonVariants({
            variant: "outline",
            wrap: true,
            className: "min-h-11 max-md:flex-1 max-md:basis-40 md:min-h-10",
          })}
        >
          Correos de resultado
        </Link>
        <Link
          href={mentorshipCallSettingsAdminPath(call.id)}
          className={buttonVariants({
            variant: "outline",
            wrap: true,
            className: "min-h-11 max-md:flex-1 max-md:basis-32 md:min-h-10",
          })}
        >
          Configurar
        </Link>
      </nav>

      <StatusTiles totals={call.statusTotals} places={call.places} />

      <Card
        role="region"
        aria-labelledby="mentorship-applications-title"
        className="max-md:border-0 max-md:bg-transparent max-md:shadow-none"
      >
        <CardHeader className="gap-3 space-y-0 px-0 pt-2 pb-3 md:p-6 md:pb-3">
          <h2
            id="mentorship-applications-title"
            className="text-lg leading-tight font-semibold max-md:sr-only"
          >
            Postulaciones
          </h2>
          <StatusChips
            basePath={basePath}
            filters={filters}
            counts={page.counts}
          />
        </CardHeader>
        <CardContent className="p-0 md:p-6 md:pt-0">
          <MentorshipApplicationsList
            callId={call.id}
            items={page.items}
            total={page.total}
            filters={filters}
          />
        </CardContent>
      </Card>
    </div>
  );
}
