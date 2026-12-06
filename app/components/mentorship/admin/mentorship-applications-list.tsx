"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { ArrowUpDownIcon, ExternalLinkIcon } from "lucide-react";
import Link from "next/link";

import MentorshipStatusBadge from "@/app/components/mentorship/admin/mentorship-status-badge";
import { buttonVariants } from "@/app/components/ui/button";
import { DataTableColumnHeader } from "@/app/components/ui/data_table/column-header";
import { DataTable } from "@/app/components/ui/data_table/data-table";
import {
  ageAtApplication,
  formatMentorshipShortDate,
  MENTORSHIP_ADMIN_COPY,
  MENTORSHIP_MERCH_BUDGET_ADMIN_LABELS,
  MENTORSHIP_REFERRAL_ADMIN_LABELS,
  MENTORSHIP_WEEKLY_HOURS_ADMIN_LABELS,
  mentorshipApplicationAdminPath,
  mentorshipCallAdminPath,
  type MentorshipApplicationListItem,
  type MentorshipStatusFilter,
} from "@/app/lib/mentorship/admin-definitions";
import {
  DEFAULT_MENTORSHIP_PAGE_SIZE,
  hasMentorshipListFilters,
  MENTORSHIP_ADMIN_PAGE_SIZES,
  MENTORSHIP_LIST_DIRECTION_LABELS,
  MENTORSHIP_LIST_PARAMS,
  MENTORSHIP_LIST_SORT_COLUMN,
  mentorshipListHref,
  mentorshipListQuery,
  withMentorshipListQuery,
  type MentorshipListFilters,
} from "@/app/lib/mentorship/admin-list-filters";
import { MENTORSHIP_REFERRAL_VALUES } from "@/app/lib/mentorship/definitions";
import { isMentorshipLink } from "@/app/lib/mentorship/schema";
import { cn, stateOptions } from "@/app/lib/utils";
import { formatYears } from "@/app/lib/volunteers/format";

/** An applicant's name as a link to their application. */
const nameLinkClass =
  "font-semibold text-primary underline-offset-2 hover:underline focus-visible:underline";

const EMPTY_BY_STATUS: Record<MentorshipStatusFilter, string> = {
  all: "Todavía no llegó ninguna postulación.",
  pending: "No hay postulaciones pendientes.",
  shortlisted: "Todavía no hay postulaciones preseleccionadas.",
  accepted: "Todavía no hay postulaciones aceptadas.",
  waitlist: "No hay postulaciones en lista de espera.",
  rejected: "No hay postulaciones no aceptadas.",
};

/** What the list says when the current chip and filters match nothing. */
export function mentorshipApplicationsEmptyMessage(
  filters: MentorshipListFilters,
) {
  if (hasMentorshipListFilters(filters)) {
    return "Ninguna postulación coincide con la búsqueda y los filtros.";
  }
  return EMPTY_BY_STATUS[filters.status];
}

const columnTitles = {
  applicant: "Postulante",
  age: "Edad",
  place: "Ciudad",
  portfolio: "Portafolio",
  weeklyHours: "Horas por semana",
  merchBudget: "Monto para merch",
  sales: "¿Ya vendió?",
  [MENTORSHIP_LIST_SORT_COLUMN]: "Recibida",
  status: "Estado",
};

function ageLabel(item: MentorshipApplicationListItem) {
  const age = ageAtApplication(item.birthdate, item.createdAt);
  return age === null ? null : formatYears(age);
}

/** "Cochabamba, Cochabamba": the city, then the department. */
function placeLabel(item: MentorshipApplicationListItem) {
  return [item.city, item.department].filter(Boolean).join(", ");
}

const dash = <span className="text-muted-foreground">—</span>;

