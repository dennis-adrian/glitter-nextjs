"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type RefObject, useCallback, useEffect, useRef } from "react";

import InfiniteList from "@/app/components/volunteers/admin/tasks/infinite-list";
import VolunteerListControls, {
  NoMatches,
} from "@/app/components/volunteers/admin/tasks/list-controls";
import { cn } from "@/app/lib/utils";
import { loadVolunteerReviewPage } from "@/app/lib/volunteers/admin-actions";
import { ageOn } from "@/app/lib/volunteers/admin-definitions";
import {
  DEFAULT_VOLUNTEER_REVIEW_SORT,
  hasVolunteerListFilters,
  NO_VOLUNTEER_LIST_FILTERS,
  VOLUNTEER_REVIEW_SORTS,
  type VolunteerFilterOptions,
  type VolunteerListFilters,
  volunteerListQuery,
  type VolunteerReviewSort,
} from "@/app/lib/volunteers/admin-list-filters";
import type { VolunteerReviewItem } from "@/app/lib/volunteers/admin-task-queries";
import {
  plural,
  volunteerReviewHref,
  VOLUNTEER_LIST_BATCH,
} from "@/app/lib/volunteers/admin-tasks";
import { formatYears } from "@/app/lib/volunteers/format";

/** Tailwind's lg: from here the list sits beside the open application. */
const BESIDE = "(min-width: 64rem)";
/** Left free under the list, and the least it is ever given. */
const LIST_GAP = 16;
const LIST_MIN_HEIGHT = 240;

/**
 * Beside the open application the list is as tall as what is left of the
 * window below its top, wherever the page is scrolled to: it ends at the
 * bottom of the screen and scrolls inside itself, so its last row is
 * reachable without scrolling the page.
 */
function useFitWindow(box: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const node = box.current;
    if (!node) return;
    const beside = window.matchMedia(BESIDE);
    let frame = 0;
    const fit = () => {
      frame = 0;
      if (!beside.matches) {
        node.style.removeProperty("max-height");
        return;
      }
      const room =
        window.innerHeight - node.getBoundingClientRect().top - LIST_GAP;
      node.style.setProperty(
        "max-height",
        `${Math.max(room, LIST_MIN_HEIGHT)}px`,
      );
    };
    const schedule = () => {
      if (frame === 0) frame = requestAnimationFrame(fit);
    };
    fit();
    // Capturing: whichever element scrolls the page.
    document.addEventListener("scroll", schedule, {
      capture: true,
      passive: true,
    });
    window.addEventListener("resize", schedule);
    beside.addEventListener("change", schedule);
    // The header above it wrapping onto more lines moves it too.
    const resized = new ResizeObserver(schedule);
    resized.observe(document.body);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("scroll", schedule, { capture: true });
      window.removeEventListener("resize", schedule);
      beside.removeEventListener("change", schedule);
      resized.disconnect();
      node.style.removeProperty("max-height");
    };
  }, [box]);
}

/** Keeps the open application's row on screen inside the list's own scroll. */
function useRevealSelected(
  scroller: RefObject<HTMLElement | null>,
  selectedId: number | undefined,
) {
  useEffect(() => {
    const node = scroller.current;
    if (!node || selectedId === undefined) return;
    if (node.scrollHeight <= node.clientHeight) return;
    const row = node.querySelector<HTMLElement>('[aria-current="true"]');
    if (!row) return;
    const box = node.getBoundingClientRect();
    const rect = row.getBoundingClientRect();
    if (rect.top < box.top) {
      node.scrollBy({ top: rect.top - box.top });
    } else if (rect.bottom > box.bottom) {
      node.scrollBy({ top: rect.bottom - box.bottom });
    }
  }, [scroller, selectedId]);
}

function ReviewCard({
  item,
  href,
  shiftTotal,
  selected,
  today,
}: {
  item: VolunteerReviewItem;
  href: string;
  shiftTotal: number;
  selected: boolean;
  today?: Date;
}) {
  const age = ageOn(item.birthdate, today);
  return (
    <Link
      href={href}
      aria-current={selected ? "true" : undefined}
      className={cn(
        "flex min-w-0 flex-col gap-1.5 rounded-lg border bg-card p-3 text-card-foreground shadow-xs transition-colors hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        "lg:gap-0.5 lg:rounded-none lg:border-0 lg:border-t lg:px-4 lg:py-3 lg:shadow-none lg:focus-visible:ring-inset",
        selected && "lg:bg-accent",
      )}
    >
      <span className="flex min-w-0 items-baseline justify-between gap-2 lg:justify-start">
        <strong className="min-w-0 font-semibold break-words wrap-anywhere">
          {item.fullName}
        </strong>
        {Number.isFinite(age) && age >= 0 && (
          <span className="shrink-0 text-muted-foreground">
            <span className="hidden lg:inline">· </span>
            {formatYears(age)}
          </span>
        )}
      </span>
      <span className="line-clamp-2 break-words lg:hidden">
        “{item.motivation}”
      </span>
      <span className="break-words text-muted-foreground">
        1ª {item.firstChoiceRoleName} · puede {item.availableCount} de{" "}
        {shiftTotal}
        <span className="lg:hidden"> turnos</span>
      </span>
    </Link>
  );
}

