import Image from "next/image";
import Link from "next/link";

import { Button } from "@/app/components/ui/button";
import type { CampaignTextTone } from "@/app/lib/store_campaigns/definitions";

/**
 * How the banner lays itself out. On the storefront it follows the screen.
 * The admin preview has no screen of its own to follow: it sits in a narrow
 * column on a wide monitor, so it asks for one layout or the other outright.
 */
export type CampaignBannerLayout = "responsive" | "stacked" | "overlay";

type LayoutClasses = Record<CampaignBannerLayout, string>;

const HEADING_SIZE: LayoutClasses = {
  responsive: "text-3xl sm:text-4xl lg:text-5xl",
  stacked: "text-3xl",
  overlay: "text-5xl",
};

/** The main image: a strip above the copy, or the whole banner behind it. */
const IMAGE_BOX: LayoutClasses = {
  responsive:
    "relative aspect-[3/2] sm:aspect-[12/5] md:absolute md:inset-0 md:aspect-auto",
  stacked: "relative aspect-[3/2]",
  overlay: "absolute inset-0",
};

const PHONE_IMAGE_BOX: LayoutClasses = {
  responsive: "relative aspect-[3/2] sm:hidden",
  stacked: "relative aspect-[3/2]",
  overlay: "hidden",
};

/** With a phone image, the main one steps aside where the phone one shows. */
const IMAGE_BOX_BESIDE_PHONE_IMAGE: LayoutClasses = {
  responsive: "hidden sm:block",
  stacked: "hidden",
  overlay: "",
};

const FADE: LayoutClasses = {
  responsive: "hidden md:block",
  stacked: "hidden",
  overlay: "block",
};

const COPY_BOX: LayoutClasses = {
  responsive:
    "relative p-6 md:flex md:min-h-[360px] md:w-1/2 md:flex-col md:items-start md:justify-center md:p-9 lg:min-h-[460px] lg:p-12",
  stacked: "relative p-6",
  overlay:
    "relative flex min-h-[460px] w-1/2 flex-col items-start justify-center p-12",
};

const TEXT_ONLY_BOX: LayoutClasses = {
  responsive:
    "p-6 md:flex md:min-h-[360px] md:flex-col md:justify-center md:p-9 lg:min-h-[460px] lg:p-12",
  stacked: "p-6",
  overlay: "flex min-h-[460px] flex-col justify-center p-12",
};

export type CampaignBannerProps = {
  /** The campaign's name, above the title. */
  eyebrow: string;
  title: string;
  subtitle?: string | null;
  imageUrl?: string | null;
  /**
   * Artwork for a phone's 3:2 slot. Without it the phone shows a crop of
   * `imageUrl`.
   */
  mobileImageUrl?: string | null;
  textTone?: CampaignTextTone;
  /**
   * "#rrggbb", both or neither. They colour the copy and what is behind it:
   * the block under the image on a phone, the fade over it on a desktop.
   * They replace `textTone`.
   */
  backgroundColor?: string | null;
  textColor?: string | null;
  /** When it ends, in words. */
  endsLabel?: string;
  /** Where the banner leads. Leave out on the page it would lead to. */
  href?: string;
  cta?: string;
  heading?: "h1" | "h2" | "h3";
  /** In the admin form: nothing in it is a link. */
  preview?: boolean;
  layout?: CampaignBannerLayout;
};

/**
 * A campaign's banner: artwork with the copy over its left side, or the copy
 * on Glitter's lavender when there is no artwork.
 */
