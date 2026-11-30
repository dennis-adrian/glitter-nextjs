"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

import {
  STORE_SECTION_PATHS,
  storeCategoryPath,
} from "@/app/lib/merch/category-catalog";
import type { StoreCategory } from "@/app/lib/store/category";

type CategoryBarProps = {
  section: StoreCategory;
  categories: { slug: string; name: string }[];
  /** The category whose page this is; `null` on the section's own page. */
  currentSlug: string | null;
};

const linkClass =
  "inline-flex min-h-11 items-center whitespace-nowrap border-b-2 border-transparent px-3 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary aria-[current=page]:border-primary aria-[current=page]:text-foreground";

/**
 * The store's categories as one row of links. It scrolls sideways when they
 * do not fit, and starts with the current one in view.
 */
export default function CategoryBar({
  section,
  categories,
  currentSlug,
}: CategoryBarProps) {
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const row = list.current;
    const current = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!row || !current) return;
    // Set the row's own scroll: scrollIntoView would also move the page.
    row.scrollLeft =
      current.offsetLeft - (row.clientWidth - current.offsetWidth) / 2;
  }, [currentSlug]);

  if (categories.length === 0) return null;

  return (
    <nav aria-label="Categorías de la tienda" className="border-b">
      <ul
        ref={list}
        className="relative mx-auto flex max-w-7xl overflow-x-auto px-1 [scrollbar-width:none] sm:px-3 lg:px-5 [&::-webkit-scrollbar]:hidden"
      >
        <li className="shrink-0">
          <Link
            href={STORE_SECTION_PATHS[section]}
            aria-current={currentSlug === null ? "page" : undefined}
            className={linkClass}
          >
            Todo
          </Link>
        </li>
        {categories.map((category) => (
          <li key={category.slug} className="shrink-0">
            <Link
              href={storeCategoryPath(section, category.slug)}
              aria-current={currentSlug === category.slug ? "page" : undefined}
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
