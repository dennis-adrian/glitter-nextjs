import Link from "next/link";
import { X } from "lucide-react";

export type FilterChip = { key: string; label: string; href: string };

/** The filters that are on, each one removable, and a way out of all. */
export default function ActiveFilterChips({
  chips,
  clearHref,
}: {
  chips: FilterChip[];
  clearHref: string;
}) {
  if (chips.length === 0) return null;

  return (
    <ul
      aria-label="Filtros activos"
      className="flex flex-wrap items-center gap-2 text-sm"
    >
      {chips.map((chip) => (
        <li key={chip.key} className="min-w-0">
          <Link
            href={chip.href}
            scroll={false}
            aria-label={`Quitar filtro: ${chip.label}`}
            className="inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-full bg-muted px-3 py-1 hover:bg-muted/70"
          >
            <span className="min-w-0 break-words">{chip.label}</span>
            <X className="size-3 shrink-0" aria-hidden="true" />
          </Link>
        </li>
      ))}
      <li>
        <Link
          href={clearHref}
          scroll={false}
          className="inline-flex min-h-9 items-center px-2 font-medium text-primary underline-offset-4 hover:underline"
        >
          Quitar filtros
        </Link>
      </li>
    </ul>
  );
}
