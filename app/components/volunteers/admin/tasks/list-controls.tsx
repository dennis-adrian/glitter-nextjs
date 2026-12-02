"use client";

import { SearchIcon, SlidersHorizontalIcon, XIcon } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { useDebouncedCallback } from "use-debounce";

import { Button } from "@/app/components/ui/button";
import { Checkbox } from "@/app/components/ui/checkbox";
import { Input } from "@/app/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/app/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/app/components/ui/select";
import { cn } from "@/app/lib/utils";
import {
  countVolunteerListFilters,
  hasVolunteerListFilters,
  NO_VOLUNTEER_LIST_FILTERS,
  VOLUNTEER_LIST_QUERY_MAX_LENGTH,
  VOLUNTEER_LIST_SORT_LABELS,
  volunteerListQuery,
  volunteerFilterChips,
  type VolunteerFilterOption,
  type VolunteerFilterOptions,
  type VolunteerListFilters,
  type VolunteerPeopleSort,
  type VolunteerReviewSort,
  volunteerSkillLabel,
} from "@/app/lib/volunteers/admin-list-filters";
import { VOLUNTEER_EXPERIENCE_VALUES } from "@/app/lib/volunteers/definitions";

type Sort = VolunteerReviewSort | VolunteerPeopleSort;

/** How long typing rests before the list follows it. */
const TYPING_DELAY = 300;

function toggled<T>(list: readonly T[], value: T, on: boolean): T[] {
  const rest = list.filter((other) => other !== value);
  return on ? [...rest, value] : rest;
}

function Group({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-1.5">
      <legend className="mb-1.5 font-semibold">
        {title}
        {hint && (
          <span className="block font-normal text-muted-foreground">
            {hint}
          </span>
        )}
      </legend>
      {children}
    </fieldset>
  );
}