/** Opens in a new tab; a stored value that is not a link is not offered. */
function PortfolioLink({
  item,
  label = MENTORSHIP_ADMIN_COPY.openPortfolio,
  className,
}: {
  item: MentorshipApplicationListItem;
  /** The visible text; the accessible name always says whose it is. */
  label?: string;
  className?: string;
}) {
  if (!isMentorshipLink(item.portfolioUrl)) return dash;
  return (
    <a
      href={item.portfolioUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Abrir el portafolio de ${item.fullName} en una pestaña nueva`}
      className={cn(
        "inline-flex items-center gap-1.5 font-semibold whitespace-nowrap text-primary underline-offset-2 hover:underline focus-visible:underline",
        className,
      )}
    >
      {label}
      <ExternalLinkIcon aria-hidden="true" className="size-4 shrink-0" />
    </a>
  );
}

type RowContext = {
  callId: number;
  /** The list's own query, so an application opened from it leads back. */
  listQuery: string;
};

function applicationHref(
  { callId, listQuery }: RowContext,
  item: MentorshipApplicationListItem,
) {
  return withMentorshipListQuery(
    mentorshipApplicationAdminPath(callId, item.id),
    listQuery,
  );
}

/** The table's columns, from md. Only "Recibida" sorts. */
function columns(
  context: RowContext,
): ColumnDef<MentorshipApplicationListItem>[] {
  return [
    {
      id: "applicant",
      header: columnTitles.applicant,
      enableSorting: false,
      enableHiding: false,
      cell: ({ row: { original: item } }) => (
        <div className="max-w-60 min-w-44">
          <Link
            href={applicationHref(context, item)}
            className={cn("break-words", nameLinkClass)}
          >
            {item.fullName}
          </Link>
          {item.artistName && <p className="break-words">{item.artistName}</p>}
          <p className="wrap-anywhere text-muted-foreground">{item.email}</p>
        </div>
      ),
    },
    {
      id: "age",
      header: columnTitles.age,
      enableSorting: false,
      cell: ({ row: { original: item } }) => (
        <span className="whitespace-nowrap tabular-nums">
          {ageLabel(item) ?? dash}
        </span>
      ),
    },
    {
      id: "place",
      header: columnTitles.place,
      enableSorting: false,
      cell: ({ row: { original: item } }) => (
        <div className="max-w-36 min-w-24 break-words">{placeLabel(item)}</div>
      ),
    },
    {
      id: "portfolio",
      header: columnTitles.portfolio,
      enableSorting: false,
      cell: ({ row: { original: item } }) => (
        <PortfolioLink item={item} label="Abrir" />
      ),
    },
    {
      id: "weeklyHours",
      header: columnTitles.weeklyHours,
      enableSorting: false,
      cell: ({ row: { original: item } }) => (
        <span className="whitespace-nowrap tabular-nums">
          {MENTORSHIP_WEEKLY_HOURS_ADMIN_LABELS[item.weeklyHours]}
        </span>
      ),
    },
    {
      id: "merchBudget",
      header: columnTitles.merchBudget,
      enableSorting: false,
      cell: ({ row: { original: item } }) => (
        <div className="max-w-28 min-w-20 break-words">
          {MENTORSHIP_MERCH_BUDGET_ADMIN_LABELS[item.merchBudget]}
        </div>
      ),
    },
    {
      id: "sales",
      header: columnTitles.sales,
      enableSorting: false,
      cell: ({ row: { original: item } }) =>
        item.hasSalesExperience ? "Sí" : dash,
    },
    {
      id: MENTORSHIP_LIST_SORT_COLUMN,
      // TanStack only lets a column with an accessor sort; the server does
      // the sorting, so the value itself is never compared.
      accessorFn: (item) => item.createdAt.getTime(),
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={columnTitles[MENTORSHIP_LIST_SORT_COLUMN]}
        />
      ),
      enableSorting: true,
      sortDescFirst: true,
      cell: ({ row: { original: item } }) => (
        <span className="whitespace-nowrap tabular-nums">
          {formatMentorshipShortDate(item.createdAt)}
        </span>
      ),
    },
    {
      id: "status",
      header: columnTitles.status,
      enableSorting: false,
      cell: ({ row: { original: item } }) => (
        <MentorshipStatusBadge
          status={item.status}
          className="whitespace-nowrap"
        />
      ),
    },
  ];
}

/** One application on a phone: who, the answers worth a glance, the link. */
function ApplicationCard({
  item,
  context,
}: {
  item: MentorshipApplicationListItem;
  context: RowContext;
}) {
  const age = ageLabel(item);
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-lg border bg-card p-3 text-sm">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Link
          href={applicationHref(context, item)}
          className={cn("min-w-0 wrap-anywhere", nameLinkClass)}
        >
          {item.fullName}
        </Link>
        <MentorshipStatusBadge status={item.status} />
      </div>
      <div className="min-w-0">
        {item.artistName && <p className="wrap-anywhere">{item.artistName}</p>}
        <p className="wrap-anywhere text-muted-foreground">{item.email}</p>
        <p className="break-words text-muted-foreground tabular-nums">
          {[age, placeLabel(item)].filter(Boolean).join(" · ")}
        </p>
      </div>
      <dl className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5">
        <dt className="text-muted-foreground">{columnTitles.weeklyHours}</dt>
        <dd className="break-words tabular-nums">
          {MENTORSHIP_WEEKLY_HOURS_ADMIN_LABELS[item.weeklyHours]}
        </dd>
        <dt className="text-muted-foreground">{columnTitles.merchBudget}</dt>
        <dd className="break-words">
          {MENTORSHIP_MERCH_BUDGET_ADMIN_LABELS[item.merchBudget]}
        </dd>
        <dt className="text-muted-foreground">{columnTitles.sales}</dt>
        <dd>{item.hasSalesExperience ? "Sí" : "No respondió"}</dd>
      </dl>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3">
        <PortfolioLink item={item} className="min-h-11" />
        <span className="text-muted-foreground tabular-nums">
          Recibida el {formatMentorshipShortDate(item.createdAt)}
        </span>
      </div>
    </div>
  );
}

/**
 * One page of a round's applications on the dashboard's server table: the
 * search, the "Departamento" and "Cómo se enteró" filters, the order and the
 * pager are URL state; a card per application on phones, where the order is
 * a link of its own since there is no column header to tap.
 */
export default function MentorshipApplicationsList({
  callId,
  items,
  total,
  filters,
}: {
  callId: number;
  items: MentorshipApplicationListItem[];
  total: number;
  /** The URL as the server parsed it: what actually applies. */
  filters: MentorshipListFilters;
}) {
  const context = { callId, listQuery: mentorshipListQuery(filters) };
  const nextDirection = filters.direction === "desc" ? "asc" : "desc";

  return (
    <DataTable
      columns={columns(context)}
      data={items}
      columnTitles={columnTitles}
      getRowId={(item) => String(item.id)}
      // Nine columns: the tighter rows keep most of them on a laptop screen.
      density="compact"
      server={{
        rowCount: total,
        defaultPageSize: DEFAULT_MENTORSHIP_PAGE_SIZE,
        defaultSorting: { id: MENTORSHIP_LIST_SORT_COLUMN, desc: true },
      }}
      pageSizes={MENTORSHIP_ADMIN_PAGE_SIZES}
      searchPlaceholder="Buscar por nombre o correo"
      filters={[
        {
          columnId: "department",
          param: MENTORSHIP_LIST_PARAMS.departments,
          label: "Departamento",
          options: stateOptions,
        },
        {
          columnId: "referral",
          param: MENTORSHIP_LIST_PARAMS.referralSources,
          label: "Cómo se enteró",
          options: MENTORSHIP_REFERRAL_VALUES.map((value) => ({
            value,
            label: MENTORSHIP_REFERRAL_ADMIN_LABELS[value],
          })),
        },
      ]}
      toolbar={
        <Link
          href={mentorshipListHref(mentorshipCallAdminPath(callId), filters, {
            direction: nextDirection,
          })}
          scroll={false}
          aria-label={`Orden: ${MENTORSHIP_LIST_DIRECTION_LABELS[filters.direction].toLowerCase()}. Cambiar a ${MENTORSHIP_LIST_DIRECTION_LABELS[nextDirection].toLowerCase()}`}
          className={buttonVariants({
            variant: "outline",
            size: "sm",
            wrap: true,
            className: "min-h-11 gap-1.5 md:hidden",
          })}
        >
          <ArrowUpDownIcon aria-hidden="true" className="size-4 shrink-0" />
          {MENTORSHIP_LIST_DIRECTION_LABELS[filters.direction]}
        </Link>
      }
      renderMobileRow={(item) => (
        <ApplicationCard item={item} context={context} />
      )}
      emptyMessage={
        // Past the last page there are matches, just not on this page.
        total > 0
          ? "No hay más postulaciones en esta página."
          : mentorshipApplicationsEmptyMessage(filters)
      }
    />
  );
}
