import { OG_SHARE_IMAGE_SIZE, brandShareImage } from "@/app/lib/og-share-image";

/**
 * The link preview for /voluntarios (Instagram, WhatsApp). Static copy only,
 * so it renders without the database.
 */
export const alt = "Sé voluntario/a en Glitter";
export const size = OG_SHARE_IMAGE_SIZE;
export const contentType = "image/png";

export default function VolunteersOpenGraphImage() {
  return brandShareImage({
    title: alt,
    subtitle: "Elegí tus turnos y tu rol · Postulá",
  });
}