/**
 * Revisar's list: "N pendientes", the search, "Ordenar por", the filters and
 * the pending applications they leave, loading more as it scrolls. Cards on
 * phones; beside the open application on desktop, rows inside a card that
 * ends at the bottom of the window and scrolls on its own.
 */
export default function VolunteerReviewList({
  festivalId,
  sort,
  filters = NO_VOLUNTEER_LIST_FILTERS,
  options,
  items,
  refreshToken,
  total,
  matches,
  shiftTotal,
  selectedId,
  selectFirst = false,
  today,
  className,
}: {
  festivalId: number;
  sort: VolunteerReviewSort;
  filters?: VolunteerListFilters;
  /** The roles and shifts the filters offer. */
  options: VolunteerFilterOptions;
  /** The first batch; null when this order or these filters load their own. */
  items: VolunteerReviewItem[] | null;
  /** Changes when the pending applications may have. */
  refreshToken?: unknown;
  /** Every pending application. */
  total: number;
  /** Those the search and filters leave; null while it is being counted. */
  matches?: number | null;
  /** Active shifts, for "puede 3 de 6". */
  shiftTotal: number;
  /** The application open beside the list (desktop). */
  selectedId?: number;
  /** At the index the first row is the one open beside the list. */
  selectFirst?: boolean;
  today?: Date;
  className?: string;
}) {
  const router = useRouter();
  const box = useRef<HTMLElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  useFitWindow(box);
  useRevealSelected(scroller, selectedId);

  const view = volunteerListQuery(sort, DEFAULT_VOLUNTEER_REVIEW_SORT, filters);
  const loadMore = useCallback(
    (seenIds: number[]) =>
      loadVolunteerReviewPage({ festivalId, view, seenIds }),
    [festivalId, view],
  );
  const narrowed = hasVolunteerListFilters(filters);
  const show = (
    next: { sort: VolunteerReviewSort; filters: VolunteerListFilters },
    how: "typed" | "picked" = "picked",
  ) => {
    const href = volunteerReviewHref(
      festivalId,
      next.sort,
      undefined,
      next.filters,
    );
    // Typing rewrites the entry it started from; the page stays where it is.
    if (how === "typed") router.replace(href, { scroll: false });
    else router.push(href, { scroll: false });
  };

  return (
    <section
      ref={box}
      aria-labelledby="volunteer-review-list-title"
      className={cn(
        "flex min-w-0 flex-col gap-3.5 lg:sticky lg:top-[calc(var(--app-header-height)+var(--top-chrome-extra,0px)+1rem)] lg:gap-0 lg:overflow-hidden lg:rounded-lg lg:border lg:bg-card",
        className,
      )}
    >
      <div className="flex min-w-0 flex-col gap-3.5 lg:gap-2.5 lg:p-4 lg:pb-3">
        <h2
          id="volunteer-review-list-title"
          aria-live="polite"
          className="text-lg leading-7 font-semibold"
        >
          {narrowed && matches != null
            ? `${matches} de ${plural(total, "pendiente", "pendientes")}`
            : plural(total, "pendiente", "pendientes")}
        </h2>
        {total > 0 && (
          <VolunteerListControls
            sort={sort}
            sorts={VOLUNTEER_REVIEW_SORTS}
            filters={filters}
            options={options}
            onChange={show}
          />
        )}
      </div>
      {total === 0 ? (
        <p className="text-muted-foreground lg:border-t lg:px-4 lg:py-3">
          No hay postulaciones pendientes.
        </p>
      ) : (
        <div
          ref={scroller}
          className="flex min-w-0 flex-col lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain"
        >
          <InfiniteList
            // Another order or other filters are another list: a batch
            // still loading for the old one lands on an unmounted list and
            // is dropped.
            key={view}
            initialItems={items}
            refreshToken={refreshToken}
            scrollRoot={scroller}
            batchSize={VOLUNTEER_LIST_BATCH}
            loadMore={loadMore}
            loadingLabel="Cargando más postulaciones"
            className="gap-2 lg:gap-0"
            skeletonClassName="mt-2 lg:m-0 lg:rounded-none lg:border-0 lg:border-t"
            empty={
              <NoMatches
                filters={filters}
                noun="postulación pendiente"
                onClear={() =>
                  show({ sort, filters: NO_VOLUNTEER_LIST_FILTERS })
                }
                className="lg:border-t lg:px-4 lg:py-3"
              />
            }
            renderItem={(item, index) => (
              <ReviewCard
                item={item}
                href={volunteerReviewHref(festivalId, sort, item.id, filters)}
                shiftTotal={shiftTotal}
                selected={selectFirst ? index === 0 : item.id === selectedId}
                today={today}
              />
            )}
          />
        </div>
      )}
    </section>
  );
}
