"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import CampaignBannerFields, {
  type BannerDraft,
} from "@/app/components/store/campaigns/campaign-banner-fields";
import DeleteCampaignButton from "@/app/components/store/campaigns/delete-campaign-button";
import { Button } from "@/app/components/ui/button";
import { Checkbox } from "@/app/components/ui/checkbox";
import { Input } from "@/app/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/app/components/ui/select";
import { actionErrorMessage } from "@/app/lib/errors/action-error";
import { slugifyProductCategoryName } from "@/app/lib/product_categories/slug";
import { toStoreDateTimeLocal } from "@/app/lib/schedule-time";
import { saveCampaign } from "@/app/lib/store_campaigns/actions";
import {
  campaignPath,
  type CampaignDetail,
} from "@/app/lib/store_campaigns/definitions";

const LIST_HREF = "/dashboard/store/campaigns";
const MAIN_TARGET = "main";
const MAIN_LABEL = "Inicio de la tienda";

type CampaignFormProps = {
  campaign?: CampaignDetail;
  /** Tiendita's product categories, the ones a banner can promote. */
  categories: { id: number; name: string }[];
};

function toDraft(banner: CampaignDetail["banners"][number]): BannerDraft {
  return {
    key: String(banner.id),
    productCategoryId: banner.productCategoryId,
    title: banner.title,
    subtitle: banner.subtitle ?? "",
    imageUrl: banner.imageUrl ?? "",
    mobileImageUrl: banner.mobileImageUrl ?? "",
    textTone: banner.textTone,
    backgroundColor: banner.backgroundColor ?? "",
    textColor: banner.textColor ?? "",
  };
}

