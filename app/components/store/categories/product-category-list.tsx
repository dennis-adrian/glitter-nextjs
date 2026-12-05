"use client";

import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/app/components/ui/badge";
import { Button } from "@/app/components/ui/button";
import { toastActionError } from "@/app/lib/errors/action-error";
import { reorderProductCategories } from "@/app/lib/product_categories/actions";
import type { ProductCategoryWithCount } from "@/app/lib/product_categories/definitions";
import type { StoreCategory } from "@/app/lib/store/category";

function productsLabel(count: number) {
  if (count === 0) return "Sin productos";
  return count === 1 ? "1 producto" : `${count} productos`;
}

/** One store section's categories, in storefront order, with their moves. */
export default function ProductCategoryList({
  storeCategory,
  categories: initial,
}: {
  storeCategory: StoreCategory;
  categories: ProductCategoryWithCount[];
}) {
  const router = useRouter();
  const [categories, setCategories] = useState(initial);
  const [pending, setPending] = useState(false);

  async function move(index: number, by: -1 | 1) {
    const target = index + by;
    if (pending || target < 0 || target >= categories.length) return;
    const previous = categories;
    const next = [...categories];
    [next[index], next[target]] = [next[target], next[index]];
    setCategories(next);
    setPending(true);
    try {
      const result = await reorderProductCategories({
        storeCategory,
        orderedIds: next.map((category) => category.id),
      });
      if (!result.success) {
        setCategories(previous);
        toast.error(result.message);
        return;
      }
      router.refresh();
    } catch (error) {
      setCategories(previous);
      toastActionError(error, "No se pudo guardar el orden.");
    } finally {
      setPending(false);
    }
  }

  return (
    <ol className="divide-y rounded-xl border bg-card">
      {categories.map((category, index) => (
        <li
          key={category.id}
          className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4"
        >
          <div className="min-w-0 flex-1 basis-48">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="min-w-0 wrap-anywhere font-medium">
                {category.name}
              </h3>
              {category.isVisible ? null : (
                <Badge variant="outline">Oculta</Badge>
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              {productsLabel(category.productCount)}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={pending || index === 0}
              aria-label={`Subir ${category.name}`}
              onClick={() => move(index, -1)}
            >
              <ArrowUpIcon className="size-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={pending || index === categories.length - 1}
              aria-label={`Bajar ${category.name}`}
              onClick={() => move(index, 1)}
            >
              <ArrowDownIcon className="size-4" aria-hidden="true" />
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link
                href={`/dashboard/store/categories/${category.id}/edit`}
                aria-label={`Editar ${category.name}`}
              >
                Editar
              </Link>
            </Button>
          </div>
        </li>
      ))}
    </ol>
  );
}
