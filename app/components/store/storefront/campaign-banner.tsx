import Image from "next/image";
import Link from "next/link";

import { Button } from "@/app/components/ui/button";
import type { CampaignTextTone } from "@/app/lib/store_campaigns/definitions";

export type CampaignBannerProps = {
  /** The campaign's name, above the title. */
  eyebrow: string;
  title: string;
  subtitle?: string | null;
  imageUrl?: string | null;
  textTone?: CampaignTextTone;
  /** When it ends, in words. */
  endsLabel?: string;
  /** Where the banner leads. Leave out on the page it would lead to. */
  href?: string;
  cta?: string;
  heading?: "h1" | "h2" | "h3";
  /** In the admin form: nothing in it is a link. */
  preview?: boolean;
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
  textTone = "dark",
  endsLabel,
  href,
  cta,
  heading: Heading = "h2",
  preview = false,
}: CampaignBannerProps) {
  const lightText = !!imageUrl && textTone === "light";
  const linked = !!href && !!cta && !preview;
  const copy = (
    <>
      <p className="break-words text-sm font-semibold">{eyebrow}</p>
      <Heading className="mt-2 break-words font-display text-3xl leading-tight tracking-tight sm:text-4xl lg:text-5xl">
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
            lightText
              ? "relative z-10 mt-5 bg-white text-brand-deep hover:bg-white/90"
              : "relative z-10 mt-5"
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
      >
        <div className="relative aspect-[3/2] sm:aspect-[12/5] md:absolute md:inset-0 md:aspect-auto">
          <Image
            src={imageUrl}
            alt=""
            fill
            priority={!preview}
            sizes="(min-width: 1280px) 1216px, 100vw"
            className="object-cover object-right"
          />
        </div>
        <div
          aria-hidden="true"
          className={
            lightText
              ? "pointer-events-none absolute inset-0 hidden bg-gradient-to-r from-black/90 via-black/60 to-transparent md:block"
              : "pointer-events-none absolute inset-0 hidden bg-gradient-to-r from-white/95 via-white/60 to-transparent dark:from-background/95 dark:via-background/60 md:block"
          }
        />
        <div className="relative p-6 md:flex md:min-h-[360px] md:w-1/2 md:flex-col md:items-start md:justify-center md:p-9 lg:min-h-[460px] lg:p-12">
          {copy}
        </div>
        {bannerLink}
      </section>
    );
  }

  return (
    <section
      aria-label={`${eyebrow}: ${title}`}
      className="relative isolate overflow-hidden rounded-2xl bg-brand-lavender p-6 text-brand-ink md:flex md:min-h-[360px] md:flex-col md:justify-center md:p-9 lg:min-h-[460px] lg:p-12"
    >
      <div className="flex flex-col items-start">{copy}</div>
      {bannerLink}
    </section>
  );
}
