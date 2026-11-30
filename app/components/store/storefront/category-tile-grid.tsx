import Image from "next/image";
import Link from "next/link";
import { Shapes } from "lucide-react";

import {
  productCountLabel,
  storeCategoryPath,
} from "@/app/lib/merch/category-catalog";
import type { ProductCategoryWithCount } from "@/app/lib/product_categories/definitions";

/** "Comprá por categoría": one tile per category of the section. */
export default function CategoryTileGrid({
  categories,
}: {
  categories: ProductCategoryWithCount[];
}) {
  if (categories.length === 0) return null;

  return (
    <section
      id="categorias"
      aria-labelledby="categories-title"
      className="scroll-mt-44 py-9 sm:py-12"
    >
      <h2
        id="categories-title"
        className="mb-5 font-display text-2xl sm:text-3xl"
      >
        Comprá por categoría
      </h2>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 sm:gap-x-6 lg:grid-cols-6">
        {categories.map((category) => (
          <li key={category.id} className="min-w-0">
            <Link
              href={storeCategoryPath(category.storeCategory, category.slug)}
              className="group block rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
            >
              <div className="relative flex aspect-square items-center justify-center overflow-hidden rounded-xl bg-muted">
                {category.imageUrl ? (
                  <Image
                    src={category.imageUrl}
                    alt=""
                    fill
                    sizes="(min-width: 1024px) 200px, (min-width: 640px) 33vw, 50vw"
                    className="object-cover"
                  />
                ) : (
                  <Shapes
                    className="size-10 text-muted-foreground/60"
                    aria-hidden="true"
                  />
                )}
              </div>
              <h3 className="mt-3 break-words font-semibold group-hover:underline">
                {category.name}
              </h3>
              <p className="text-sm text-muted-foreground">
                {productCountLabel(category.productCount)}
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
