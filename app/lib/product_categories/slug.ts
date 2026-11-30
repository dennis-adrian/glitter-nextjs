/**
 * A URL segment from a category name: lowercase ASCII letters and digits
 * joined by hyphens, starting with a letter, as `productCategoryInputSchema`
 * requires. Client-safe.
 */
export function slugifyProductCategoryName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^[^a-z]+/, "")
    .replace(/-+$/, "")
    .slice(0, 120);
}
