"use client";

import { PlusIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/app/components/ui/button";
import {
  DrawerDialog,
  DrawerDialogContent,
  DrawerDialogDescription,
  DrawerDialogHeader,
  DrawerDialogTitle,
  DrawerDialogTrigger,
} from "@/app/components/ui/drawer-dialog";
import { Input } from "@/app/components/ui/input";
import { Label } from "@/app/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/app/components/ui/select";
import { Textarea } from "@/app/components/ui/textarea";
import { useMediaQuery } from "@/app/hooks/use-media-query";
import { toastActionError } from "@/app/lib/errors/action-error";
import {
  createScheduleEntry,
  updateScheduleEntry,
} from "@/app/lib/festival_schedule/actions";
import {
  SCHEDULE_CATEGORIES,
  SCHEDULE_CATEGORY_LABEL_MAX,
  SCHEDULE_CATEGORY_LABELS,
  SCHEDULE_COPY,
  SCHEDULE_DESCRIPTION_MAX,
  SCHEDULE_LOCATION_MAX,
  SCHEDULE_TITLE_MAX,
  scheduleDayKey,
  scheduleDayLabel,
  scheduleTimeValue,
  type ScheduleCategory,
  type ScheduleEntry,
} from "@/app/lib/festival_schedule/definitions";
import { scheduleEntryFieldsSchema } from "@/app/lib/festival_schedule/schema";
import { cn } from "@/app/lib/utils";

function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function initial(entry: ScheduleEntry | undefined, defaultDay: string) {
  return {
    title: entry?.title ?? "",
    category: (entry?.category ?? "music") as ScheduleCategory,
    categoryLabel: entry?.categoryLabel ?? "",
    description: entry?.description ?? "",
    location: entry?.location ?? "",
    day: entry ? scheduleDayKey(entry.startsAt) : defaultDay,
    startTime: entry ? scheduleTimeValue(entry.startsAt) : "",
    endTime: entry?.endsAt ? scheduleTimeValue(entry.endsAt) : "",
  };
}

/**
 * "Agregar al cronograma" and "Editar". The day is one of the festival's
 * days and the times are La Paz's, whatever zone the browser is in.
 */
export default function ScheduleEntryDialog({
  festivalId,
  days,
  entry,
  defaultDay,
}: {
  festivalId: number;
  /** The festival's days, "yyyy-MM-dd". */
  days: string[];
  entry?: ScheduleEntry;
  /** The day a new entry starts on. */
  defaultDay?: string;
}) {
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const startDay = defaultDay ?? days[0] ?? "";
  const [fields, setFields] = useState(() => initial(entry, startDay));
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // An entry keeps the day it has even if the festival no longer has it.
  const dayOptions =
    fields.day && !days.includes(fields.day)
      ? [...days, fields.day].sort()
      : days;

  function set<K extends keyof typeof fields>(key: K, value: (typeof fields)[K]) {
    setFields((current) => ({ ...current, [key]: value }));
  }

  function save() {
    const parsed = scheduleEntryFieldsSchema.safeParse(fields);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? SCHEDULE_COPY.genericError);
      return;
    }
    setError(null);
    startTransition(async () => {
      try {
        const result = entry
          ? await updateScheduleEntry({ festivalId, entryId: entry.id, entry: fields })
          : await createScheduleEntry({ festivalId, entry: fields });
        if (!result.success) {
          setError(result.message);
          return;
        }
        toast.success(result.message);
        setOpen(false);
        router.refresh();
      } catch (caught) {
        toastActionError(caught, SCHEDULE_COPY.genericError);
      }
    });
  }

  const prefix = entry ? `schedule-${entry.id}` : `schedule-new-${startDay}`;

  return (
    <DrawerDialog
      isDesktop={isDesktop}
      open={open}
      dismissible={!isPending}
      onOpenChange={(next) => {
        // Held open while saving: the save closes the session that started it.
        if (!next && isPending) return;
        setOpen(next);
        if (next) {
          setFields(initial(entry, startDay));
          setError(null);
        }
      }}
    >
      <DrawerDialogTrigger isDesktop={isDesktop}>
        {entry ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={`Editar ${entry.title}`}
          >
            Editar
          </Button>
        ) : (
          <Button type="button" wrap>
            <PlusIcon className="mr-2 h-4 w-4 shrink-0" aria-hidden />
            {SCHEDULE_COPY.add}
          </Button>
        )}
      </DrawerDialogTrigger>
      <DrawerDialogContent isDesktop={isDesktop} className="sm:max-w-lg">
        <DrawerDialogHeader isDesktop={isDesktop}>
          <DrawerDialogTitle
            isDesktop={isDesktop}
            className="text-left break-words"
          >
            {entry ? `Editar ${entry.title}` : SCHEDULE_COPY.add}
          </DrawerDialogTitle>
          <DrawerDialogDescription isDesktop={isDesktop} className="text-left">
            Las horas son las de Bolivia.
          </DrawerDialogDescription>
        </DrawerDialogHeader>
        <form
          className={cn(
            "flex max-h-[70dvh] flex-col gap-4 overflow-y-auto",
            !isDesktop && "px-4 pb-4",
          )}
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
          noValidate
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${prefix}-category`}>Tipo</Label>
            <Select
              value={fields.category}
              onValueChange={(value) => set("category", value as ScheduleCategory)}
            >
              <SelectTrigger id={`${prefix}-category`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SCHEDULE_CATEGORIES.map((category) => (
                  <SelectItem key={category} value={category}>
                    {SCHEDULE_CATEGORY_LABELS[category]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${prefix}-label`}>Etiqueta (opcional)</Label>
            <Input
              id={`${prefix}-label`}
              value={fields.categoryLabel}
              maxLength={SCHEDULE_CATEGORY_LABEL_MAX}
              placeholder="Trivia, Premiación, Baile"
              autoComplete="off"
              aria-describedby={`${prefix}-label-hint`}
              onChange={(event) => set("categoryLabel", event.target.value)}
            />
            <p id={`${prefix}-label-hint`} className="text-xs text-muted-foreground">
              Se muestra en lugar de “{SCHEDULE_CATEGORY_LABELS[fields.category]}”.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${prefix}-title`}>Nombre</Label>
            <Input
              id={`${prefix}-title`}
              value={fields.title}
              maxLength={SCHEDULE_TITLE_MAX}
              placeholder="Quién se presenta o cómo se llama"
              autoComplete="off"
              onChange={(event) => set("title", event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${prefix}-day`}>Día</Label>
            <Select value={fields.day} onValueChange={(value) => set("day", value)}>
              <SelectTrigger id={`${prefix}-day`}>
                <SelectValue placeholder="Elegí el día" />
              </SelectTrigger>
              <SelectContent>
                {dayOptions.map((day) => (
                  <SelectItem key={day} value={day}>
                    {capitalize(scheduleDayLabel(day))}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex min-w-0 flex-col gap-2">
              <Label htmlFor={`${prefix}-start`}>Empieza</Label>
              <Input
                id={`${prefix}-start`}
                type="time"
                value={fields.startTime}
                onChange={(event) => set("startTime", event.target.value)}
              />
            </div>
            <div className="flex min-w-0 flex-col gap-2">
              <Label htmlFor={`${prefix}-end`}>Termina (opcional)</Label>
              <Input
                id={`${prefix}-end`}
                type="time"
                value={fields.endTime}
                onChange={(event) => set("endTime", event.target.value)}
              />
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${prefix}-location`}>Lugar (opcional)</Label>
            <Input
              id={`${prefix}-location`}
              value={fields.location}
              maxLength={SCHEDULE_LOCATION_MAX}
              placeholder="Escenario principal"
              autoComplete="off"
              onChange={(event) => set("location", event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${prefix}-description`}>Descripción (opcional)</Label>
            <Textarea
              id={`${prefix}-description`}
              value={fields.description}
              maxLength={SCHEDULE_DESCRIPTION_MAX}
              rows={3}
              onChange={(event) => set("description", event.target.value)}
            />
          </div>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => setOpen(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? "Guardando..." : "Guardar"}
            </Button>
          </div>
        </form>
      </DrawerDialogContent>
    </DrawerDialog>
  );
}
