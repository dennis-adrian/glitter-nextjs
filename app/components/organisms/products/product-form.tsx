"use client";

import DateInput from "@/app/components/form/fields/date";
import SelectInput from "@/app/components/form/fields/select";
import TextInput from "@/app/components/form/fields/text";
import RichTextEditor from "@/app/components/organisms/rich-text-editor";
import ProductPhotosCard, {
  type ProductPhoto,
} from "@/app/components/organisms/products/product-photos-card";
import SubmitButton from "@/app/components/simple-submit-button";
import { Badge } from "@/app/components/ui/badge";
import { Button, buttonVariants } from "@/app/components/ui/button";
import { Checkbox } from "@/app/components/ui/checkbox";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/app/components/ui/form";
import { Input } from "@/app/components/ui/input";
import { Label } from "@/app/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/app/components/ui/select";
import { Switch } from "@/app/components/ui/switch";
import { useUploadThing } from "@/app/vendors/uploadthing";
import { createProduct, updateProduct } from "@/app/lib/products/actions";
import { deleteProductImage } from "@/app/lib/products/image-actions";
import { BaseProductWithImages } from "@/app/lib/products/definitions";
import {
  DISCOUNT_WINDOW_INVALID_DATE,
  DISCOUNT_WINDOW_ORDER_ERROR,
  isDiscountWindowOrdered,
  parseDiscountWindowBound,
} from "@/app/lib/products/discount-window";
import {
  descriptionBlocksToPlainText,
  MAX_PRODUCT_DESCRIPTION_LENGTH,
  plainTextToDescriptionBlocks,
} from "@/app/lib/products/description";
import { priceWithDiscount } from "@/app/lib/products/discounted-price";
import { DEFAULT_LOW_STOCK_THRESHOLD } from "@/app/lib/products/low-stock";
import type { ProductCategory } from "@/app/lib/product_categories/definitions";
import { toStoreDateTimeLocal } from "@/app/lib/schedule-time";
import { validateProductRentalSettings } from "@/app/lib/rentals/validation";
import { zodResolver } from "@hookform/resolvers/zod";
import { ExternalLinkIcon, PlusIcon, Trash2Icon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import type { CollectionOption } from "@/app/lib/merch/definitions";
import { toastActionError } from "@/app/lib/errors/action-error";
import { cn } from "@/app/lib/utils";

const VARIANT_KEY_SEPARATOR = "\u001f";
/** Radix selects cannot hold an empty value, so "Sin categoría" needs its own. */
const NO_PRODUCT_CATEGORY = "__none__";

const VariantOptionValueFormSchema = z.object({
  id: z.number().optional(),
  value: z.string().trim().optional(),
});

const VariantOptionFormSchema = z.object({
  id: z.number().optional(),
  name: z.string().trim().optional(),
  selectorDisplay: z.enum(["dropdown", "image", "button"]),
  values: z.array(VariantOptionValueFormSchema),
});

const VariantFormSchema = z.object({
  id: z.number().optional(),
  optionValues: z.array(z.string().trim()),
  price: z.string().trim().optional(),
  unitCost: z.string().trim().optional(),
  stock: z.string().trim().optional(),
  lowStockThreshold: z.string().trim().optional(),
  rentalStock: z.string().trim().optional(),
  imageId: z.string().trim().optional(),
  isVisible: z.boolean(),
});

const FormSchema = z
  .object({
    name: z.string().trim().min(1, "El nombre es requerido"),
    price: z.string().trim().min(1, "El precio es requerido"),
    unitCost: z.string().trim().optional(),
    stock: z.string().trim().min(1, "El stock es requerido"),
    lowStockThreshold: z.string().trim().optional(),
    storeCategory: z.enum(["merch", "supplies"]),
    productCategoryId: z.string(),
    status: z.enum(["available", "presale", "sale"]),
    discount: z.string().trim().optional(),
    discountUnit: z.enum(["percentage", "amount"]),
    /** `datetime-local` values on Bolivia's clock; empty leaves the side open. */
    discountStartsAt: z.string().trim(),
    discountEndsAt: z.string().trim(),
    availableDate: z.string().optional().nullable(),
    isFeatured: z.boolean(),
    isNew: z.boolean(),
    isVisible: z.boolean(),
    isPurchasable: z.boolean(),
    isRentable: z.boolean(),
    rentalPrice: z.string().trim().optional(),
    rentalStockMode: z.enum(["shared", "separate"]),
    rentalStock: z.string().trim().optional(),
    hasVariants: z.boolean(),
    variantOptions: z.array(VariantOptionFormSchema),
    variants: z.array(VariantFormSchema),
  })
  .superRefine((values, ctx) => {
    if (!Number.isFinite(Number(values.price)) || Number(values.price) < 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "El precio debe ser mayor o igual a 0",
        path: ["price"],
      });
    }

    if (
      values.unitCost?.trim() &&
      (!Number.isFinite(Number(values.unitCost)) || Number(values.unitCost) < 0)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "El costo debe ser mayor o igual a 0",
        path: ["unitCost"],
      });
    }

    if (
      values.lowStockThreshold?.trim() &&
      (!Number.isInteger(Number(values.lowStockThreshold)) ||
        Number(values.lowStockThreshold) < 0)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "El límite debe ser un número entero mayor o igual a 0",
        path: ["lowStockThreshold"],
      });
    }

    if (
      values.discount &&
      (!Number.isFinite(Number(values.discount)) || Number(values.discount) < 0)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "El descuento debe ser mayor o igual a 0",
        path: ["discount"],
      });
    }

    const discountStartsAt = parseDiscountWindowBound(values.discountStartsAt);
    const discountEndsAt = parseDiscountWindowBound(values.discountEndsAt);
    if (!discountStartsAt.ok) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: DISCOUNT_WINDOW_INVALID_DATE,
        path: ["discountStartsAt"],
      });
    }
    if (!discountEndsAt.ok) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: DISCOUNT_WINDOW_INVALID_DATE,
        path: ["discountEndsAt"],
      });
    }
    if (
      discountStartsAt.ok &&
      discountEndsAt.ok &&
      !isDiscountWindowOrdered(discountStartsAt.value, discountEndsAt.value)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: DISCOUNT_WINDOW_ORDER_ERROR,
        path: ["discountEndsAt"],
      });
    }

    if (values.status === "presale" && !values.availableDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "La fecha de disponibilidad es requerida para la preventa",
        path: ["availableDate"],
      });
    }

    const rentalValidationError = validateProductRentalSettings({
      isPurchasable: values.isPurchasable,
      isRentable: values.isRentable,
      rentalPrice: values.rentalPrice?.trim()
        ? Number(values.rentalPrice)
        : null,
      rentalStockMode: values.rentalStockMode,
      rentalStock: values.rentalStock?.trim()
        ? Number(values.rentalStock)
        : null,
      hasVariants: values.hasVariants,
      variantRentalStocks: values.hasVariants
        ? values.variants.map((variant) =>
            variant.rentalStock?.trim() ? Number(variant.rentalStock) : null,
          )
        : [],
    });
    if (rentalValidationError) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: rentalValidationError,
        path: ["isRentable"],
      });
    }

    if (!values.hasVariants) {
      if (!Number.isInteger(Number(values.stock)) || Number(values.stock) < 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "El stock debe ser mayor o igual a 0",
          path: ["stock"],
        });
      }
      return;
    }

    if (values.variantOptions.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Agrega al menos una opción",
        path: ["variantOptions"],
      });
    }

    const seenOptionNames = new Set<string>();
    values.variantOptions.forEach((option, optionIndex) => {
      const optionName = option.name?.trim() ?? "";
      if (!optionName) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "El nombre de la opción es requerido",
          path: ["variantOptions", optionIndex, "name"],
        });
      } else if (seenOptionNames.has(optionName.toLowerCase())) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Esta opción ya fue agregada",
          path: ["variantOptions", optionIndex, "name"],
        });
      } else {
        seenOptionNames.add(optionName.toLowerCase());
      }

      if (option.values.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Agrega al menos un valor",
          path: ["variantOptions", optionIndex, "values"],
        });
      }

      const seenValues = new Set<string>();
      option.values.forEach((value, valueIndex) => {
        const optionValue = value.value?.trim() ?? "";
        if (!optionValue) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "El valor es requerido",
            path: [
              "variantOptions",
              optionIndex,
              "values",
              valueIndex,
              "value",
            ],
          });
        } else if (seenValues.has(optionValue.toLowerCase())) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Este valor ya fue agregado",
            path: [
              "variantOptions",
              optionIndex,
              "values",
              valueIndex,
              "value",
            ],
          });
        } else {
          seenValues.add(optionValue.toLowerCase());
        }
      });
    });

    if (values.variants.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Agrega al menos una combinación",
        path: ["variants"],
      });
    }

    values.variants.forEach((variant, index) => {
      if (variant.optionValues.length !== values.variantOptions.length) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "La combinación no coincide con las opciones",
          path: ["variants", index, "optionValues"],
        });
      }

      if (
        !Number.isInteger(Number(variant.stock)) ||
        Number(variant.stock) < 0
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "El stock debe ser mayor o igual a 0",
          path: ["variants", index, "stock"],
        });
      }

      if (
        variant.lowStockThreshold?.trim() &&
        (!Number.isInteger(Number(variant.lowStockThreshold)) ||
          Number(variant.lowStockThreshold) < 0)
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "El límite debe ser un número entero mayor o igual a 0",
          path: ["variants", index, "lowStockThreshold"],
        });
      }

      if (
        variant.price &&
        (!Number.isFinite(Number(variant.price)) || Number(variant.price) < 0)
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "El precio debe ser mayor o igual a 0",
          path: ["variants", index, "price"],
        });
      }

      if (
        variant.unitCost?.trim() &&
        (!Number.isFinite(Number(variant.unitCost)) ||
          Number(variant.unitCost) < 0)
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "El costo debe ser mayor o igual a 0",
          path: ["variants", index, "unitCost"],
        });
      }
    });
  });