export default function CampaignBanner({
  eyebrow,
  title,
  subtitle,
  imageUrl,
  mobileImageUrl,
  textTone = "dark",
  backgroundColor,
  textColor,
  endsLabel,
  href,
  cta,
  heading: Heading = "h2",
  preview = false,
  layout = "responsive",
}: CampaignBannerProps) {
  const ownColors = !!backgroundColor && !!textColor;
  const lightText = !ownColors && !!imageUrl && textTone === "light";
  const linked = !!href && !!cta && !preview;
  const colors = ownColors
    ? { backgroundColor: backgroundColor!, color: textColor! }
    : undefined;
  // One image is the page's largest paint and is fetched ahead. With a phone
  // image there are two and each screen shows only one: fetching both ahead
  // would download the hidden one for nothing, so each loads when it shows.
  const priority = !preview && !mobileImageUrl;
  const copy = (
    <>
      <p className="break-words text-sm font-semibold">{eyebrow}</p>
      <Heading
        className={`mt-2 break-words font-display leading-tight tracking-tight ${HEADING_SIZE[layout]}`}
      >
        {title}
      </Heading>
      {subtitle && (
        <p className="mt-3 max-w-md whitespace-pre-line break-words text-base leading-relaxed opacity-85">
          {subtitle}
        </p>
      )}
      {endsLabel && (
        <p className="mt-3 break-words text-sm opacity-85">{endsLabel}</p>
      )}
      {cta && (
        <Button
          asChild
          size="sm"
          wrap
          className={
            ownColors
              ? "relative z-10 mt-5 hover:opacity-90"
              : lightText
                ? "relative z-10 mt-5 bg-white text-brand-deep hover:bg-white/90"
                : "relative z-10 mt-5"
          }
          // The button is the banner's colours the other way round.
          style={
            ownColors
              ? { backgroundColor: textColor!, color: backgroundColor! }
              : undefined
          }
        >
          {linked ? (
            <Link href={href}>{cta}</Link>
          ) : (
            <span aria-hidden="true">{cta}</span>
          )}
        </Button>
      )}
    </>
  );
  // The whole banner leads where its button does. The button stays the one
  // accessible link; this layer only widens the click target.
  const bannerLink = linked ? (
    <Link
      href={href}
      tabIndex={-1}
      aria-hidden="true"
      className="absolute inset-0"
    />
  ) : null;

  if (imageUrl) {
    return (
      <section
        aria-label={`${eyebrow}: ${title}`}
        className={
          lightText
            ? "relative isolate overflow-hidden rounded-2xl bg-brand-deep text-white"
            : "relative isolate overflow-hidden rounded-2xl bg-background text-foreground"
        }
        style={colors}
      >
        {mobileImageUrl && (
          <div className={PHONE_IMAGE_BOX[layout]}>
            <Image
              src={mobileImageUrl}
              alt=""
              fill
              priority={priority}
              sizes="100vw"
              className="object-cover"
            />
          </div>
        )}
        <div
          className={`${IMAGE_BOX[layout]} ${mobileImageUrl ? IMAGE_BOX_BESIDE_PHONE_IMAGE[layout] : ""}`}
        >
          <Image
            src={imageUrl}
            alt=""
            fill
            priority={priority}
            sizes="(min-width: 1280px) 1216px, 100vw"
            className="object-cover object-right"
          />
        </div>
        <div
          aria-hidden="true"
          className={
            ownColors
              ? `pointer-events-none absolute inset-0 ${FADE[layout]}`
              : lightText
                ? `pointer-events-none absolute inset-0 bg-gradient-to-r from-black/90 via-black/60 to-transparent ${FADE[layout]}`
                : `pointer-events-none absolute inset-0 bg-gradient-to-r from-white/95 via-white/60 to-transparent dark:from-background/95 dark:via-background/60 ${FADE[layout]}`
          }
          // A fade in the banner's own colour, so it blends into artwork
          // painted on that colour. It is gone by 60% of the width, which
          // leaves the artwork on the right as it was drawn.
          style={
            ownColors
              ? {
                  backgroundImage: `linear-gradient(to right, ${backgroundColor}f2 0%, ${backgroundColor}99 35%, ${backgroundColor}00 60%)`,
                }
              : undefined
          }
        />
        <div className={COPY_BOX[layout]}>{copy}</div>
        {bannerLink}
      </section>
    );
  }

  return (
    <section
      aria-label={`${eyebrow}: ${title}`}
      className={`relative isolate overflow-hidden rounded-2xl bg-brand-lavender text-brand-ink ${TEXT_ONLY_BOX[layout]}`}
      style={colors}
    >
      <div className="flex flex-col items-start">{copy}</div>
      {bannerLink}
    </section>
  );
}
