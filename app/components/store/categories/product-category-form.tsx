"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import DeleteProductCategoryButton from "@/app/components/store/categories/delete-product-category-button";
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
import { UploadThingImageButton } from "@/app/components/uploads/uploadthing-image-button";
import { actionErrorMessage } from "@/app/lib/errors/action-error";
import { saveProductCategory } from "@/app/lib/product_categories/actions";
import type { ProductCategoryWithCount } from "@/app/lib/product_categories/definitions";
import { slugifyProductCategoryName } from "@/app/lib/product_categories/slug";
import { isAllowedProgramArtworkUrl } from "@/app/lib/programs/artwork";
import {
  STORE_CATEGORIES,
  STORE_CATEGORY_SCOPE_LABELS,
  type StoreCategory,
} from "@/app/lib/store/category";

const LIST_HREF = "/dashboard/store/categories";

export default function ProductCategoryForm({
  category,
  defaultStoreCategory = "merch",
}: {
  category?: ProductCategoryWithCount;
  defaultStoreCategory?: StoreCategory;
}) {
  const router = useRouter();
  const [name, setName] = useState(category?.name ?? "");
  const [slug, setSlug] = useState(category?.slug ?? "");
  // A new category's URL follows its name until someone types a URL.
  const [slugTouched, setSlugTouched] = useState(Boolean(category));
  const [storeCategory, setStoreCategory] = useState<StoreCategory>(
    category?.storeCategory ?? defaultStoreCategory,
  );
  const [imageUrl, setImageUrl] = useState(category?.imageUrl ?? "");
  const [isVisible, setIsVisible] = useState(category?.isVisible ?? true);
  const [uploading, setUploading] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  return (
    <form
      className="max-w-2xl space-y-6"
      onSubmit={async (event) => {
        event.preventDefault();
        if (uploading || pending) return;
        setError("");
        setPending(true);
        try {
          const result = await saveProductCategory({
            id: category?.id,
            name,
            slug,
            storeCategory,
            imageUrl,
            isVisible,
          });
          if (!result.success) {
            setError(result.message);
            return;
          }
          router.push(LIST_HREF);
          router.refresh();
        } catch (caught) {
          setError(
            actionErrorMessage(caught, "No se pudo guardar la categoría."),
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
            Qué es el producto: Totebags, Stickers, Llaveros. Para agrupar por
            tema o temporada usá una colección.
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
          <span className="block text-xs font-normal text-muted-foreground">
            Letras minúsculas, números y guiones. Cambiarla rompe los enlaces
            que ya se hayan compartido.
          </span>
        </label>

        <div className="space-y-2 text-sm">
          <label htmlFor="category-store" className="block font-medium">
            Tienda
          </label>
          <Select
            value={storeCategory}
            disabled={Boolean(category)}
            onValueChange={(value) => setStoreCategory(value as StoreCategory)}
          >
            <SelectTrigger id="category-store" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STORE_CATEGORIES.map((value) => (
                <SelectItem key={value} value={value}>
                  {STORE_CATEGORY_SCOPE_LABELS[value]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {category ? (
            <p className="text-xs text-muted-foreground">
              No se puede cambiar: sus productos pertenecen a esta tienda.
            </p>
          ) : null}
        </div>

        <div className="space-y-3 text-sm">
          <p className="font-medium">Imagen (opcional)</p>
          <p className="text-xs text-muted-foreground">
            Se muestra en la cuadrícula de categorías de la tienda. Mejor
            cuadrada.
          </p>
          {imageUrl && isAllowedProgramArtworkUrl(imageUrl) ? (
            <div className="relative size-32 overflow-hidden rounded-xl border">
              <Image
                src={imageUrl}
                alt=""
                fill
                sizes="128px"
                className="object-cover"
              />
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <UploadThingImageButton
              endpoint="bannerImage"
              hasImage={!!imageUrl}
              onUploadComplete={setImageUrl}
              onUploading={setUploading}
            />
            {imageUrl ? (
              <Button
                type="button"
                variant="ghost"
                onClick={() => setImageUrl("")}
              >
                Quitar imagen
              </Button>
            ) : null}
          </div>
        </div>

        <div className="flex items-start gap-3 text-sm">
          <Checkbox
            id="category-visible"
            checked={isVisible}
            onCheckedChange={(checked) => setIsVisible(checked === true)}
          />
          <label htmlFor="category-visible" className="space-y-1">
            <span className="block font-medium">Visible en la tienda</span>
            <span className="block text-xs text-muted-foreground">
              Una categoría sin productos visibles no aparece aunque esté
              marcada.
            </span>
          </label>
        </div>
      </div>

      {error ? (
        <p role="alert" className="break-words text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending || uploading}>
          {pending ? "Guardando…" : "Guardar categoría"}
        </Button>
        <Button asChild variant="ghost">
          <Link href={LIST_HREF}>Cancelar</Link>
        </Button>
        {category ? (
          <div className="ml-auto">
            <DeleteProductCategoryButton category={category} />
          </div>
        ) : null}
      </div>
    </form>
  );
}