export default function CampaignForm({
  campaign,
  categories,
}: CampaignFormProps) {
  const router = useRouter();
  const [name, setName] = useState(campaign?.name ?? "");
  const [slug, setSlug] = useState(campaign?.slug ?? "");
  // A new campaign's URL follows its name until someone types a URL.
  const [slugTouched, setSlugTouched] = useState(Boolean(campaign));
  const [startsAt, setStartsAt] = useState(
    campaign ? toStoreDateTimeLocal(campaign.startsAt) : "",
  );
  const [endsAt, setEndsAt] = useState(
    campaign ? toStoreDateTimeLocal(campaign.endsAt) : "",
  );
  const [isEnabled, setIsEnabled] = useState(campaign?.isEnabled ?? false);
  const [announcementText, setAnnouncementText] = useState(
    campaign?.announcementText ?? "",
  );
  const [banners, setBanners] = useState<BannerDraft[]>(
    () => campaign?.banners.map(toDraft) ?? [],
  );
  const [nextKey, setNextKey] = useState(0);
  const [newTarget, setNewTarget] = useState("");
  const [uploadingKeys, setUploadingKeys] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  const uploading = uploadingKeys.length > 0;
  const usedTargets = new Set(
    banners.map((banner) => banner.productCategoryId),
  );
  const freeTargets = [
    ...(usedTargets.has(null)
      ? []
      : [{ value: MAIN_TARGET, label: MAIN_LABEL }]),
    ...categories
      .filter((category) => !usedTargets.has(category.id))
      .map((category) => ({
        value: String(category.id),
        label: `Categoría: ${category.name}`,
      })),
  ];

  function targetLabel(banner: BannerDraft) {
    if (banner.productCategoryId === null) return MAIN_LABEL;
    return (
      categories.find((category) => category.id === banner.productCategoryId)
        ?.name ?? "Categoría eliminada"
    );
  }

  function addBanner() {
    if (newTarget === "") return;
    setBanners((current) => [
      ...current,
      {
        key: `new-${nextKey}`,
        productCategoryId: newTarget === MAIN_TARGET ? null : Number(newTarget),
        title: "",
        subtitle: "",
        imageUrl: "",
        mobileImageUrl: "",
        textTone: "dark",
        backgroundColor: "",
        textColor: "",
      },
    ]);
    setNextKey((key) => key + 1);
    setNewTarget("");
  }

  function changeBanner(key: string, changes: Partial<BannerDraft>) {
    setBanners((current) =>
      current.map((banner) =>
        banner.key === key ? { ...banner, ...changes } : banner,
      ),
    );
  }

  function setBannerUploading(key: string, isUploading: boolean) {
    setUploadingKeys((current) =>
      isUploading
        ? current.includes(key)
          ? current
          : [...current, key]
        : current.filter((item) => item !== key),
    );
  }

  return (
    <form
      className="max-w-2xl space-y-6"
      onSubmit={async (event) => {
        event.preventDefault();
        if (pending || uploading) return;
        setError("");
        setPending(true);
        try {
          const result = await saveCampaign({
            id: campaign?.id,
            name,
            slug,
            startsAt,
            endsAt,
            isEnabled,
            announcementText,
            banners: banners.map((banner) => ({
              productCategoryId: banner.productCategoryId,
              title: banner.title,
              subtitle: banner.subtitle,
              imageUrl: banner.imageUrl,
              mobileImageUrl: banner.mobileImageUrl,
              textTone: banner.textTone,
              backgroundColor: banner.backgroundColor,
              textColor: banner.textColor,
            })),
          });
          if (!result.success) {
            setError(result.message);
            return;
          }
          // A new campaign has no products yet: stay on it to add them.
          router.push(
            campaign ? LIST_HREF : `${LIST_HREF}/${result.campaignId}/edit`,
          );
          router.refresh();
        } catch (caught) {
          setError(
            actionErrorMessage(caught, "No se pudo guardar la campaña."),
          );
        } finally {
          setPending(false);
        }
      }}
    >
      <div className="space-y-5 rounded-xl border bg-card p-4 md:p-6">
        <label className="block space-y-2 text-sm font-medium">
          Nombre
          <Input
            value={name}
            maxLength={80}
            required
            onChange={(event) => {
              setName(event.target.value);
              if (!slugTouched)
                setSlug(slugifyProductCategoryName(event.target.value));
            }}
          />
          <span className="block text-xs font-normal text-muted-foreground">
            Como la va a leer la gente: Cyber Week, Navidad Glitter. Aparece en
            la barra de categorías de la tienda mientras la campaña corre.
          </span>
        </label>

        <label className="block space-y-2 text-sm font-medium">
          URL
          <Input
            value={slug}
            maxLength={120}
            required
            pattern="[a-z][a-z0-9]*(-[a-z0-9]+)*"
            onChange={(event) => {
              setSlugTouched(true);
              setSlug(event.target.value);
            }}
          />
          <span className="block wrap-anywhere text-xs font-normal text-muted-foreground">
            Su página queda en {campaignPath(slug || "url")}. Letras minúsculas,
            números y guiones.
          </span>
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block min-w-0 space-y-2 text-sm font-medium">
            Empieza
            <Input
              type="datetime-local"
              value={startsAt}
              required
              onChange={(event) => setStartsAt(event.target.value)}
            />
          </label>
          <label className="block min-w-0 space-y-2 text-sm font-medium">
            Termina
            <Input
              type="datetime-local"
              value={endsAt}
              required
              min={startsAt || undefined}
              onChange={(event) => setEndsAt(event.target.value)}
            />
          </label>
          <p className="text-xs text-muted-foreground sm:col-span-2">
            Hora de Bolivia. Al terminar, el anuncio, los banners y la página
            dejan de mostrarse solos. Los descuentos tienen su propia vigencia
            en cada producto: poneles las mismas fechas para que terminen
            juntos.
          </p>
        </div>

        <label className="block space-y-2 text-sm font-medium">
          Anuncio (opcional)
          <Input
            value={announcementText}
            maxLength={160}
            onChange={(event) => setAnnouncementText(event.target.value)}
          />
          <span className="block text-xs font-normal text-muted-foreground">
            Una línea arriba de la tienda mientras la campaña corre, con un
            enlace a sus ofertas. Por ejemplo: Cyber Week, hasta 30% hasta el
            domingo.
          </span>
        </label>

        <div className="flex items-start gap-3 text-sm">
          <Checkbox
            id="campaign-enabled"
            checked={isEnabled}
            onCheckedChange={(checked) => setIsEnabled(checked === true)}
          />
          <label htmlFor="campaign-enabled" className="space-y-1">
            <span className="block font-medium">Publicada</span>
            <span className="block text-xs text-muted-foreground">
              Sin marcar queda como borrador y no se muestra aunque lleguen sus
              fechas.
            </span>
          </label>
        </div>
      </div>

      <section className="space-y-4 rounded-xl border bg-card p-4 md:p-6">
        <div>
          <h2 className="text-lg font-semibold">Banners</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Uno para el inicio de la tienda y uno por cada categoría que quieras
            destacar.
          </p>
        </div>
        {banners.length > 0 && (
          <ul className="space-y-4">
            {banners.map((banner) => (
              <CampaignBannerFields
                key={banner.key}
                banner={banner}
                targetLabel={targetLabel(banner)}
                campaignName={name}
                onChange={(changes) => changeBanner(banner.key, changes)}
                onRemove={() => {
                  setBannerUploading(banner.key, false);
                  setBannerUploading(`${banner.key}:mobile`, false);
                  setBanners((current) =>
                    current.filter((item) => item.key !== banner.key),
                  );
                }}
                onUploading={(isUploading) =>
                  setBannerUploading(banner.key, isUploading)
                }
                onMobileUploading={(isUploading) =>
                  setBannerUploading(`${banner.key}:mobile`, isUploading)
                }
              />
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1 basis-56 space-y-2 text-sm">
            <label htmlFor="campaign-new-banner" className="block font-medium">
              Agregar un banner para
            </label>
            <Select
              value={newTarget}
              onValueChange={setNewTarget}
              disabled={freeTargets.length === 0}
            >
              <SelectTrigger id="campaign-new-banner" className="w-full">
                <SelectValue
                  placeholder={
                    freeTargets.length === 0
                      ? "Ya hay un banner para cada lugar"
                      : "Elegí dónde se muestra"
                  }
                />
              </SelectTrigger>
              <SelectContent>
                {freeTargets.map((target) => (
                  <SelectItem key={target.value} value={target.value}>
                    {target.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={newTarget === ""}
            onClick={addBanner}
          >
            Agregar banner
          </Button>
        </div>
      </section>

      {error ? (
        <p role="alert" className="break-words text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending || uploading}>
          {pending
            ? "Guardando…"
            : uploading
              ? "Subiendo imagen…"
              : "Guardar campaña"}
        </Button>
        <Button asChild variant="ghost">
          <Link href={LIST_HREF}>Cancelar</Link>
        </Button>
        {campaign ? (
          <div className="ml-auto">
            <DeleteCampaignButton campaign={campaign} />
          </div>
        ) : null}
      </div>
    </form>
  );
}
