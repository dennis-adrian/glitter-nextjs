"use client";

import { useState } from "react";

import ScaledPreview from "@/app/components/store/campaigns/scaled-preview";
import CampaignBanner, {
  type CampaignBannerProps,
} from "@/app/components/store/storefront/campaign-banner";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/app/components/ui/select";
import { Textarea } from "@/app/components/ui/textarea";
import { UploadThingImageButton } from "@/app/components/uploads/uploadthing-image-button";
import { isAllowedProgramArtworkUrl } from "@/app/lib/programs/artwork";
import {
  BANNER_COLOR_PATTERN,
  DEFAULT_BANNER_COLORS,
  MIN_BANNER_CONTRAST,
  contrastRatio,
} from "@/app/lib/store_campaigns/colors";
import type { CampaignTextTone } from "@/app/lib/store_campaigns/definitions";

/** The banner's width on a wide screen: the storefront's content column. */
const DESKTOP_PREVIEW_WIDTH = 1216;

export type BannerDraft = {
  /** Stable while the form is open; never sent. */
  key: string;
  /** Null is the campaign's own banner. */
  productCategoryId: number | null;
  title: string;
  subtitle: string;
  imageUrl: string;
  /** For a phone's 3:2 slot; empty crops `imageUrl` there. */
  mobileImageUrl: string;
  textTone: CampaignTextTone;
  /** "#rrggbb", both or both empty. */
  backgroundColor: string;
  textColor: string;
};

type CampaignBannerFieldsProps = {
  banner: BannerDraft;
  /** "Inicio de la tienda", or the category's name. */
  targetLabel: string;
  campaignName: string;
  onChange: (changes: Partial<BannerDraft>) => void;
  onRemove: () => void;
  onUploading: (uploading: boolean) => void;
  onMobileUploading: (uploading: boolean) => void;
};

