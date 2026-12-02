import { CULTURAL_ACTIVITY_COPY } from "@/app/lib/live_acts/definitions";
import { OG_SHARE_IMAGE_SIZE, brandShareImage } from "@/app/lib/og-share-image";

/**
 * The link preview for /actividades-culturales (Instagram, WhatsApp). Static
 * copy only, so it renders without the database.
 */
export const alt = CULTURAL_ACTIVITY_COPY.title;
export const size = OG_SHARE_IMAGE_SIZE;
export const contentType = "image/png";

export default function CulturalActivitiesOpenGraphImage() {
  return brandShareImage({
    title: CULTURAL_ACTIVITY_COPY.title,
    subtitle: CULTURAL_ACTIVITY_COPY.ogSubtitle,
  });
}
