"use client";

import CampaignBanner from "@/app/components/store/storefront/campaign-banner";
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
import type { CampaignTextTone } from "@/app/lib/store_campaigns/definitions";

export type BannerDraft = {
  /** Stable while the form is open; never sent. */
  key: string;
  /** Null is the campaign's own banner. */
  productCategoryId: number | null;
  title: string;
  subtitle: string;
  imageUrl: string;
  textTone: CampaignTextTone;
};

type CampaignBannerFieldsProps = {
  banner: BannerDraft;
  /** "Inicio de la tienda", or the category's name. */
  targetLabel: string;
  campaignName: string;
  onChange: (changes: Partial<BannerDraft>) => void;
  onRemove: () => void;
  onUploading: (uploading: boolean) => void;
};

/** One banner of the campaign form: its copy, artwork and a preview. */
export default function CampaignBannerFields({
  banner,
  targetLabel,
  campaignName,
  onChange,
  onRemove,
  onUploading,
}: CampaignBannerFieldsProps) {
  const id = `campaign-banner-${banner.key}`;
  const isMain = banner.productCategoryId === null;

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
            onUploading={onUploading}
          />
          {banner.imageUrl && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onChange({ imageUrl: "" })}
            >
              Quitar imagen
            </Button>
          )}
        </div>
      </div>

      {banner.imageUrl && (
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
        <p className="text-sm font-medium">Vista previa</p>
        <CampaignBanner
          preview
          heading="h3"
          eyebrow={campaignName.trim() || "Nombre de la campaña"}
          title={banner.title.trim() || "Título del banner"}
          subtitle={banner.subtitle.trim() || null}
          imageUrl={
            isAllowedProgramArtworkUrl(banner.imageUrl) ? banner.imageUrl : null
          }
          textTone={banner.textTone}
          cta={isMain ? "Ver ofertas" : `Ver ${targetLabel}`}
        />
      </div>
    </li>
  );
}
