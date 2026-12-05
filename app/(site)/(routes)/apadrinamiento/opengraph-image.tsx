import { OG_SHARE_IMAGE_SIZE, brandShareImage } from "@/app/lib/og-share-image";

/**
 * The link preview for /apadrinamiento (Instagram, WhatsApp). Static copy
 * only, so it renders without the database.
 */
export const alt = "Programa de Apadrinamiento Glitter";
export const size = OG_SHARE_IMAGE_SIZE;
export const contentType = "image/png";

export default function MentorshipOpenGraphImage() {
  return brandShareImage({
    title: alt,
    subtitle: "De cero a tu primera feria",
  });
}