/** One of a few answers, or none ("Todas"). */
function Choice<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T | null;
  options: ReadonlyArray<{ value: T | null; label: string }>;
  onChange: (value: T | null) => void;
}) {
  return (
    <div className="flex min-w-0 flex-wrap gap-1.5">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value ?? "todas"}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cn(
              "inline-flex min-h-11 items-center rounded-full border px-3 py-1 text-left break-words transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none md:min-h-8",
              active
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border hover:bg-muted",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

function CheckRow({
  id,
  checked,
  onCheckedChange,
  label,
  detail,
}: {
  id: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: string;
  detail?: string;
}) {
  return (
    <div className="flex min-h-11 min-w-0 items-center gap-2.5 md:min-h-8">
      <Checkbox
        id={id}
        checked={checked}
        onCheckedChange={(value) => onCheckedChange(value === true)}
      />
      <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer break-words">
        {label}
        {detail && <span className="text-muted-foreground"> · {detail}</span>}
      </label>
    </div>
  );
}

function CheckList({
  idPrefix,
  options,
  selected,
  onChange,
}: {
  idPrefix: string;
  options: readonly VolunteerFilterOption[];
  selected: readonly number[];
  onChange: (ids: number[]) => void;
}) {
  return options.map((option) => (
    <CheckRow
      key={option.id}
      id={`${idPrefix}-${option.id}`}
      checked={selected.includes(option.id)}
      onCheckedChange={(on) =>
        onChange(toggled(selected, option.id, on).sort((a, b) => a - b))
      }
      label={option.label}
      detail={option.detail}
    />
  ));
}

/** "De 18 a 25 años": typed, and applied once typing rests. */
function AgeRange({
  idPrefix,
  min,
  max,
  onChange,
}: {
  idPrefix: string;
  min: number | null;
  max: number | null;
  onChange: (min: number | null, max: number | null) => void;
}) {
  const applied = `${min ?? ""}-${max ?? ""}`;
  const [text, setText] = useState({
    min: String(min ?? ""),
    max: String(max ?? ""),
  });
  const [focused, setFocused] = useState(false);
  // Taken off from a chip or "Limpiar": the boxes follow. Not while they
  // are being typed in, when the URL is only catching up with them.
  const [seen, setSeen] = useState(applied);
  if (seen !== applied) {
    setSeen(applied);
    if (!focused) setText({ min: String(min ?? ""), max: String(max ?? "") });
  }
  const parse = (raw: string) =>
    raw === "" ? null : Math.min(Number(raw), 120);
  const commit = useDebouncedCallback(
    (nextMin: number | null, nextMax: number | null) =>
      onChange(nextMin, nextMax),
    TYPING_DELAY,
  );
  const edit = (key: "min" | "max", raw: string) => {
    const next = { ...text, [key]: raw.replace(/\D/g, "").slice(0, 3) };
    setText(next);
    commit(parse(next.min), parse(next.max));
  };
  const box = "h-11 w-20 md:h-9";
  return (
    <div
      className="flex min-w-0 flex-wrap items-center gap-2"
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    >
      <label htmlFor={`${idPrefix}-edad-min`}>De</label>
      <Input
        id={`${idPrefix}-edad-min`}
        inputMode="numeric"
        autoComplete="off"
        value={text.min}
        onChange={(event) => edit("min", event.target.value)}
        className={box}
      />
      <label htmlFor={`${idPrefix}-edad-max`}>a</label>
      <Input
        id={`${idPrefix}-edad-max`}
        inputMode="numeric"
        autoComplete="off"
        value={text.max}
        onChange={(event) => edit("max", event.target.value)}
        className={box}
      />
      <span>años</span>
    </div>
  );
}

function SearchBox({
  id,
  query,
  onChange,
}: {
  id: string;
  query: string;
  onChange: (query: string) => void;
}) {
  const [text, setText] = useState(query);
  const [focused, setFocused] = useState(false);
  // Cleared from "Ver todas", or another list's URL: the box follows. Not
  // while it is being typed in, when the URL is only catching up with it.
  const [seen, setSeen] = useState(query);
  if (seen !== query) {
    setSeen(query);
    if (!focused) setText(query);
  }
  const commit = useDebouncedCallback(
    (value: string) => onChange(value),
    TYPING_DELAY,
  );
  const edit = (value: string) => {
    setText(value);
    commit(value.trim().replace(/\s+/g, " "));
  };
  return (
    <div className="relative min-w-0">
      <label htmlFor={id} className="sr-only">
        Buscar por nombre o correo
      </label>
      <SearchIcon
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        id={id}
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        maxLength={VOLUNTEER_LIST_QUERY_MAX_LENGTH}
        placeholder="Buscar por nombre o correo"
        value={text}
        onChange={(event) => edit(event.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        className="h-11 pr-10 pl-9 md:h-10 [&::-webkit-search-cancel-button]:hidden"
      />
      {text !== "" && (
        <button
          type="button"
          aria-label="Borrar la búsqueda"
          onClick={() => {
            commit.cancel();
            setText("");
            onChange("");
          }}
          className="absolute top-1/2 right-1 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <XIcon aria-hidden="true" className="size-4" />
        </button>
      )}
    </div>
  );
}

/**
 * What narrows and orders Revisar's list and "Por persona": the search by
 * name or email, "Ordenar por", the filters (age, link, image, roles, shifts,
 * skills; for accepted people, whether they hold shifts) and a chip per
 * filter that is on. Every change is reported at once (typing, once it
 * rests); the lists keep it in the URL.
 */
export default function VolunteerListControls<S extends Sort>({
  sort,
  sorts,
  filters: given,
  options,
  people = false,
  onChange,
  className,
}: {
  sort: S;
  sorts: readonly S[];
  filters: VolunteerListFilters;
  options: VolunteerFilterOptions;
  /** "Por persona": accepted people, who can also be told by their shifts. */
  people?: boolean;
  /** `typed` while it follows the keyboard, so history keeps one entry. */
  onChange: (
    view: { sort: S; filters: VolunteerListFilters },
    how: "typed" | "picked",
  ) => void;
  className?: string;
}) {
  const id = useId();
  // What was last asked for, shown at once: the URL takes a moment to
  // follow, and a second change made meanwhile builds on the first instead
  // of on the list still on screen. While a request is on its way, the URLs
  // before it are stops along the way, not changes from outside.
  const key = (view: { sort: S; filters: VolunteerListFilters }) =>
    volunteerListQuery(view.sort, "", view.filters);
  const applied = key({ sort, filters: given });
  const [draft, setDraft] = useState({ sort, filters: given });
  const [asked, setAsked] = useState<string | null>(null);
  const [seen, setSeen] = useState(applied);
  if (seen !== applied) {
    setSeen(applied);
    if (asked === null || asked === applied) {
      setAsked(null);
      setDraft({ sort, filters: given });
    }
  }
  const { filters } = draft;
  const count = countVolunteerListFilters(filters);
  const chips = volunteerFilterChips(filters, options);
  const show = (
    view: { sort: S; filters: VolunteerListFilters },
    how: "typed" | "picked",
  ) => {
    setDraft(view);
    setAsked(key(view) === applied ? null : key(view));
    onChange(view, how);
  };
  const set = (
    patch: Partial<VolunteerListFilters>,
    how: "typed" | "picked" = "picked",
  ) => show({ sort: draft.sort, filters: { ...filters, ...patch } }, how);

  return (
    <div className={cn("flex min-w-0 flex-col gap-2.5", className)}>
      <SearchBox
        id={`${id}-buscar`}
        query={filters.query}
        onChange={(query) => set({ query }, "typed")}
      />
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {/* Wide enough for its longest order, so the label never cuts off:
            in a narrow column "Filtros" and the chips take the next line. */}
        <div className="min-w-0 flex-[1_1_16rem]">
          <Select
            value={draft.sort}
            onValueChange={(value) =>
              show({ sort: value as S, filters }, "picked")
            }
          >
            <SelectTrigger
              aria-label="Ordenar por"
              className="h-11 w-full md:h-10"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {sorts.map((option) => (
                <SelectItem key={option} value={option}>
                  {VOLUNTEER_LIST_SORT_LABELS[option]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Popover>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="outline"
              aria-label={
                count > 0
                  ? `Filtros, ${count} ${count === 1 ? "activo" : "activos"}`
                  : undefined
              }
              className="h-11 shrink-0 gap-1.5 md:h-10"
            >
              <SlidersHorizontalIcon aria-hidden="true" className="size-4" />
              Filtros
              {count > 0 && (
                <span
                  aria-hidden="true"
                  className="inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs text-primary-foreground tabular-nums"
                >
                  {count}
                </span>
              )}
            </Button>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            collisionPadding={12}
            // Focus goes to the panel, not its first box: on a phone that
            // would bring the keyboard up over the filters.
            tabIndex={-1}
            onOpenAutoFocus={(event) => {
              event.preventDefault();
              (event.currentTarget as HTMLElement).focus();
            }}
            className="flex max-h-(--radix-popover-content-available-height) w-[min(24rem,calc(100vw-1.5rem))] flex-col gap-5 overflow-y-auto"
          >
            <Group title="Edad">
              <AgeRange
                idPrefix={id}
                min={filters.ageMin}
                max={filters.ageMax}
                onChange={(ageMin, ageMax) => set({ ageMin, ageMax }, "typed")}
              />
            </Group>
            {people && (
              <Group title="Turnos asignados">
                <Choice
                  value={filters.assigned}
                  onChange={(assigned) => set({ assigned })}
                  options={[
                    { value: null, label: "Todas" },
                    { value: "sin", label: "Sin turnos" },
                    { value: "con", label: "Con turnos" },
                  ]}
                />
              </Group>
            )}
            <Group title="Portafolio, CV o redes">
              <Choice
                value={filters.link}
                onChange={(link) => set({ link })}
                options={[
                  { value: null, label: "Todas" },
                  { value: "si", label: "Dejó un enlace" },
                  { value: "no", label: "Sin enlace" },
                ]}
              />
            </Group>
            <Group title="Fotos y videos">
              <Choice
                value={filters.image}
                onChange={(image) => set({ image })}
                options={[
                  { value: null, label: "Todas" },
                  { value: "si", label: "Autorizó su imagen" },
                  { value: "no", label: "No autorizó" },
                ]}
              />
            </Group>
            {options.roles.length > 0 && (
              <Group
                title="Roles que prefiere"
                hint="Como 1ª o 2ª opción; cualquiera de los que marques."
              >
                <CheckList
                  idPrefix={`${id}-rol`}
                  options={options.roles}
                  selected={filters.roleIds}
                  onChange={(roleIds) => set({ roleIds })}
                />
              </Group>
            )}
            {options.shifts.length > 0 && (
              <Group
                title="Turnos que puede"
                hint="Quienes pueden en al menos uno de los que marques."
              >
                <CheckList
                  idPrefix={`${id}-turno`}
                  options={options.shifts}
                  selected={filters.shiftIds}
                  onChange={(shiftIds) => set({ shiftIds })}
                />
              </Group>
            )}
            <Group
              title="Experiencia y habilidades"
              hint="Quienes tienen todas las que marques."
            >
              {VOLUNTEER_EXPERIENCE_VALUES.map((skill) => (
                <CheckRow
                  key={skill}
                  id={`${id}-habilidad-${skill}`}
                  checked={filters.skills.includes(skill)}
                  onCheckedChange={(on) =>
                    set({
                      // In the form's order, as the URL writes them.
                      skills: VOLUNTEER_EXPERIENCE_VALUES.filter((value) =>
                        toggled(filters.skills, skill, on).includes(value),
                      ),
                    })
                  }
                  label={volunteerSkillLabel(skill)}
                />
              ))}
            </Group>
            {count > 0 && (
              <Button
                type="button"
                variant="outline"
                className="min-h-11 md:min-h-10"
                onClick={() =>
                  set({ ...NO_VOLUNTEER_LIST_FILTERS, query: filters.query })
                }
              >
                Quitar los filtros
              </Button>
            )}
          </PopoverContent>
        </Popover>
        {chips.length > 0 && (
          <ul aria-label="Filtros activos" className="contents">
            {chips.map((chip) => (
              <li key={chip.key} className="min-w-0">
                <button
                  type="button"
                  aria-label={`Quitar el filtro ${chip.label}`}
                  onClick={() => set(chip.without)}
                  className="inline-flex min-h-11 max-w-full items-center gap-1 rounded-full border bg-muted/60 py-1 pr-2 pl-3 text-left text-sm break-words hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none md:min-h-8"
                >
                  <span className="min-w-0">{chip.label}</span>
                  <XIcon aria-hidden="true" className="size-3.5 shrink-0" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/** "Ninguna coincide", with the way back to the whole list. */
export function NoMatches({
  filters,
  noun,
  onClear,
  className,
}: {
  filters: VolunteerListFilters;
  /** "postulación pendiente", "persona aceptada" */
  noun: string;
  onClear: () => void;
  className?: string;
}) {
  if (!hasVolunteerListFilters(filters)) return null;
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col items-start gap-2 text-muted-foreground",
        className,
      )}
    >
      <p className="break-words">
        Ninguna {noun} coincide con la búsqueda y los filtros.
      </p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="min-h-11 md:min-h-8"
        onClick={onClear}
      >
        Ver todas
      </Button>
    </div>
  );
}
