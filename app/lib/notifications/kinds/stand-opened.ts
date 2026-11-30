import { z } from "zod";

import {
  STANDS_AVAILABLE_CATEGORIES,
  STANDS_AVAILABLE_CATEGORY_LABELS,
} from "@/app/lib/notifications/kinds/stands-available";
import type { KindDefinition } from "@/app/lib/notifications/kinds/types";

/**
 * "A stand of your category was just enabled": the stands-available
 * reminder narrowed to what one admin save opened (enabled, recategorised,
 * created, or opened to more subcategories), sent only when that admin ticks
 * it in the save dialog (`app/lib/festivals/stand-opened-notices.ts`). Many
 * people may be told about a single stand, so the copy never promises it is
 * still free. Its email is the bulk lane's; pushing is the sender's choice.
 */

const standOpenedSchema = z.object({
  festivalId: z.number().int().positive(),
  festivalName: z.string(),
  /** The category of the opened stand(s) this person can reserve. */
  category: z.enum(STANDS_AVAILABLE_CATEGORIES),
  /** How many of the save's opened stands were of that category. */
  stands: z.number().int().positive(),
});

export type FestivalStandOpenedData = z.infer<typeof standOpenedSchema>;

export function standOpenedSubject(data: {
  festivalName: string;
  categoryLabel: string;
  stands?: number;
}) {
  return (data.stands ?? 1) > 1
    ? `Se habilitaron espacios de ${data.categoryLabel} en ${data.festivalName}`
    : `Se habilitó un espacio de ${data.categoryLabel} en ${data.festivalName}`;
}

export function standOpenedCopy(data: FestivalStandOpenedData) {
  const categoryLabel = STANDS_AVAILABLE_CATEGORY_LABELS[data.category];
  const several = data.stands > 1;
  return {
    title: standOpenedSubject({ ...data, categoryLabel }),
    body: `${several ? "Se acaban de habilitar nuevos espacios" : "Se acaba de habilitar un nuevo espacio"} de ${categoryLabel}. Si todavía no reservaste, entrá a ver si sigue libre: se asigna a quien reserve primero.`,
  };
}

export const standOpenedKinds = {
  festival_stand_opened: {
    category: "reservations",
    push: "per_send",
    schema: standOpenedSchema,
    inApp: (data) => ({
      ...standOpenedCopy(data),
      actionPath: `/festivals/${data.festivalId}/terms`,
      actionLabel: "Ver espacios",
    }),
  } satisfies KindDefinition<FestivalStandOpenedData>,
};
