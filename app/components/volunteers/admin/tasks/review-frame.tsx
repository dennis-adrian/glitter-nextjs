"use client";

import { useParams, useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useMemo, useState } from "react";

import VolunteerReviewList from "@/app/components/volunteers/admin/tasks/review-list";
import { VolunteerReviewDetailSkeleton } from "@/app/components/volunteers/admin/tasks/task-skeletons";
import {
  soloContents,
  soloHidden,
  VolunteerTaskLoading,
} from "@/app/components/volunteers/admin/tasks/volunteer-task-frame";
import { cn } from "@/app/lib/utils";
import { countVolunteerReviewMatches } from "@/app/lib/volunteers/admin-actions";
import {
  DEFAULT_VOLUNTEER_REVIEW_SORT,
  hasVolunteerListFilters,
  parseVolunteerListFilters,
  parseVolunteerReviewSort,
  VOLUNTEER_LIST_PARAMS,
  type VolunteerFilterOptions,
  type VolunteerListFilters,
  volunteerListQuery,
} from "@/app/lib/volunteers/admin-list-filters";
import type { VolunteerReviewItem } from "@/app/lib/volunteers/admin-task-queries";

/**
 * Loading of the application open in Revisar: only the detail, so the list
 * beside it stays; or a whole-page skeleton when a whole-page screen (an
 * accepted person) is on show or on its way.
 */
export function VolunteerReviewLoading() {
  return (
    <VolunteerTaskLoading>
      <VolunteerReviewDetailSkeleton />
    </VolunteerTaskLoading>
  );
}

/**
 * How many pending applications the search and filters leave, asked again
 * whenever they or the pending ones (`refreshToken`) change. Null while it
 * is not known; not asked for the whole list, whose count is the total.
 */
function useMatchCount(
  festivalId: number,
  filters: VolunteerListFilters,
  refreshToken: unknown,
) {
  const view = hasVolunteerListFilters(filters)
    ? volunteerListQuery("", "", filters)
    : null;
  const [counted, setCounted] = useState<{
    view: string;
    matches: number;
  } | null>(null);
  useEffect(() => {
    if (view === null) return;
    let dropped = false;
    countVolunteerReviewMatches({ festivalId, view })
      .then((matches) => {
        if (!dropped) setCounted({ view, matches });
      })
      // The heading falls back to the total.
      .catch(() => undefined);
    return () => {
      dropped = true;
    };
  }, [festivalId, view, refreshToken]);
  return view !== null && counted?.view === view ? counted.matches : null;
}

/**
 * Revisar's list and, beside it from lg, the open application (`children`),
 * kept by Revisar's layout across the applications opened from the list:
 * only `children` changes, so the list keeps what it loaded and where it was
 * scrolled. The order, the search, the filters and the open application
 * come from the URL. On phones the list is the index and an application has
 * the whole screen.
 */
export function ReviewPane({
  festivalId,
  noCall,
  firstBatch,
  total,
  shiftTotal,
  options,
  children,
}: {
  festivalId: number;
  /** In place of the list and the application, before the call exists. */
  noCall: ReactNode;
  /**
   * The first batch of the plain list (oldest first, nothing narrowed), new
   * whenever the server reads the pending applications again; any other
   * order or filter loads its own. Null before the call exists.
   */
  firstBatch: VolunteerReviewItem[] | null;
  total: number;
  shiftTotal: number;
  /** The roles and shifts the filters offer. */
  options: VolunteerFilterOptions;
  children: ReactNode;
}) {
  const applicationId = useParams<{ applicationId?: string }>()?.applicationId;
  const searchParams = useSearchParams();
  // An accepted person opened from "Por persona" carries that list's
  // filters, not this one's.
  const own = !searchParams.has("desde");
  const sort = parseVolunteerReviewSort(
    own
      ? (searchParams.get(VOLUNTEER_LIST_PARAMS.sort) ?? undefined)
      : undefined,
  );
  const query = own ? searchParams.toString() : "";
  const filters = useMemo(
    () => parseVolunteerListFilters(new URLSearchParams(query)),
    [query],
  );
  const matches = useMatchCount(festivalId, filters, firstBatch);
  const openId =
    applicationId === undefined ? undefined : Number(applicationId);
  const listOnPhone = openId === undefined;
  const plain =
    sort === DEFAULT_VOLUNTEER_REVIEW_SORT && !hasVolunteerListFilters(filters);

  if (!firstBatch) {
    return (
      <>
        <div className={soloHidden}>{noCall}</div>
        <div className="hidden group-has-[[data-volunteer-solo]]/volunteer-tasks:contents">
          {children}
        </div>
      </>
    );
  }

  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-4 lg:flex-row lg:items-start",
        soloContents,
      )}
    >
      <VolunteerReviewList
        festivalId={festivalId}
        sort={sort}
        filters={filters}
        options={options}
        items={plain ? firstBatch : null}
        refreshToken={firstBatch}
        total={total}
        matches={matches}
        shiftTotal={shiftTotal}
        selectedId={openId}
        // At the index, the first one is open beside the list.
        selectFirst={openId === undefined}
        className={cn(
          "lg:w-90 lg:shrink-0",
          !listOnPhone && "max-lg:hidden",
          soloHidden,
        )}
      />
      <div
        className={cn(
          "min-w-0 flex-1",
          listOnPhone && "max-lg:hidden",
          soloContents,
        )}
      >
        {children}
      </div>
    </div>
  );
}
