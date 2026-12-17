import {
  FootprintsIcon,
  GuitarIcon,
  type LucideProps,
  PaletteIcon,
  PresentationIcon,
  SparklesIcon,
} from "lucide-react";

import type { ScheduleCategory } from "@/app/lib/festival_schedule/definitions";

const ICONS: Record<ScheduleCategory, React.ComponentType<LucideProps>> = {
  music: GuitarIcon,
  dance: FootprintsIcon,
  talk: PresentationIcon,
  workshop: PaletteIcon,
  other: SparklesIcon,
};

/** Decorative: the entry's label is always beside it. */
export default function ScheduleCategoryIcon({
  category,
  ...props
}: { category: ScheduleCategory } & LucideProps) {
  const Icon = ICONS[category];
  return <Icon aria-hidden {...props} />;
}
