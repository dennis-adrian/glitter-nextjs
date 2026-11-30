import {
  STANDS_AVAILABLE_CATEGORIES,
  type StandsAvailableCategory,
} from "@/app/lib/notifications/kinds/stands-available";

/**
 * Which admin stand saves "open" a reservable stand, the moment the save
 * dialog may offer the opt-in notice (`stand-opened-notices.ts`). Pure, so
 * the stand actions and the tests share one rule.
 *
 * A stand is opened by a save when it ends the save `available`, in a
 * category participants have, and the save
 * - enabled it (it was `disabled`),
 * - changed its category (only the new one counts),
 * - created it, or
 * - loosened its subcategory limits (dropped them all, or added one).
 *
 * A stand freed by a cancelled, expired or rejected reservation or hold is
 * not an opening: those paths never call this.
 */

export const STAND_OPENING_TRIGGERS = [
  "enabled",
  "category_changed",
  "created",
  "subcategories_loosened",
] as const;

export type StandOpeningTrigger = (typeof STAND_OPENING_TRIGGERS)[number];

/** How the history reads each trigger: "Habilitó A12". */
export const STAND_OPENING_TRIGGER_LABELS: Record<StandOpeningTrigger, string> =
  {
    enabled: "Habilitó",
    category_changed: "Cambió de categoría",
    created: "Creó",
    subcategories_loosened: "Abrió a más subcategorías",
  };

export type StandSnapshot = {
  id: number;
  status: string;
  standCategory: string;
  /** The subcategories the stand is limited to; empty is open to all. */
  subcategoryIds: readonly number[];
};

export function isNotifiableCategory(
  category: string,
): category is StandsAvailableCategory {
  return (STANDS_AVAILABLE_CATEGORIES as readonly string[]).includes(category);
}

/** Whether the new limits let in someone the old ones kept out. */
export function subcategoriesLoosened(
  before: readonly number[],
  after: readonly number[],
): boolean {
  if (before.length === 0) return false;
  if (after.length === 0) return true;
  return after.some((id) => !before.includes(id));
}

/** Why the save opened the stand; empty when it did not. */
export function standOpeningTriggers(
  before: StandSnapshot | null,
  after: StandSnapshot,
): StandOpeningTrigger[] {
  if (after.status !== "available") return [];
  if (!isNotifiableCategory(after.standCategory)) return [];
  if (!before) return ["created"];
  const triggers: StandOpeningTrigger[] = [];
  if (before.status === "disabled") triggers.push("enabled");
  if (before.standCategory !== after.standCategory) {
    triggers.push("category_changed");
  }
  if (subcategoriesLoosened(before.subcategoryIds, after.subcategoryIds)) {
    triggers.push("subcategories_loosened");
  }
  return triggers;
}

export type OpenedStand = {
  id: number;
  /** "A12": as the admin sees it. */
  label: string;
  category: StandsAvailableCategory;
  triggers: StandOpeningTrigger[];
};

/**
 * What a save returns when it opened stands in a festival whose
 * reservations are open: enough for the dialog to offer the notice. The
 * notice's actions re-check all of it before counting or sending.
 */
export type StandOpening = {
  festivalId: number;
  stands: OpenedStand[];
  /**
   * The server's signed record of this opening
   * (`stand-opening-receipts.ts`): the notice's actions take only this, so
   * the browser cannot name stands or reasons of its own.
   */
  receipt: string;
};

export function standDisplayLabel(stand: {
  label: string | null;
  standNumber: number;
}) {
  return `${stand.label?.trim() ?? ""}${stand.standNumber}`;
}

/**
 * The stands a save opened, from their state before and after it. `before`
 * is keyed by stand id; a stand missing from it was created by the save.
 */
export function openedStands(
  before: ReadonlyMap<number, StandSnapshot>,
  after: readonly (StandSnapshot & {
    label: string | null;
    standNumber: number;
  })[],
): OpenedStand[] {
  const opened: OpenedStand[] = [];
  for (const stand of after) {
    const triggers = standOpeningTriggers(before.get(stand.id) ?? null, stand);
    if (triggers.length === 0) continue;
    opened.push({
      id: stand.id,
      label: standDisplayLabel(stand),
      category: stand.standCategory as StandsAvailableCategory,
      triggers,
    });
  }
  return opened.sort((a, b) => a.id - b.id);
}

/**
 * "Habilitó A12 y A13 · Cambió de categoría B3": what the save did, for the
 * reminder history. Stand labels are capped so one bulk save stays short.
 */
export function describeStandOpening(
  stands: readonly Pick<OpenedStand, "label" | "triggers">[],
  maxLabels = 6,
): string {
  const parts: string[] = [];
  for (const trigger of STAND_OPENING_TRIGGERS) {
    const labels = stands
      .filter((stand) => stand.triggers.includes(trigger))
      .map((stand) => stand.label);
    if (labels.length === 0) continue;
    const shown = labels.slice(0, maxLabels);
    const rest = labels.length - shown.length;
    const list =
      rest > 0
        ? `${shown.join(", ")} y ${rest} más`
        : shown.length > 1
          ? `${shown.slice(0, -1).join(", ")} y ${shown[shown.length - 1]}`
          : shown[0]!;
    parts.push(`${STAND_OPENING_TRIGGER_LABELS[trigger]} ${list}`);
  }
  return parts.join(" · ");
}
