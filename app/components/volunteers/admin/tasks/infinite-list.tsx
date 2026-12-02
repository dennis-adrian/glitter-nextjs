"use client";

import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";

import { Button } from "@/app/components/ui/button";
import { Skeleton } from "@/app/components/ui/skeleton";
import { cn } from "@/app/lib/utils";

/**
 * `node` when it scrolls its content itself; null (the page) when it only
 * does so at another width and lets the page scroll now.
 */
function scrollerOf(node: HTMLElement | null | undefined) {
  if (!node) return null;
  const overflow = getComputedStyle(node).overflowY;
  return overflow === "auto" || overflow === "scroll" ? node : null;
}

/**
 * A list that loads its next batch as the end scrolls into view, with a
 * skeleton card while it does. No "load more" button: the sentinel is the
 * only trigger. Each batch is asked for by the ids already shown, not an
 * offset, so rows leaving or joining the list meanwhile never make it skip
 * one. A batch shorter than `batchSize` is the end. Starts over when the
 * server sends a new first batch, ignoring batches asked for before that. A
 * batch that fails keeps what is shown and offers to try again.
 *
 * Without a first batch from the server (`initialItems` null) it asks for
 * one itself, and again whenever `refreshToken` changes, keeping what it
 * shows until the fresh rows arrive.
 */
export default function InfiniteList<T extends { id: number }>({
  initialItems,
  batchSize,
  loadMore,
  renderItem,
  className,
  itemClassName,
  loadingLabel,
  skeletonClassName,
  refreshToken,
  scrollRoot,
  empty,
}: {
  /** The first batch; null when the list loads it itself. */
  initialItems: T[] | null;
  /** Rows per batch; a shorter batch means there are no more. */
  batchSize: number;
  /** The next batch, leaving out `seenIds`. */
  loadMore: (seenIds: number[]) => Promise<T[]>;
  renderItem: (item: T, index: number) => ReactNode;
  className?: string;
  itemClassName?: string;
  loadingLabel: string;
  skeletonClassName?: string;
  /** Changes when the rows may have: a list without a server batch reloads. */
  refreshToken?: unknown;
  /** The element the list scrolls in, when that is not the page. */
  scrollRoot?: RefObject<HTMLElement | null>;
  /** Shown once the list is known to have no rows. */
  empty?: ReactNode;
}) {
  const [items, setItems] = useState(initialItems ?? []);
  const [exhausted, setExhausted] = useState(
    initialItems !== null && initialItems.length < batchSize,
  );
  const [failed, setFailed] = useState(false);
  const [isLoading, startLoading] = useTransition();
  const sentinel = useRef<HTMLDivElement>(null);
  /** Bumped on every reset; a batch from an older one is dropped. */
  const generation = useRef(0);

  // A refreshed first batch starts the list over.
  const [seenInitial, setSeenInitial] = useState(initialItems);
  if (seenInitial !== initialItems) {
    setSeenInitial(initialItems);
    setItems(initialItems ?? []);
    setExhausted(initialItems !== null && initialItems.length < batchSize);
    setFailed(false);
  }
  useEffect(() => {
    generation.current += 1;
  }, [initialItems]);

  // Not capped by the count at page load, so rows that arrive while
  // scrolling are still reached; a short batch is the end.
  const hasMore = !exhausted;

  const load = useCallback(() => {
    const asked = generation.current;
    const seenIds = items.map((item) => item.id);
    setFailed(false);
    startLoading(async () => {
      let next: T[];
      try {
        next = await loadMore(seenIds);
      } catch {
        if (asked === generation.current) setFailed(true);
        return;
      }
      if (asked !== generation.current) return;
      const seen = new Set(seenIds);
      const fresh = next.filter((item) => !seen.has(item.id));
      // A short batch, or nothing new, is the end: the sentinel cannot ask
      // again forever.
      if (next.length < batchSize || fresh.length === 0) setExhausted(true);
      if (fresh.length === 0) return;
      setItems((current) => {
        const shown = new Set(current.map((item) => item.id));
        return [...current, ...fresh.filter((item) => !shown.has(item.id))];
      });
    });
  }, [batchSize, items, loadMore]);

  // The rows changed under a list that loads its own first batch: ask for it
  // again and swap it in when it arrives.
  const [seenToken, setSeenToken] = useState(refreshToken);
  const [reloading, setReloading] = useState(false);
  // Counts the changes, so one that lands while a reload is still on its way
  // drops that request and asks again: its rows may be from before.
  const [reloads, setReloads] = useState(0);
  if (seenToken !== refreshToken) {
    setSeenToken(refreshToken);
    if (initialItems === null) {
      setReloading(true);
      setReloads(reloads + 1);
    }
  }
  useEffect(() => {
    if (!reloading) return;
    const asked = ++generation.current;
    let dropped = false;
    loadMore([])
      .then((next) => {
        if (dropped || asked !== generation.current) return;
        setItems(next);
        setExhausted(next.length < batchSize);
        setFailed(false);
      })
      // What is shown stays; the next scroll or refresh asks again.
      .catch(() => undefined)
      .finally(() => {
        if (!dropped) setReloading(false);
      });
    return () => {
      dropped = true;
    };
  }, [reloading, reloads, loadMore, batchSize]);

  useEffect(() => {
    const node = sentinel.current;
    if (!node || !hasMore || failed || reloading) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting) || isLoading) {
          return;
        }
        load();
      },
      { root: scrollerOf(scrollRoot?.current), rootMargin: "320px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, failed, reloading, isLoading, load, scrollRoot]);

  return (
    <>
      {items.length === 0 && exhausted && empty}
      <ul className={cn("flex flex-col", className)}>
        {items.map((item, index) => (
          <li key={item.id} className={itemClassName}>
            {renderItem(item, index)}
          </li>
        ))}
      </ul>
      {hasMore && failed && (
        <div
          role="alert"
          className={cn(
            "flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-3",
            skeletonClassName,
          )}
        >
          <span className="min-w-0 text-muted-foreground">
            No pudimos cargar más.
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isLoading}
            onClick={load}
          >
            Reintentar
          </Button>
        </div>
      )}
      {hasMore && !failed && (
        <div
          ref={sentinel}
          role="status"
          aria-label={loadingLabel}
          className={cn(
            "flex flex-col gap-2 rounded-lg border bg-card p-3",
            skeletonClassName,
          )}
        >
          <Skeleton className="h-4 w-2/5" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-3/5" />
        </div>
      )}
    </>
  );
}
