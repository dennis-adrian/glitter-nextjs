"use client";

import Image from "next/image";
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
   * to fill it. "natural" fits each image uncropped, at its own proportions,
   * inside a fixed-height frame, for art that can come in any shape (e.g. a
   * portrait stamp card).
   */
  fit?: "coupon" | "natural";
};

export default function VariantImagesDisplay({
  details,
  fallbackAlt = "Versión de cuponera",
  fit = "coupon",
}: VariantImagesDisplayProps) {
  const variants = details.filter((d) => d.imageUrl);
  if (variants.length === 0) return null;

  const renderImage = (variant: VariantImage, sizes: string) =>
    fit === "natural" ? (
      // Variants store no image dimensions, so the frame's fixed height
      // reserves the space before the image loads (no layout shift). fill +
      // object-contain fits the art inside it at its own ratio, never cropped.
      // It also gives every carousel slide the same height. No blur
      // placeholder: it would fill the whole frame, not just the art.
      <div className="relative w-full h-80 md:h-96">
        <Image
          src={variant.imageUrl!}
          alt={variant.description ?? fallbackAlt}
          fill
          sizes={sizes}
          className="object-contain"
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
