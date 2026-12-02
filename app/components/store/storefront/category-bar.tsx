"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import {
  STORE_SECTION_PATHS,
  storeCategoryPath,
} from "@/app/lib/merch/category-catalog";
import type { StoreCategory } from "@/app/lib/store/category";
import { campaignPath } from "@/app/lib/store_campaigns/definitions";

type CategoryBarProps = {
  section: StoreCategory;
  categories: { slug: string; name: string }[];
  /** Campaigns running now. They lead the bar, right after "Todo". */
  campaigns?: { slug: string; name: string }[];
};

type Entry = { kind: "category" | "campaign"; slug: string };

/**
 * Which entry the path is on: `null` for the section's own page, an entry for
 * a category or campaign page, and `undefined` anywhere else in the section
 * (a collection, a combo), where the bar does not show.
 */
function currentEntry(
  section: StoreCategory,
  pathname: string,
): Entry | null | undefined {
  const base = STORE_SECTION_PATHS[section];
  if (pathname === base) return null;
  for (const kind of ["category", "campaign"] as const) {
    const prefix = `${base}/${kind}/`;
    if (!pathname.startsWith(prefix)) continue;
    const segment = pathname.slice(prefix.length).split("/")[0];
    try {
      return { kind, slug: decodeURIComponent(segment) };
    } catch {
      return { kind, slug: segment };
    }
  }
  return undefined;
}

const linkClass =
  "inline-flex min-h-11 items-center whitespace-nowrap border-b-2 border-transparent px-3 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary aria-[current=page]:border-primary aria-[current=page]:text-foreground";

/**
 * The store's categories as one row of links. It scrolls sideways when they
 * do not fit, and starts with the current one in view.
 *
 * It lives in the store's shared header and reads the current page from the path,
 * so moving between categories swaps the page under it without the bar
 * itself being replaced by a loading state.
 */
export default function CategoryBar({
  section,
  categories,
  campaigns = [],
}: CategoryBarProps) {
  const current = currentEntry(section, usePathname());
  const currentKey = current ? `${current.kind}:${current.slug}` : current;
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const row = list.current;
    const current = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!row || !current) return;
    // Set the row's own scroll: scrollIntoView would also move the page.
    row.scrollLeft =
      current.offsetLeft - (row.clientWidth - current.offsetWidth) / 2;
  }, [currentKey]);

  if (
    (categories.length === 0 && campaigns.length === 0) ||
    current === undefined
  )
    return null;

  return (
    <nav aria-label="Categorías de la tienda" className="border-b">
      <ul
        ref={list}
        className="relative mx-auto flex max-w-7xl overflow-x-auto px-1 [scrollbar-width:none] sm:px-3 lg:px-5 [&::-webkit-scrollbar]:hidden"
      >
        <li className="shrink-0">
          <Link
            href={STORE_SECTION_PATHS[section]}
            aria-current={current === null ? "page" : undefined}
            className={linkClass}
          >
            Todo
          </Link>
        </li>
        {campaigns.map((campaign) => (
          <li key={`campaign-${campaign.slug}`} className="shrink-0">
            <Link
              href={campaignPath(campaign.slug)}
              aria-current={
                currentKey === `campaign:${campaign.slug}` ? "page" : undefined
              }
              className={`${linkClass} font-semibold text-primary`}
            >
              {campaign.name}
            </Link>
          </li>
        ))}
        {categories.map((category) => (
          <li key={category.slug} className="shrink-0">
            <Link
              href={storeCategoryPath(section, category.slug)}
              aria-current={
                currentKey === `category:${category.slug}` ? "page" : undefined
              }
              className={linkClass}
            >
              {category.name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