const MAX_IMAGE_SIZE_MB = 4;
const MAX_IMAGE_SIZE_BYTES = MAX_IMAGE_SIZE_MB * 1024 * 1024;
const MAX_IMAGE_COUNT = 10;

/** Returns a local YYYY-MM-DD string from a Date or passes through an existing YYYY-MM-DD string. */
function toLocalDateString(
  value: Date | string | null | undefined,
): string | null {
  if (value == null) return null;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value))
    return value;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** The value of a variant's photo select when it follows the cover. */
const VARIANT_USES_COVER = "__none__";

function formatBs(value: number): string {
  return `Bs${Number.isInteger(value) ? value : value.toFixed(2)}`;
}

type UploadingItem = {
  tempId: string;
  fileName: string;
  progress: number;
};

type ProductFormProps = {
  product?: BaseProductWithImages;
  collectionOptions?: CollectionOption[];
  initialCollectionIds?: number[];
  /** Product categories of both store sections; the form shows one section's. */
  productCategories?: ProductCategory[];
  /**
   * The content sections editor, which saves on its own and needs a product
   * that already exists. It sits under the description, where its sections
   * show in the store.
   */
  contentSections?: ReactNode;
};

type ProductFormValues = z.infer<typeof FormSchema>;
type VariantOptionFormValue = ProductFormValues["variantOptions"][number];
type VariantFormValue = ProductFormValues["variants"][number];

function createEmptyOption(): VariantOptionFormValue {
  return {
    name: "",
    selectorDisplay: "dropdown",
    values: [{ value: "" }],
  };
}

function createEmptyVariant(optionValues: string[]): VariantFormValue {
  return {
    optionValues,
    price: "",
    unitCost: "",
    stock: "0",
    lowStockThreshold: String(DEFAULT_LOW_STOCK_THRESHOLD),
    imageId: "__none__",
    isVisible: true,
  };
}

function normalizeKeyPart(value: string): string {
  return value.trim().toLowerCase();
}

function getCombinationKey(optionValues: string[]): string {
  return optionValues.map(normalizeKeyPart).join(VARIANT_KEY_SEPARATOR);
}

function getOptionCombinations(options: VariantOptionFormValue[]): string[][] {
  const normalizedValues = options.map((option) =>
    option.values
      .map((value) => value.value?.trim() ?? "")
      .filter((value) => value.length > 0),
  );

  if (
    normalizedValues.length === 0 ||
    normalizedValues.some((values) => values.length === 0)
  ) {
    return [];
  }

  return normalizedValues.reduce<string[][]>(
    (combinations, values) =>
      combinations.flatMap((combination) =>
        values.map((value) => [...combination, value]),
      ),
    [[]],
  );
}

function getVariantLabel(optionValues: string[]): string {
  return optionValues.join(" / ");
}

