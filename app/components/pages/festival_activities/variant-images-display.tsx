"use client";

import Image from "next/image";
import { useState } from "react";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselPrevious,
  CarouselNext,
} from "@/app/components/ui/carousel";

type VariantImage = {
  id: number;
  imageUrl: string | null;
  description: string | null;
};

type VariantImagesDisplayProps = {
  details: VariantImage[];
  /** Alt text for a variant without a description. */
  fallbackAlt?: string;
  /**
   * "coupon" frames every image in the coupon book's landscape box, cropping
   * to fill it. "natural" fits each image uncropped, in a frame shaped like
   * the art itself, for art that can come in any shape (e.g. a portrait stamp
   * card).
   */
  fit?: "coupon" | "natural";
};

/**
 * Height/width ratio the "natural" frame reserves before any image loads.
 * Variants store no image dimensions, so it is a guess; a landscape 4:3 is
 * close to the usual card art and keeps the correction on load small.
 */
const DEFAULT_NATURAL_RATIO = 3 / 4;

export default function VariantImagesDisplay({
  details,
  fallbackAlt = "Versión de cuponera",
  fit = "coupon",
}: VariantImagesDisplayProps) {
  // Height/width of each loaded image, by variant id.
  const [ratios, setRatios] = useState<Record<number, number>>({});

  const variants = details.filter((d) => d.imageUrl);
  if (variants.length === 0) return null;

  // Every frame takes the tallest loaded art's ratio, so carousel slides and
  // grid cells share one height and descriptions line up.
  const loadedRatios = Object.values(ratios);
  const frameRatio =
    loadedRatios.length > 0 ? Math.max(...loadedRatios) : DEFAULT_NATURAL_RATIO;

  const renderImage = (variant: VariantImage, sizes: string) =>
    fit === "natural" ? (
      // Variants store no image dimensions, so the frame reserves space at a
      // default ratio and takes the art's real ratio once it loads: a fixed
      // height would leave a band of empty frame around art of another shape.
      // fill + object-contain keeps the art uncropped; max-h caps very tall
      // art, which then centers in the frame. No blur placeholder: it would
      // fill the whole frame, not just the art.
      <div
        className="relative w-full max-h-[480px]"
        style={{ aspectRatio: `1 / ${frameRatio}` }}
      >
        <Image
          src={variant.imageUrl!}
          alt={variant.description ?? fallbackAlt}
          fill
          sizes={sizes}
          className="object-contain"
          onLoad={(event) => {
            const { naturalWidth, naturalHeight } = event.currentTarget;
            if (!naturalWidth || !naturalHeight) return;
            const ratio = naturalHeight / naturalWidth;
            setRatios((prev) =>
              prev[variant.id] === ratio
                ? prev
                : { ...prev, [variant.id]: ratio },
            );
          }}
        />
      </div>
    ) : (
      <div
        className="relative w-full rounded-lg overflow-hidden border"
        style={{ aspectRatio: "250 / 191" }}
      >
        <Image
          src={variant.imageUrl!}
          alt={variant.description ?? fallbackAlt}
          fill
          sizes={sizes}
          className="object-cover"
          placeholder="blur"
          blurDataURL="/img/placeholders/placeholder-300x300.png"
        />
      </div>
    );

  return (
    <div className="w-full my-2">
      {/* Mobile / tablet: peek carousel — hidden on md+ */}
      <div className="md:hidden">
        <Carousel opts={{ align: "center", loop: false }}>
          <CarouselContent className="-ml-3">
            {variants.map((variant) => (
              <CarouselItem key={variant.id} className="pl-3 basis-[85%]">
                {renderImage(variant, "85vw")}
                {variant.description && (
                  <p className="text-xs text-muted-foreground text-center mt-1 break-words">
                    {variant.description}
                  </p>
                )}
              </CarouselItem>
            ))}
          </CarouselContent>
          {variants.length > 1 && (
            <>
              <CarouselPrevious className="left-0" />
              <CarouselNext className="right-0" />
            </>
          )}
        </Carousel>
      </div>

      {/* Desktop: grid — hidden below md */}
      <div
        className={`hidden md:grid gap-4 ${variants.length === 1 ? "grid-cols-1 max-w-sm mx-auto" : "grid-cols-2"}`}
      >
        {variants.map((variant) => (
          <div key={variant.id} className="flex flex-col gap-1 min-w-0">
            {renderImage(
              variant,
              variants.length === 1 ? "384px" : "(min-width: 1024px) 50vw, 45vw",
            )}
            {variant.description && (
              <p className="text-xs text-muted-foreground text-center break-words">
                {variant.description}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