/** One banner of the campaign form: its copy, artwork and a preview. */
export default function CampaignBannerFields({
  banner,
  targetLabel,
  campaignName,
  onChange,
  onRemove,
  onUploading,
  onMobileUploading,
}: CampaignBannerFieldsProps) {
  const id = `campaign-banner-${banner.key}`;
  // An upload that finishes after its image was removed would put the image
  // back, so an image cannot be removed while one for it is on its way.
  const [uploadingMain, setUploadingMain] = useState(false);
  const [uploadingMobile, setUploadingMobile] = useState(false);
  const isMain = banner.productCategoryId === null;
  const ownColors = !!banner.backgroundColor && !!banner.textColor;
  const lowContrast =
    ownColors &&
    BANNER_COLOR_PATTERN.test(banner.backgroundColor) &&
    BANNER_COLOR_PATTERN.test(banner.textColor) &&
    contrastRatio(banner.backgroundColor, banner.textColor) <
      MIN_BANNER_CONTRAST;

  const preview = {
    preview: true,
    heading: "h3",
    eyebrow: campaignName.trim() || "Nombre de la campaña",
    title: banner.title.trim() || "Título del banner",
    subtitle: banner.subtitle.trim() || null,
    imageUrl: isAllowedProgramArtworkUrl(banner.imageUrl)
      ? banner.imageUrl
      : null,
    mobileImageUrl: isAllowedProgramArtworkUrl(banner.mobileImageUrl)
      ? banner.mobileImageUrl
      : null,
    textTone: banner.textTone,
    backgroundColor: banner.backgroundColor || null,
    textColor: banner.textColor || null,
    cta: isMain ? "Ver ofertas" : `Ver ${targetLabel}`,
  } satisfies CampaignBannerProps;

  return (
    <li className="space-y-4 rounded-xl border p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="break-words text-sm font-medium">{targetLabel}</h3>
          <p className="text-xs text-muted-foreground">
            {isMain
              ? "Se muestra en el inicio de la tienda y en la página de la campaña."
              : "Se muestra en el inicio de la tienda y en la página de la categoría, mientras la categoría tenga productos en la campaña."}
          </p>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={onRemove}>
          Quitar banner
        </Button>
      </div>

      <label className="block space-y-2 text-sm font-medium">
        Título
        <Input
          value={banner.title}
          maxLength={120}
          required
          onChange={(event) => onChange({ title: event.target.value })}
        />
      </label>
      <label className="block space-y-2 text-sm font-medium">
        Texto (opcional)
        <Textarea
          value={banner.subtitle}
          maxLength={300}
          rows={2}
          onChange={(event) => onChange({ subtitle: event.target.value })}
        />
      </label>

      <div className="space-y-2">
        <p className="text-sm font-medium">Imagen (opcional)</p>
        <p className="text-xs text-muted-foreground">
          Recomendado: 1920 × 800 px, sin texto y con el motivo principal a la
          derecha. El texto va sobre el lado izquierdo; en el teléfono aparece
          debajo. Sin imagen, el banner usa el fondo violeta de Glitter.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <UploadThingImageButton
            endpoint="bannerImage"
            hasImage={!!banner.imageUrl}
            onUploadComplete={(imageUrl) => onChange({ imageUrl })}
            onUploading={(uploading) => {
              setUploadingMain(uploading);
              onUploading(uploading);
            }}
          />
          {banner.imageUrl && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              // Removing it removes the phone image too.
              disabled={uploadingMain || uploadingMobile}
              onClick={() => onChange({ imageUrl: "", mobileImageUrl: "" })}
            >
              {uploadingMain || uploadingMobile
                ? "Esperá a que termine de subir"
                : "Quitar imagen"}
            </Button>
          )}
        </div>
      </div>

      {banner.imageUrl && (
        <div className="space-y-2">
          <p className="text-sm font-medium">Imagen para teléfono (opcional)</p>
          <p className="text-xs text-muted-foreground">
            Recomendado: 1200 × 800 px (3:2). Sin ella, el teléfono muestra un
            recorte del lado derecho de la imagen de arriba.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <UploadThingImageButton
              endpoint="bannerImage"
              hasImage={!!banner.mobileImageUrl}
              onUploadComplete={(mobileImageUrl) =>
                onChange({ mobileImageUrl })
              }
              onUploading={(uploading) => {
                setUploadingMobile(uploading);
                onMobileUploading(uploading);
              }}
            />
            {banner.mobileImageUrl && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={uploadingMobile}
                onClick={() => onChange({ mobileImageUrl: "" })}
              >
                {uploadingMobile
                  ? "Esperá a que termine de subir"
                  : "Quitar imagen para teléfono"}
              </Button>
            )}
          </div>
        </div>
      )}

      <div className="space-y-3">
        <div>
          <p className="text-sm font-medium">Colores (opcional)</p>
          <p className="text-xs text-muted-foreground">
            El color de fondo y el del texto del banner. Con imagen, el fondo es
            el bloque de texto debajo de ella en el teléfono y el degradado
            sobre su lado izquierdo en pantallas grandes: usá el color de fondo
            de la imagen para que se fundan.
          </p>
        </div>
        {ownColors ? (
          <>
            <div className="flex flex-wrap items-end gap-4">
              <label className="space-y-2 text-sm font-medium">
                <span className="block">Fondo</span>
                <input
                  type="color"
                  value={banner.backgroundColor}
                  className="h-11 w-20 cursor-pointer rounded-md border bg-transparent p-1"
                  onChange={(event) =>
                    onChange({ backgroundColor: event.target.value })
                  }
                />
              </label>
              <label className="space-y-2 text-sm font-medium">
                <span className="block">Texto</span>
                <input
                  type="color"
                  value={banner.textColor}
                  className="h-11 w-20 cursor-pointer rounded-md border bg-transparent p-1"
                  onChange={(event) =>
                    onChange({ textColor: event.target.value })
                  }
                />
              </label>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onChange({ backgroundColor: "", textColor: "" })}
              >
                Quitar colores
              </Button>
            </div>
            {lowContrast && (
              <p role="status" className="text-sm text-destructive">
                Con estos dos colores el texto cuesta leerse. Probá con un texto
                más claro o más oscuro.
              </p>
            )}
          </>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onChange(DEFAULT_BANNER_COLORS)}
          >
            Elegir colores
          </Button>
        )}
      </div>

      {banner.imageUrl && !ownColors && (
        <div className="space-y-2 text-sm">
          <label htmlFor={`${id}-tone`} className="block font-medium">
            Contraste
          </label>
          <Select
            value={banner.textTone}
            onValueChange={(value) =>
              onChange({ textTone: value === "light" ? "light" : "dark" })
            }
          >
            <SelectTrigger id={`${id}-tone`} className="w-full sm:w-72">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="dark">Texto oscuro · imagen clara</SelectItem>
              <SelectItem value="light">Texto claro · imagen oscura</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}

      <div className="space-y-2">
        <p className="text-sm font-medium">Vista previa en pantallas grandes</p>
        <ScaledPreview width={DESKTOP_PREVIEW_WIDTH}>
          <CampaignBanner {...preview} layout="overlay" />
        </ScaledPreview>
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium">Vista previa en el teléfono</p>
        <div className="max-w-sm">
          <CampaignBanner {...preview} layout="stacked" />
        </div>
      </div>
    </li>
  );
}