function buildProductFormValues(
  product: BaseProductWithImages | undefined,
  availableImages: ProductPhoto[],
): ProductFormValues {
  const variantOptions: VariantOptionFormValue[] =
    product?.options?.map((option) => ({
      id: option.id,
      name: option.name,
      selectorDisplay: option.selectorDisplay,
      values:
        option.values.map((value) => ({
          id: value.id,
          value: value.value,
        })) ?? [],
    })) ?? [];

  const variants: VariantFormValue[] =
    product?.variants?.map((variant) => {
      const optionValues = variantOptions.map((option) => {
        const selection = variant.selections.find(
          (entry) => entry.option.id === option.id,
        );
        return selection?.optionValue.value ?? "";
      });

      return {
        id: variant.id,
        optionValues,
        price: variant.price != null ? String(variant.price) : "",
        unitCost: variant.unitCost != null ? String(variant.unitCost) : "",
        stock: String(variant.stock),
        lowStockThreshold:
          variant.lowStockThreshold != null
            ? String(variant.lowStockThreshold)
            : "",
        rentalStock:
          variant.rentalStock != null ? String(variant.rentalStock) : "",
        imageId:
          availableImages.find((image) => image.url === variant.imageUrl)?.id !=
          null
            ? String(
                availableImages.find((image) => image.url === variant.imageUrl)
                  ?.id,
              )
            : "__none__",
        isVisible: variant.isVisible,
      };
    }) ?? [];

  return {
    name: product?.name ?? "",
    price: String(product?.price ?? 0),
    unitCost: product?.unitCost != null ? String(product.unitCost) : "",
    stock: String(product?.stock ?? 0),
    lowStockThreshold:
      product?.lowStockThreshold !== null
        ? String(product?.lowStockThreshold ?? DEFAULT_LOW_STOCK_THRESHOLD)
        : "",
    storeCategory: product?.storeCategory ?? "merch",
    productCategoryId:
      product?.productCategoryId != null
        ? String(product.productCategoryId)
        : NO_PRODUCT_CATEGORY,
    status: product?.status ?? "available",
    discount: product?.discount !== undefined ? String(product.discount) : "0",
    discountUnit: product?.discountUnit ?? "percentage",
    discountStartsAt: product?.discountStartsAt
      ? toStoreDateTimeLocal(new Date(product.discountStartsAt))
      : "",
    discountEndsAt: product?.discountEndsAt
      ? toStoreDateTimeLocal(new Date(product.discountEndsAt))
      : "",
    availableDate: toLocalDateString(product?.availableDate ?? null),
    isFeatured: product?.isFeatured ?? false,
    isNew: product?.isNew ?? true,
    isVisible: product?.isVisible ?? true,
    isPurchasable: product?.isPurchasable ?? true,
    isRentable: product?.isRentable ?? false,
    rentalPrice:
      product?.rentalPrice != null ? String(product.rentalPrice) : "",
    rentalStockMode: product?.rentalStockMode ?? "shared",
    rentalStock:
      product?.rentalStock != null ? String(product.rentalStock) : "",
    hasVariants: variants.length > 0,
    variantOptions,
    variants,
  };
}

