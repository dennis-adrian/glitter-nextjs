import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";

import type { BaseProductWithImages } from "@/app/lib/products/definitions";

const state = vi.hoisted(() => ({ params: "", push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(state.params),
  useRouter: () => ({ push: state.push }),
  usePathname: () => "/merch/categoria/totebags",
}));
vi.mock("@/app/components/navbar/page-breadcrumbs", () => ({
  default: ({ current }: { current?: string }) => (
    <p data-testid="breadcrumbs">{current}</p>
  ),
}));
vi.mock("@/app/components/molecules/store-item-card", () => ({
  default: ({
    product,
    returnTo,
    presentation,
  }: {
    product: { name: string };
    returnTo?: string;
    presentation?: string;
  }) => (
    <p data-return-to={returnTo} data-presentation={presentation}>
      {product.name}
    </p>
  ),
}));
import CategoryCatalog from "./category-catalog";

beforeAll(() => {
  HTMLElement.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn().mockReturnValue(false);
});
afterEach(() => {
  cleanup();
  state.params = "";
  vi.clearAllMocks();
});

const item = (id: number, extra: Partial<BaseProductWithImages> = {}) =>
  ({
    id,
    name: `Producto ${id}`,
    isVisible: true,
    storeCategory: "merch",
    stock: 5,
    isPurchasable: true,
    price: 100,
    discount: 0,
    discountUnit: "percentage",
    status: "available",
    sortOrder: 0,
    createdAt: new Date(2026, 0, id),
    ...extra,
  }) as BaseProductWithImages;

const products = [
  item(1, { discount: 20 }),
  item(2, { stock: 0 }),
  item(3, { status: "presale" }),
];
const collections = [
  {
    id: 1,
    name: "Festicker",
    slug: "festicker",
    description: null,
    imageUrl: null,
    productIds: [1, 2],
  },
];
const category = { name: "Totebags", slug: "totebags" };
const sidebar = () => screen.getByRole("complementary", { name: "Filtros" });

it("shows the category, its products and each filter with its count", () => {
  render(
    <CategoryCatalog
      section="merch"
      category={category}
      products={products}
      collections={collections}
    />,
  );
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
    "Totebags",
  );
  expect(screen.getByTestId("breadcrumbs").textContent).toBe("Totebags");
  expect(screen.getByText("3 productos")).toBeTruthy();
  const options = within(sidebar())
    .getAllByRole("checkbox")
    .map((box) => box.closest("label")?.textContent);
  expect(options).toEqual([
    "Festicker2",
    "Solo en oferta1",
    "Con stock2",
    "Preventa1",
  ]);
  expect(screen.queryByRole("list", { name: "Filtros activos" })).toBeNull();
  expect(screen.getByText("Producto 1").getAttribute("data-presentation")).toBe(
    "merch",
  );
});

it("puts a filter in the URL without scrolling away", () => {
  render(
    <CategoryCatalog
      section="merch"
      category={category}
      products={products}
      collections={collections}
    />,
  );
  fireEvent.click(
    within(sidebar()).getByRole("checkbox", { name: /Con stock/ }),
  );
  expect(state.push).toHaveBeenCalledWith(
    "/merch/categoria/totebags?available=1",
    { scroll: false },
  );
  fireEvent.click(
    within(sidebar()).getByRole("checkbox", { name: /Festicker/ }),
  );
  expect(state.push).toHaveBeenLastCalledWith(
    "/merch/categoria/totebags?collection=festicker",
    { scroll: false },
  );
});

it("lists active filters as removable chips and keeps the order when clearing", () => {
  state.params = "collection=festicker&available=1&sort=price-asc";
  render(
    <CategoryCatalog
      section="merch"
      category={category}
      products={products}
      collections={collections}
    />,
  );
  expect(screen.getByText("1 producto")).toBeTruthy();
  expect(screen.queryByText("Producto 2")).toBeNull();
  const chips = screen.getByRole("list", { name: "Filtros activos" });
  expect(
    within(chips)
      .getByRole("link", { name: "Quitar filtro: Festicker" })
      .getAttribute("href"),
  ).toBe("/merch/categoria/totebags?available=1&sort=price-asc");
  expect(
    within(chips)
      .getByRole("link", { name: "Quitar filtro: Con stock" })
      .getAttribute("href"),
  ).toBe("/merch/categoria/totebags?collection=festicker&sort=price-asc");
  expect(
    within(chips)
      .getByRole("link", { name: "Quitar filtros" })
      .getAttribute("href"),
  ).toBe("/merch/categoria/totebags?sort=price-asc");
  // The product page returns to the filtered view.
  expect(screen.getByText("Producto 1").getAttribute("data-return-to")).toBe(
    "/merch/categoria/totebags?collection=festicker&available=1&sort=price-asc",
  );
  // The phone's button says how many are on.
  expect(screen.getByRole("button", { name: "Filtros (2)" })).toBeTruthy();
});

it("turns off an option that would show nothing, and explains an empty result", () => {
  state.params = "sale=1&presale=1";
  render(
    <CategoryCatalog
      section="merch"
      category={category}
      products={products}
      collections={collections}
    />,
  );
  expect(
    screen.getByRole("heading", { name: "No hay productos con esos filtros" }),
  ).toBeTruthy();
  // Still on, so still clickable: it is how you get out.
  expect(
    within(sidebar())
      .getByRole("checkbox", { name: /Preventa/ })
      .hasAttribute("disabled"),
  ).toBe(false);
  cleanup();
  state.params = "sale=1";
  render(
    <CategoryCatalog
      section="merch"
      category={category}
      products={products}
      collections={collections}
    />,
  );
  expect(
    within(sidebar())
      .getByRole("checkbox", { name: /Preventa/ })
      .hasAttribute("disabled"),
  ).toBe(true);
});

it("has no collection filter in Insumos and uses the section's own paths", () => {
  render(
    <CategoryCatalog
      section="supplies"
      category={{ name: "Bolsas", slug: "bolsas" }}
      products={products}
    />,
  );
  expect(within(sidebar()).queryByText("Colección")).toBeNull();
  fireEvent.click(
    within(sidebar()).getByRole("checkbox", { name: /Solo en oferta/ }),
  );
  expect(state.push).toHaveBeenCalledWith("/supplies/categoria/bolsas?sale=1", {
    scroll: false,
  });
  expect(screen.getByText("Producto 1").getAttribute("data-presentation")).toBe(
    "default",
  );
});

it("says so when the category has no products, with a way back", () => {
  render(<CategoryCatalog section="merch" category={category} products={[]} />);
  expect(
    screen.getByRole("heading", {
      name: "Todavía no hay productos en esta categoría",
    }),
  ).toBeTruthy();
  expect(
    screen
      .getByRole("link", { name: "Ver toda la tienda" })
      .getAttribute("href"),
  ).toBe("/merch");
  expect(screen.queryByRole("complementary")).toBeNull();
});
