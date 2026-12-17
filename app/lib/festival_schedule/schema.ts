import { z } from "zod";

import {
  POSTGRES_INT_MAX,
  SCHEDULE_CATEGORIES,
  SCHEDULE_CATEGORY_LABEL_MAX,
  SCHEDULE_DESCRIPTION_MAX,
  SCHEDULE_LOCATION_MAX,
  SCHEDULE_TITLE_MAX,
  parseScheduleInstant,
} from "@/app/lib/festival_schedule/definitions";

/** Inputs of the schedule actions. The form checks with the same schemas. */

const id = z.coerce
  .number({ error: "Revisá los datos e intentá de nuevo." })
  .int()
  .positive()
  .max(POSTGRES_INT_MAX);

/** A blank optional field is "not given", not an empty string. */
const optionalText = (what: string, max: number) =>
  z
    .string()
    .trim()
    .max(max, `${what} puede tener hasta ${max} caracteres.`)
    .nullish()
    .transform((value) => value || null);

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export const scheduleEntryFieldsSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Escribí el nombre.")
      .max(
        SCHEDULE_TITLE_MAX,
        `El nombre puede tener hasta ${SCHEDULE_TITLE_MAX} caracteres.`,
      ),
    category: z.enum(SCHEDULE_CATEGORIES, { error: "Elegí el tipo." }),
    categoryLabel: optionalText("La etiqueta", SCHEDULE_CATEGORY_LABEL_MAX),
    description: optionalText("La descripción", SCHEDULE_DESCRIPTION_MAX),
    location: optionalText("El lugar", SCHEDULE_LOCATION_MAX),
    day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Elegí el día."),
    startTime: z.string().regex(TIME, "Escribí la hora de inicio."),
    endTime: z
      .string()
      .nullish()
      .transform((value) => value || null)
      .refine((value) => value === null || TIME.test(value), {
        message: "Revisá la hora de fin.",
      }),
  })
  .transform((fields, context) => {
    const { day, startTime, endTime, ...rest } = fields;
    const startsAt = parseScheduleInstant(day, startTime);
    if (!startsAt) {
      context.addIssue({ code: "custom", message: "Elegí el día.", path: ["day"] });
      return z.NEVER;
    }
    const endsAt = endTime ? parseScheduleInstant(day, endTime) : null;
    if (endsAt && endsAt <= startsAt) {
      context.addIssue({
        code: "custom",
        message: "La hora de fin tiene que ser posterior a la de inicio.",
        path: ["endTime"],
      });
      return z.NEVER;
    }
    return { ...rest, day, startsAt, endsAt };
  });
export type ScheduleEntryFieldsInput = z.input<typeof scheduleEntryFieldsSchema>;
export type ScheduleEntryFields = z.output<typeof scheduleEntryFieldsSchema>;

export const createScheduleEntrySchema = z.object({
  festivalId: id,
  entry: scheduleEntryFieldsSchema,
});
export type CreateScheduleEntryInput = z.input<typeof createScheduleEntrySchema>;

export const updateScheduleEntrySchema = z.object({
  festivalId: id,
  entryId: id,
  entry: scheduleEntryFieldsSchema,
});
export type UpdateScheduleEntryInput = z.input<typeof updateScheduleEntrySchema>;

export const scheduleEntryRefSchema = z.object({ festivalId: id, entryId: id });
export type ScheduleEntryRefInput = z.input<typeof scheduleEntryRefSchema>;
