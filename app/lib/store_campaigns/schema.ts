import { z } from "zod";

import { isAllowedProgramArtworkUrl } from "@/app/lib/programs/artwork";
import { parseStoreDateTimeLocal } from "@/app/lib/schedule-time";
import { BANNER_COLOR_PATTERN } from "./colors";
import { MAX_CAMPAIGN_BANNERS } from "./definitions";

/** A `datetime-local` value on Bolivia's clock, as the form sends it. */
const wallTime = (message: string) =>
  z
    .string()
    .trim()
    .refine((value) => parseStoreDateTimeLocal(value) !== null, message);

const artworkUrl = z
  .string()
  .trim()
  .refine(
    (value) => !value || isAllowedProgramArtworkUrl(value),
    "Subí una imagen o usá una URL de imagen permitida.",
  )
  .default("");

/** "#rrggbb", or empty for none. */
const color = z
  .string()
  .trim()
  .refine(
    (value) => !value || BANNER_COLOR_PATTERN.test(value),
    "Elegí los colores del banner con el selector.",
  )
  .default("");

export const campaignBannerInputSchema = z.object({
  /** Null is the campaign's own banner. */
  productCategoryId: z.number().int().positive().nullable(),
  title: z.string().trim().min(1, "Escribí el título de cada banner.").max(120),
  subtitle: z.string().trim().max(300).default(""),
  imageUrl: artworkUrl,
  mobileImageUrl: artworkUrl,
  textTone: z.enum(["dark", "light"]).default("dark"),
  backgroundColor: color,
  textColor: color,
});

export const campaignInputSchema = z
  .object({
    id: z.number().int().positive().optional(),
    name: z.string().trim().min(1, "Escribí un nombre.").max(80),
    slug: z
      .string()
      .trim()
      .min(1, "Escribí la URL de la campaña.")
      .max(120)
      .regex(
        /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/,
        "Usá una URL con letras minúsculas, números y guiones; empezá con una letra.",
      ),
    startsAt: wallTime("Revisá la fecha y la hora de inicio."),
    endsAt: wallTime("Revisá la fecha y la hora de cierre."),
    isEnabled: z.boolean(),
    announcementText: z.string().trim().max(160).default(""),
    banners: z.array(campaignBannerInputSchema).max(MAX_CAMPAIGN_BANNERS),
  })
  .superRefine((value, context) => {
    const start = parseStoreDateTimeLocal(value.startsAt);
    const end = parseStoreDateTimeLocal(value.endsAt);
    if (start && end && end.getTime() <= start.getTime())
      context.addIssue({
        code: "custom",
        path: ["endsAt"],
        message: "La campaña tiene que terminar después de que empieza.",
      });
    if (
      value.banners.some(
        (banner) => !banner.backgroundColor !== !banner.textColor,
      )
    )
      context.addIssue({
        code: "custom",
        path: ["banners"],
        message:
          "Un banner con colores propios necesita los dos: el de fondo y el del texto.",
      });
    const targets = value.banners.map((banner) => banner.productCategoryId);
    if (new Set(targets).size !== targets.length)
      context.addIssue({
        code: "custom",
        path: ["banners"],
        message: "Hay dos banners para el mismo lugar. Dejá uno solo.",
      });
  });

export type CampaignInput = z.input<typeof campaignInputSchema>;
export type CampaignBannerInput = z.input<typeof campaignBannerInputSchema>;