export default function ProductForm({
  product,
  collectionOptions = [],
  initialCollectionIds = [],
  productCategories = [],
  contentSections,
}: ProductFormProps) {
  const [collectionIds, setCollectionIds] = useState(initialCollectionIds);
  const hasCollectionChanges =
    collectionIds.length !== initialCollectionIds.length ||
    collectionIds.some((id) => !initialCollectionIds.includes(id));
  const router = useRouter();
  const isEditing = !!product;

  const initialImages: ProductPhoto[] =
    product?.images
      .filter((img) => img.uploadStatus === "active")
      // Already in gallery order. Photos from before that order existed all
      // sit at 0, and there the cover was whichever one was marked as main.
      .sort(
        (a, b) =>
          a.sortOrder - b.sortOrder ||
          Number(b.isMain) - Number(a.isMain) ||
          a.id - b.id,
      )
      .map((img) => ({
        id: img.id,
        url: img.imageUrl,
        alt: img.description ?? "",
      })) ?? [];

  const [images, setImages] = useState<ProductPhoto[]>(initialImages);
  const [hasImageChanges, setHasImageChanges] = useState(false);

  const [uploadQueue, setUploadQueue] = useState<File[]>([]);
  const [currentlyUploading, setCurrentlyUploading] =
    useState<UploadingItem | null>(null);
  const [deletingIds, setDeletingIds] = useState<Set<number>>(new Set());

  const startUploadRef = useRef<
    ((files: File[]) => Promise<unknown> | void) | null
  >(null);

  const { startUpload } = useUploadThing("productImage", {
    onUploadProgress: (p) => {
      setCurrentlyUploading((prev) => (prev ? { ...prev, progress: p } : null));
    },
    onClientUploadComplete: (res) => {
      const serverData = res?.[0]?.serverData as
        | { imageUrl: string; imageId: number }
        | undefined;
      if (!serverData) return;
      const { imageUrl, imageId } = serverData;
      setImages((prev) => [...prev, { id: imageId, url: imageUrl, alt: "" }]);
      setHasImageChanges(true);
      setCurrentlyUploading(null);
    },
    onUploadError: (err) => {
      toast.error(`Error al subir imagen: ${err.message}`);
      setCurrentlyUploading(null);
    },
  });

  useEffect(() => {
    startUploadRef.current = startUpload;
  }, [startUpload]);

  // Process upload queue sequentially for per-file progress tracking
  useEffect(() => {
    if (currentlyUploading !== null || uploadQueue.length === 0) return;
    const [next, ...rest] = uploadQueue;
    setUploadQueue(rest);
    setCurrentlyUploading({
      tempId: crypto.randomUUID(),
      fileName: next.name,
      progress: 0,
    });
    startUploadRef.current?.([next]);
  }, [currentlyUploading, uploadQueue]);

  const form = useForm<z.infer<typeof FormSchema>>({
    resolver: zodResolver(FormSchema),
    defaultValues: buildProductFormValues(product, initialImages),
  });

  const status = form.watch("status");
  const storeCategory = form.watch("storeCategory");
  const sectionProductCategories = useMemo(
    () =>
      productCategories.filter(
        (category) => category.storeCategory === storeCategory,
      ),
    [productCategories, storeCategory],
  );
  // A category belongs to one store section, so moving the product to the
  // other section leaves it without one.
  useEffect(() => {
    const selected = form.getValues("productCategoryId");
    if (
      selected !== NO_PRODUCT_CATEGORY &&
      !sectionProductCategories.some(
        (category) => String(category.id) === selected,
      )
    ) {
      form.setValue("productCategoryId", NO_PRODUCT_CATEGORY, {
        shouldDirty: true,
      });
    }
  }, [form, sectionProductCategories]);
  const hasVariants = form.watch("hasVariants");
  const variantOptions = form.watch("variantOptions");
  const variants = form.watch("variants");
  const hasVisibleVariant = variants.some((variant) => variant.isVisible);
  const variantOptionSignature = useMemo(
    () =>
      JSON.stringify(
        variantOptions.map((option) => ({
          name: option.name,
          values: option.values.map((value) => value.value),
        })),
      ),
    [variantOptions],
  );

  useEffect(() => {
    if (!hasVariants) return;

    const currentOptions = form.getValues("variantOptions");
    if (currentOptions.length === 0) {
      form.setValue("variantOptions", [createEmptyOption()], {
        shouldDirty: true,
        shouldValidate: true,
      });
    }
  }, [form, hasVariants]);

  useEffect(() => {
    if (!hasVariants) return;

    const combinations = getOptionCombinations(
      form.getValues("variantOptions"),
    );
    const currentVariants = form.getValues("variants");
    const variantByKey = new Map(
      currentVariants.map((variant) => [
        getCombinationKey(variant.optionValues),
        variant,
      ]),
    );
    const nextVariants = combinations.map((optionValues) => {
      const existing = variantByKey.get(getCombinationKey(optionValues));
      return existing
        ? {
            ...existing,
            optionValues,
          }
        : createEmptyVariant(optionValues);
    });

    const currentKey = currentVariants
      .map((variant) => getCombinationKey(variant.optionValues))
      .join("|");
    const nextKey = nextVariants
      .map((variant) => getCombinationKey(variant.optionValues))
      .join("|");

    if (currentKey !== nextKey) {
      form.setValue("variants", nextVariants, {
        shouldDirty: true,
        shouldValidate: true,
      });
    }
  }, [form, hasVariants, variantOptionSignature]);

  function setVariantOptions(nextOptions: VariantOptionFormValue[]) {
    form.setValue("variantOptions", nextOptions, {
      shouldDirty: true,
      shouldValidate: true,
    });
  }

  function updateVariantOption(
    index: number,
    updater: (option: VariantOptionFormValue) => VariantOptionFormValue,
  ) {
    const nextOptions = [...form.getValues("variantOptions")];
    const current = nextOptions[index];
    if (!current) return;
    nextOptions[index] = updater(current);
    setVariantOptions(nextOptions);
  }

  function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;

    const availableSlots =
      MAX_IMAGE_COUNT -
      images.length -
      (currentlyUploading ? 1 : 0) -
      uploadQueue.length;

    const validFiles: File[] = [];
    const oversizedNames: string[] = [];

    for (const file of files.slice(0, availableSlots)) {
      if (file.size > MAX_IMAGE_SIZE_BYTES) {
        oversizedNames.push(file.name);
      } else {
        validFiles.push(file);
      }
    }

    if (oversizedNames.length > 0) {
      toast.error(
        `${oversizedNames.length === 1 ? "La imagen" : "Las imágenes"} ${oversizedNames.join(", ")} ${oversizedNames.length === 1 ? "supera" : "superan"} el límite de ${MAX_IMAGE_SIZE_MB}MB.`,
      );
    }

    e.target.value = "";
    if (validFiles.length === 0) return;

    setUploadQueue((prev) => [...prev, ...validFiles]);
  }

  async function handleDelete(imageId: number) {
    setDeletingIds((prev) => new Set(prev).add(imageId));
    try {
      const res = await deleteProductImage(imageId);
      if (res.success) {
        setImages((prev) => prev.filter((img) => img.id !== imageId));
        // Saving is what names the next photo as the cover.
        setHasImageChanges(true);
      } else {
        toast.error(res.message);
      }
    } catch (error) {
      toastActionError(error, "No se pudo eliminar la imagen.");
    } finally {
      setDeletingIds((prev) => {
        const s = new Set(prev);
        s.delete(imageId);
        return s;
      });
    }
  }

  // The editor's document once it has been touched. Until then the stored
  // description is left alone, so opening and saving a product written in the
  // old textarea does not rewrite it.
  const [descriptionDoc, setDescriptionDoc] = useState<unknown[] | undefined>(
    undefined,
  );
  const initialDescriptionDoc = useMemo(
    () =>
      Array.isArray(product?.descriptionJson) &&
      product.descriptionJson.length > 0
        ? (product.descriptionJson as unknown[])
        : plainTextToDescriptionBlocks(product?.description),
    [product?.descriptionJson, product?.description],
  );
  const descriptionLength = useMemo(
    () =>
      descriptionBlocksToPlainText(descriptionDoc ?? initialDescriptionDoc)
        .length,
    [descriptionDoc, initialDescriptionDoc],
  );
  const descriptionTooLong = descriptionLength > MAX_PRODUCT_DESCRIPTION_LENGTH;

  const hasUnsavedChanges =
    form.formState.isDirty ||
    hasImageChanges ||
    hasCollectionChanges ||
    descriptionDoc !== undefined;
  const isUploading = currentlyUploading !== null || uploadQueue.length > 0;

  // Closing or reloading the tab with unsaved changes asks first.
  const isSubmitted = form.formState.isSubmitSuccessful;
  useEffect(() => {
    if (!hasUnsavedChanges || isSubmitted) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasUnsavedChanges, isSubmitted]);

  const action = form.handleSubmit(async (data) => {
    if (descriptionTooLong) {
      toast.error(
        `La descripción no puede superar los ${MAX_PRODUCT_DESCRIPTION_LENGTH} caracteres.`,
      );
      return;
    }
    // In gallery order: the server takes the first one as the cover.
    const imagePayloads = images.map((img) => ({ id: img.id, alt: img.alt }));

    const imageUrlById = new Map(
      images.map((img) => [String(img.id), img.url]),
    );
    const normalizedVariants = data.hasVariants
      ? data.variants.map((variant, index) => ({
          id: variant.id,
          optionValues: variant.optionValues.map((value) => value.trim()),
          price: variant.price?.trim() ? Number(variant.price) : null,
          unitCost: variant.unitCost?.trim() ? Number(variant.unitCost) : null,
          stock: Number(variant.stock),
          lowStockThreshold: variant.lowStockThreshold?.trim()
            ? Number(variant.lowStockThreshold)
            : null,
          rentalStock:
            data.isRentable &&
            data.rentalStockMode === "separate" &&
            variant.rentalStock?.trim()
              ? Number(variant.rentalStock)
              : null,
          imageUrl: variant.imageId
            ? (imageUrlById.get(variant.imageId) ?? null)
            : null,
          isVisible: variant.isVisible,
          sortOrder: index,
        }))
      : [];
    const normalizedVariantOptions = data.hasVariants
      ? data.variantOptions.map((option, optionIndex) => ({
          id: option.id,
          name: option.name?.trim() ?? "",
          selectorDisplay: option.selectorDisplay,
          sortOrder: optionIndex,
          values: option.values.map((value, valueIndex) => ({
            id: value.id,
            value: value.value?.trim() ?? "",
            sortOrder: valueIndex,
          })),
        }))
      : [];

    const payload = {
      name: data.name.trim(),
      ...(descriptionDoc !== undefined
        ? { descriptionJson: descriptionDoc }
        : isEditing
          ? {}
          : { descriptionJson: [] }),
      price: Number(data.price),
      unitCost: data.unitCost?.trim() ? Number(data.unitCost) : null,
      stock: data.hasVariants ? 0 : Number(data.stock),
      lowStockThreshold: data.lowStockThreshold?.trim()
        ? Number(data.lowStockThreshold)
        : null,
      storeCategory: data.storeCategory,
      productCategoryId: sectionProductCategories.some(
        (category) => String(category.id) === data.productCategoryId,
      )
        ? Number(data.productCategoryId)
        : null,
      collectionIds: data.storeCategory === "merch" ? collectionIds : [],
      status: data.status,
      discount: data.discount?.trim() ? Number(data.discount) : 0,
      discountUnit: data.discountUnit,
      // Sent as typed; the server reads them as Bolivia time.
      discountStartsAt: data.discountStartsAt || null,
      discountEndsAt: data.discountEndsAt || null,
      availableDate:
        data.status === "presale" && data.availableDate
          ? data.availableDate
          : null,
      isFeatured: data.isFeatured,
      isNew: data.isNew,
      isVisible: data.isVisible,
      isPurchasable: data.isPurchasable,
      isRentable: data.isRentable,
      rentalPrice: data.rentalPrice?.trim() ? Number(data.rentalPrice) : null,
      rentalStockMode: data.rentalStockMode,
      rentalStock:
        data.isRentable &&
        data.rentalStockMode === "separate" &&
        !data.hasVariants &&
        data.rentalStock?.trim()
          ? Number(data.rentalStock)
          : null,
      imagePayloads,
      variantOptions: normalizedVariantOptions,
      variants: normalizedVariants,
    };

    const res = isEditing
      ? await updateProduct(product.id, payload)
      : await createProduct(payload);

    if (res.success) {
      toast.success(res.message);
      if (isEditing) {
        router.push("/dashboard/store/products");
      } else if ("productId" in res && res.productId != null) {
        router.push(`/dashboard/store/products/${res.productId}/edit`);
      } else {
        router.push("/dashboard/store/products");
      }
    } else {
      toast.error(res.message);
    }
  });

  const isVisible = form.watch("isVisible");
  const isRentable = form.watch("isRentable");
  const separateRentalStock =
    isRentable && form.watch("rentalStockMode") === "separate";
  const watchedName = form.watch("name");
  const basePrice = Number(form.watch("price"));
  const unitCostInput = form.watch("unitCost")?.trim() ?? "";
  const discountedPrice = priceWithDiscount(
    basePrice,
    Number(form.watch("discount") || 0),
    form.watch("discountUnit"),
  );
  const sellingPrice = discountedPrice ?? basePrice;
  const unitCost = unitCostInput ? Number(unitCostInput) : null;
  const profit =
    unitCost != null && Number.isFinite(unitCost) && sellingPrice > 0
      ? sellingPrice - unitCost
      : null;
  const variantStockTotal = variants.reduce(
    (sum, variant) => sum + (Number(variant.stock) || 0),
    0,
  );
  const cover = images[0] ?? null;
  const storeHref =
    isEditing && product.isVisible ? `/store/products/${product.slug}` : null;

  const saveButton = (className?: string) => (
    <SubmitButton
      className={className}
      disabled={
        form.formState.isSubmitting ||
        isUploading ||
        descriptionTooLong ||
        !hasUnsavedChanges
      }
      loading={form.formState.isSubmitting}
      loadingLabel="Guardando..."
    >
      {isEditing ? "Guardar cambios" : "Crear producto"}
    </SubmitButton>
  );
  const leaveButton = (className?: string) => (
    <Button
      type="button"
      variant="outline"
      className={className}
      onClick={() => router.push("/dashboard/store/products")}
    >
      {hasUnsavedChanges ? "Descartar" : "Volver"}
    </Button>
  );

  return (
    <Form {...form}>
      <form onSubmit={action} className="flex flex-col gap-4 pb-24 md:pb-0">
        {/* What state the product is in and the way out, before any field. */}
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 md:sticky md:top-[5.5rem] md:z-20 md:-mx-2 md:rounded-b-lg md:bg-background/95 md:px-2 md:py-2 md:backdrop-blur">
          <Badge variant={isVisible ? "green" : "amber"}>
            {isVisible ? "Visible en la tienda" : "Borrador"}
          </Badge>
          {hasUnsavedChanges && !form.formState.isSubmitting && (
            <span className="text-sm text-muted-foreground">
              Cambios sin guardar
            </span>
          )}
          <div className="ml-auto flex min-w-0 items-center">
            {storeHref && (
              <Link
                href={storeHref}
                target="_blank"
                rel="noreferrer"
                className={buttonVariants({ variant: "ghost", size: "sm" })}
              >
                Ver en tienda
                <ExternalLinkIcon className="ml-1.5 size-3.5" aria-hidden />
              </Link>
            )}
          </div>
          {/* One pair of buttons: a bar in reach of the thumb on a phone,
              and the end of this row on wider screens. */}
          <div className="fixed bottom-app-chrome left-0 right-0 z-30 flex items-center gap-2 border-t bg-background p-4 md:static md:z-auto md:border-0 md:bg-transparent md:p-0">
            {leaveButton("flex-1 md:flex-none")}
            {saveButton("flex-1 md:w-auto md:flex-none")}
          </div>
        </div>

        <div className="grid items-start gap-4 lg:grid-cols-3">
          <div className="flex min-w-0 flex-col gap-4 lg:col-span-2">
            <ProductPhotosCard
              photos={images}
              maxCount={MAX_IMAGE_COUNT}
              maxSizeMb={MAX_IMAGE_SIZE_MB}
              uploadingName={currentlyUploading?.fileName ?? null}
              uploadingProgress={currentlyUploading?.progress ?? 0}
              queuedNames={uploadQueue.map((file) => file.name)}
              deletingIds={deletingIds}
              onReorder={(next) => {
                setImages(next);
                setHasImageChanges(true);
              }}
              onAltChange={(id, alt) => {
                setImages((prev) =>
                  prev.map((img) => (img.id === id ? { ...img, alt } : img)),
                );
                setHasImageChanges(true);
              }}
              onDelete={handleDelete}
              onFilesSelected={handleFileSelect}
            />

            <FormCard title="Información">
              <TextInput
                label="Nombre"
                name="name"
                placeholder="Nombre del producto"
              />
              <div className="grid min-w-0 gap-2">
                <div className="flex items-baseline justify-between gap-3">
                  <Label id="product-description-label">Descripción</Label>
                  <span
                    className={cn(
                      "text-xs tabular-nums text-muted-foreground",
                      descriptionTooLong && "font-medium text-destructive",
                    )}
                  >
                    {descriptionLength} / {MAX_PRODUCT_DESCRIPTION_LENGTH}
                  </span>
                </div>
                <div
                  role="group"
                  aria-labelledby="product-description-label"
                  className="min-w-0"
                >
                  <RichTextEditor
                    variant="compact"
                    formatting="basic"
                    initialContent={initialDescriptionDoc}
                    placeholder="Contá qué es, qué incluye y para quién es"
                    className="min-h-[160px]"
                    onChange={(json) =>
                      setDescriptionDoc(Array.isArray(json) ? json : [])
                    }
                  />
                </div>
                <p className="text-xs text-muted-foreground break-words">
                  Seleccioná texto para ponerlo en negrita, cursiva o enlace.
                  Empezá una línea con «- » para una lista, «1. » para una
                  numerada o «## » para un título. Se ve igual en la tienda.
                </p>
                {descriptionTooLong && (
                  <p className="text-sm font-medium text-destructive">
                    La descripción supera los {MAX_PRODUCT_DESCRIPTION_LENGTH}{" "}
                    caracteres.
                  </p>
                )}
              </div>
            </FormCard>

            {contentSections ?? (
              <FormCard
                title="Secciones desplegables"
                description="Medidas, cuidados, entregas: lo que no todos necesitan leer. Vas a poder agregarlas después de crear el producto."
              />
            )}

            <FormCard title="Precio">
              <div className="grid items-start gap-4 sm:grid-cols-2">
                <TextInput
                  label="Precio base (Bs)"
                  name="price"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step={0.01}
                />
                <TextInput
                  label="Costo unitario (Bs)"
                  name="unitCost"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step={0.01}
                  placeholder="Opcional"
                  description="Solo lo ve el equipo."
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <TextInput
                  label="Descuento"
                  name="discount"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step={0.01}
                />
                <SelectInput
                  formControl={form.control}
                  label="Tipo de descuento"
                  name="discountUnit"
                  options={[
                    { value: "percentage", label: "Porcentaje (%)" },
                    { value: "amount", label: "Monto fijo (Bs)" },
                  ]}
                />
              </div>
              {(discountedPrice != null || profit != null) && (
                <dl className="flex flex-wrap gap-x-8 gap-y-3 rounded-lg bg-muted/50 p-3 text-sm">
                  {discountedPrice != null && (
                    <div className="min-w-0">
                      <dt className="text-xs text-muted-foreground">
                        Precio con descuento
                      </dt>
                      <dd className="font-semibold">
                        {formatBs(discountedPrice)}{" "}
                        <span className="font-normal text-muted-foreground line-through">
                          {formatBs(basePrice)}
                        </span>
                      </dd>
                    </div>
                  )}
                  {profit != null && (
                    <div className="min-w-0">
                      <dt className="text-xs text-muted-foreground">
                        Ganancia por unidad
                        {discountedPrice != null ? " con descuento" : ""}
                      </dt>
                      <dd
                        className={cn(
                          "font-semibold",
                          profit < 0 && "text-destructive",
                        )}
                      >
                        {formatBs(Math.round(profit * 100) / 100)}{" "}
                        <span className="font-normal text-muted-foreground">
                          · margen {Math.round((profit / sellingPrice) * 100)}%
                        </span>
                      </dd>
                    </div>
                  )}
                </dl>
              )}

              <fieldset className="grid min-w-0 gap-3 border-t pt-4">
                <legend className="float-left text-sm font-medium">
                  Vigencia del descuento
                </legend>
                <p className="clear-both text-xs text-muted-foreground break-words">
                  Opcional. Sin fechas, el descuento vale hasta que lo quités.
                  Las horas son de Bolivia (UTC-4) y el descuento se corta justo
                  a la hora de fin: para que valga todo el domingo, poné el
                  lunes a las 00:00.
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextInput
                    label="Empieza"
                    name="discountStartsAt"
                    type="datetime-local"
                  />
                  <TextInput
                    label="Termina"
                    name="discountEndsAt"
                    type="datetime-local"
                  />
                </div>
              </fieldset>
            </FormCard>

            <FormCard
              title="Inventario y variantes"
              aside={
                hasVariants && variants.length > 0
                  ? `${variantStockTotal} ${variantStockTotal === 1 ? "unidad" : "unidades"} en total`
                  : undefined
              }
            >
              {!hasVariants && (
                <div className="grid items-start gap-4 sm:grid-cols-2">
                  <TextInput
                    label="Stock"
                    name="stock"
                    type="number"
                    inputMode="numeric"
                    min={0}
                  />
                  <TextInput
                    label="Avisar cuando queden"
                    name="lowStockThreshold"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    step={1}
                    placeholder="Sin alerta"
                    description="Vacío, no avisa de stock bajo."
                  />
                </div>
              )}

              <div className="flex items-center gap-3">
                <Switch
                  id="hasVariants"
                  checked={hasVariants}
                  onCheckedChange={(value) => {
                    if (!value) {
                      form.setValue("stock", String(variantStockTotal), {
                        shouldDirty: true,
                        shouldValidate: true,
                      });
                    }

                    form.setValue("hasVariants", value, {
                      shouldDirty: true,
                      shouldValidate: true,
                    });
                  }}
                />
                <Label htmlFor="hasVariants" className="cursor-pointer">
                  Este producto tiene variantes
                </Label>
              </div>

              {hasVariants && (
                <div className="flex flex-col gap-4">
                  <div className="flex flex-col gap-3">
                    {variantOptions.map((option, optionIndex) => (
                      <div
                        key={option.id ?? optionIndex}
                        className="min-w-0 rounded-lg border p-3 sm:p-4"
                      >
                        <div className="mb-3 flex items-center justify-between gap-3">
                          <p className="text-sm font-medium">
                            Opción {optionIndex + 1}
                          </p>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:text-destructive"
                            onClick={() =>
                              setVariantOptions(
                                variantOptions.filter(
                                  (_, index) => index !== optionIndex,
                                ),
                              )
                            }
                            disabled={variantOptions.length === 1}
                            aria-label={`Eliminar opción ${optionIndex + 1}`}
                          >
                            <Trash2Icon className="h-4 w-4" />
                          </Button>
                        </div>

                        <div className="grid gap-4 sm:grid-cols-2">
                          <TextInput
                            label="Nombre"
                            name={`variantOptions.${optionIndex}.name`}
                            placeholder="Ej: Color"
                          />
                          <SelectInput
                            formControl={form.control}
                            label="Selector en tienda"
                            name={`variantOptions.${optionIndex}.selectorDisplay`}
                            options={[
                              { value: "dropdown", label: "Lista desplegable" },
                              { value: "button", label: "Botones" },
                              { value: "image", label: "Imágenes" },
                            ]}
                          />
                        </div>

                        <div className="mt-4 flex flex-col gap-2">
                          <Label>Valores</Label>
                          <div className="grid gap-2 sm:grid-cols-2">
                            {option.values.map((_, valueIndex) => (
                              <div
                                key={valueIndex}
                                className="flex min-w-0 items-start gap-1"
                              >
                                <TextInput
                                  name={`variantOptions.${optionIndex}.values.${valueIndex}.value`}
                                  placeholder="Ej: Azul"
                                  aria-label={`Valor ${valueIndex + 1}`}
                                />
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="shrink-0 text-muted-foreground hover:text-destructive"
                                  onClick={() =>
                                    updateVariantOption(
                                      optionIndex,
                                      (current) => ({
                                        ...current,
                                        values: current.values.filter(
                                          (_, index) => index !== valueIndex,
                                        ),
                                      }),
                                    )
                                  }
                                  disabled={option.values.length === 1}
                                  aria-label={`Eliminar valor ${valueIndex + 1}`}
                                >
                                  <Trash2Icon className="h-4 w-4" />
                                </Button>
                              </div>
                            ))}
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="w-fit"
                            onClick={() =>
                              updateVariantOption(optionIndex, (current) => ({
                                ...current,
                                values: [...current.values, { value: "" }],
                              }))
                            }
                          >
                            <PlusIcon className="mr-1.5 h-4 w-4" />
                            Agregar valor
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-fit"
                    onClick={() =>
                      setVariantOptions([
                        ...variantOptions,
                        createEmptyOption(),
                      ])
                    }
                  >
                    <PlusIcon className="mr-1.5 h-4 w-4" />
                    Agregar opción
                  </Button>

                  {variants.length > 0 && !hasVisibleVariant && (
                    <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                      Ninguna variante está visible para compradores.
                    </p>
                  )}

                  {variants.length > 0 && (
                    <div className="flex min-w-0 flex-col gap-2">
                      <div>
                        <p className="text-sm font-medium">Variantes</p>
                        <p className="text-xs text-muted-foreground break-words">
                          Precio y costo vacíos usan los del producto. Aviso
                          vacío, sin alerta de stock bajo. Tocá la miniatura
                          para elegir la foto de cada variante.
                        </p>
                      </div>

                      <ul className="divide-y rounded-lg border">
                        {variants.map((variant, index) => (
                          <li
                            key={getCombinationKey(variant.optionValues)}
                            className="flex min-w-0 flex-col gap-3 p-3"
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <VariantPhotoSelect
                                name={`variants.${index}.imageId`}
                                photos={images}
                                label={getVariantLabel(variant.optionValues)}
                              />
                              <p className="min-w-0 flex-1 break-words text-sm font-medium">
                                {getVariantLabel(variant.optionValues)}
                              </p>
                              <div className="flex shrink-0 items-center gap-2">
                                <Label
                                  htmlFor={`variants.${index}.isVisible`}
                                  className="cursor-pointer text-xs font-normal text-muted-foreground"
                                >
                                  Visible
                                </Label>
                                <Switch
                                  id={`variants.${index}.isVisible`}
                                  checked={variant.isVisible}
                                  onCheckedChange={(value) =>
                                    form.setValue(
                                      `variants.${index}.isVisible`,
                                      value,
                                      {
                                        shouldDirty: true,
                                        shouldValidate: true,
                                      },
                                    )
                                  }
                                />
                              </div>
                            </div>
                            <div
                              className={cn(
                                "grid grid-cols-2 gap-2",
                                separateRentalStock
                                  ? "sm:grid-cols-5"
                                  : "sm:grid-cols-4",
                              )}
                            >
                              <VariantNumberField
                                name={`variants.${index}.price`}
                                label="Precio (Bs)"
                                placeholder="Base"
                                decimal
                              />
                              <VariantNumberField
                                name={`variants.${index}.unitCost`}
                                label="Costo (Bs)"
                                placeholder="Base"
                                decimal
                              />
                              <VariantNumberField
                                name={`variants.${index}.stock`}
                                label="Stock"
                              />
                              <VariantNumberField
                                name={`variants.${index}.lowStockThreshold`}
                                label="Avisar en"
                                placeholder="Sin alerta"
                              />
                              {separateRentalStock && (
                                <VariantNumberField
                                  name={`variants.${index}.rentalStock`}
                                  label="Stock alquiler"
                                />
                              )}
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </FormCard>

            <FormCard
              title="Alquiler"
              description="Para productos que también, o solo, se alquilan."
            >
              <FormField
                control={form.control}
                name="isPurchasable"
                render={({ field }) => (
                  <FormItem>
                    <div className="flex items-center gap-3">
                      <FormControl>
                        <Switch
                          id="isPurchasable"
                          checked={field.value}
                          onCheckedChange={(value) =>
                            form.setValue("isPurchasable", value, {
                              shouldDirty: true,
                              shouldValidate: true,
                            })
                          }
                        />
                      </FormControl>
                      <Label htmlFor="isPurchasable" className="cursor-pointer">
                        Disponible para compra
                      </Label>
                    </div>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="isRentable"
                render={({ field }) => (
                  <FormItem>
                    <div className="flex items-center gap-3">
                      <FormControl>
                        <Switch
                          id="isRentable"
                          checked={field.value}
                          onCheckedChange={(value) =>
                            form.setValue("isRentable", value, {
                              shouldDirty: true,
                              shouldValidate: true,
                            })
                          }
                        />
                      </FormControl>
                      <Label htmlFor="isRentable" className="cursor-pointer">
                        Disponible para alquiler
                      </Label>
                    </div>
                    <FormMessage />
                  </FormItem>
                )}
              />
              {isRentable && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextInput
                    label="Precio de alquiler (Bs)"
                    name="rentalPrice"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step={0.01}
                  />
                  <SelectInput
                    formControl={form.control}
                    label="Stock de alquiler"
                    name="rentalStockMode"
                    options={[
                      { value: "shared", label: "Compartido con ventas" },
                      { value: "separate", label: "Stock separado" },
                    ]}
                  />
                  {separateRentalStock && !hasVariants && (
                    <TextInput
                      label="Unidades para alquiler"
                      name="rentalStock"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      step={1}
                    />
                  )}
                </div>
              )}
            </FormCard>
          </div>

          {/* Publishing and organisation metadata, the way Shopify and Wix
              rail them beside the editor rather than below it. */}
          <aside className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-40">
            <FormCard title="Estado">
              <SelectInput
                formControl={form.control}
                label="Venta"
                name="status"
                options={[
                  { value: "available", label: "Disponible" },
                  { value: "presale", label: "Preventa" },
                  { value: "sale", label: "En oferta" },
                ]}
              />
              {status === "presale" && (
                <DateInput
                  formControl={form.control}
                  label="Fecha de disponibilidad"
                  name="availableDate"
                />
              )}
              <div className="grid gap-1.5">
                <div className="flex items-center justify-between gap-3">
                  <Label htmlFor="isVisible" className="cursor-pointer">
                    Visible en la tienda
                  </Label>
                  <Switch
                    id="isVisible"
                    checked={isVisible}
                    onCheckedChange={(v) =>
                      form.setValue("isVisible", v, {
                        shouldDirty: true,
                        shouldValidate: true,
                      })
                    }
                  />
                </div>
                <p className="text-xs text-muted-foreground break-words">
                  Apagalo para guardar el producto como borrador mientras lo
                  terminás.
                </p>
              </div>
            </FormCard>

            <FormCard title="Así se ve en el catálogo">
              <div className="mx-auto w-full max-w-56 overflow-hidden rounded-lg border">
                <div className="relative aspect-square bg-muted">
                  {cover ? (
                    <Image
                      src={cover.url}
                      alt=""
                      fill
                      sizes="224px"
                      className="object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center p-3 text-center text-xs text-muted-foreground">
                      Sin foto de portada
                    </div>
                  )}
                  <div className="absolute left-2 top-2 flex flex-wrap gap-1">
                    {form.watch("isNew") && <Badge>Nuevo</Badge>}
                    {discountedPrice != null && (
                      <Badge variant="red">Oferta</Badge>
                    )}
                  </div>
                </div>
                <div className="grid gap-0.5 p-3">
                  <p className="break-words text-sm font-medium">
                    {watchedName.trim() || "Nombre del producto"}
                  </p>
                  <p className="text-sm">
                    <span className="font-semibold">
                      {formatBs(
                        Number.isFinite(sellingPrice) ? sellingPrice : 0,
                      )}
                    </span>
                    {discountedPrice != null && (
                      <span className="ml-1.5 text-xs text-muted-foreground line-through">
                        {formatBs(basePrice)}
                      </span>
                    )}
                  </p>
                </div>
              </div>
              <p className="text-xs text-muted-foreground break-words">
                Una referencia: la portada es la primera foto, y cambia apenas
                reordenás.
              </p>
            </FormCard>

            <FormCard title="Organización">
              <SelectInput
                formControl={form.control}
                label="Sección de la tienda"
                name="storeCategory"
                options={[
                  { value: "merch", label: "Merch" },
                  { value: "supplies", label: "Mercadito de Insumos" },
                ]}
              />
              <div className="grid min-w-0 gap-2">
                <SelectInput
                  formControl={form.control}
                  label="Categoría"
                  name="productCategoryId"
                  disabled={sectionProductCategories.length === 0}
                  options={[
                    { value: NO_PRODUCT_CATEGORY, label: "Sin categoría" },
                    ...sectionProductCategories.map((category) => ({
                      value: String(category.id),
                      label: category.name,
                    })),
                  ]}
                />
                {sectionProductCategories.length === 0 && (
                  <p className="text-xs text-muted-foreground break-words">
                    Todavía no hay categorías de producto en esta sección de la
                    tienda.
                  </p>
                )}
              </div>
              {storeCategory === "merch" && (
                <fieldset className="min-w-0 space-y-2">
                  <legend className="text-sm font-medium">Colecciones</legend>
                  <div className="max-h-48 space-y-1 overflow-y-auto">
                    {collectionOptions.map((collection) => (
                      <div
                        key={collection.id}
                        className="flex min-w-0 items-start gap-2 py-1 text-sm"
                      >
                        <Checkbox
                          id={`product-collection-${collection.id}`}
                          className="mt-0.5"
                          checked={collectionIds.includes(collection.id)}
                          onCheckedChange={(checked) =>
                            setCollectionIds((ids) =>
                              checked === true
                                ? [...ids, collection.id]
                                : ids.filter((id) => id !== collection.id),
                            )
                          }
                        />
                        <Label
                          htmlFor={`product-collection-${collection.id}`}
                          className="min-w-0 cursor-pointer break-words font-normal leading-snug"
                        >
                          {collection.name}
                        </Label>
                      </div>
                    ))}
                  </div>
                  {collectionOptions.length === 0 && (
                    <p className="text-xs text-muted-foreground break-words">
                      Creá una colección en Tienda → Colecciones.
                    </p>
                  )}
                </fieldset>
              )}
              <fieldset className="min-w-0 space-y-2 border-t pt-4">
                <legend className="float-left text-sm font-medium">
                  Etiquetas del catálogo
                </legend>
                <div className="clear-both flex items-center gap-2 pt-1 text-sm">
                  <Checkbox
                    id="isNew"
                    checked={form.watch("isNew")}
                    onCheckedChange={(checked) =>
                      form.setValue("isNew", checked === true, {
                        shouldDirty: true,
                        shouldValidate: true,
                      })
                    }
                  />
                  <Label htmlFor="isNew" className="cursor-pointer font-normal">
                    Nuevo
                  </Label>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <Checkbox
                    id="isFeatured"
                    checked={form.watch("isFeatured")}
                    onCheckedChange={(checked) =>
                      form.setValue("isFeatured", checked === true, {
                        shouldDirty: true,
                        shouldValidate: true,
                      })
                    }
                  />
                  <Label
                    htmlFor="isFeatured"
                    className="cursor-pointer font-normal"
                  >
                    Destacado
                  </Label>
                </div>
              </fieldset>
            </FormCard>
          </aside>
        </div>
      </form>
    </Form>
  );
}

function FormCard({
  title,
  description,
  aside,
  children,
}: {
  title: string;
  description?: string;
  /** A short figure beside the title, like a total. */
  aside?: string;
  children?: ReactNode;
}) {
  return (
    <section className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 sm:p-6">
      <div className="grid min-w-0 gap-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h3 className="text-base font-semibold">{title}</h3>
          {aside && <p className="text-xs text-muted-foreground">{aside}</p>}
        </div>
        {description && (
          <p className="text-sm text-muted-foreground break-words">
            {description}
          </p>
        )}
      </div>
      {children}
    </section>
  );
}

/** A variant row's number: a small label over a short input. */
function VariantNumberField({
  name,
  label,
  placeholder,
  decimal = false,
}: {
  name: string;
  label: string;
  placeholder?: string;
  decimal?: boolean;
}) {
  return (
    <FormField
      name={name}
      render={({ field }) => (
        <FormItem className="grid min-w-0 gap-1">
          <FormLabel className="text-xs font-normal text-muted-foreground">
            {label}
          </FormLabel>
          <FormControl>
            <Input
              {...field}
              value={field.value ?? ""}
              type="number"
              inputMode={decimal ? "decimal" : "numeric"}
              min={0}
              step={decimal ? 0.01 : 1}
              placeholder={placeholder}
              className="h-9"
            />
          </FormControl>
          <FormMessage className="text-xs" />
        </FormItem>
      )}
    />
  );
}

/** The variant's photo, picked from the product's gallery by its thumbnail. */
function VariantPhotoSelect({
  name,
  photos,
  label,
}: {
  name: string;
  photos: ProductPhoto[];
  label: string;
}) {
  const cover = photos[0] ?? null;

  function thumbnail(photo: ProductPhoto | null, className: string) {
    return (
      <span
        className={cn(
          "relative shrink-0 overflow-hidden rounded border bg-muted",
          className,
        )}
      >
        {photo && (
          <Image
            src={photo.url}
            alt=""
            fill
            sizes="40px"
            className="object-cover"
          />
        )}
      </span>
    );
  }

  return (
    <FormField
      name={name}
      render={({ field }) => {
        const selected =
          photos.find((photo) => String(photo.id) === field.value) ?? null;
        return (
          <FormItem className="shrink-0">
            <Select
              value={selected ? field.value : VARIANT_USES_COVER}
              onValueChange={field.onChange}
            >
              <FormControl>
                <SelectTrigger
                  className="h-11 w-auto gap-1 px-1.5"
                  aria-label={`Foto de ${label}`}
                >
                  {thumbnail(selected ?? cover, "size-8")}
                </SelectTrigger>
              </FormControl>
              <SelectContent>
                <SelectItem value={VARIANT_USES_COVER}>
                  <div className="flex items-center gap-2">
                    {thumbnail(cover, "size-9")}
                    <span>Usar la portada</span>
                  </div>
                </SelectItem>
                {photos.map((photo, index) => (
                  <SelectItem key={photo.id} value={String(photo.id)}>
                    <div className="flex items-center gap-2">
                      {thumbnail(photo, "size-9")}
                      <span>
                        {index === 0 ? "Foto 1 (portada)" : `Foto ${index + 1}`}
                      </span>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FormMessage />
          </FormItem>
        );
      }}
    />
  );
}
