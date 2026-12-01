import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { StoreSearchProduct } from "@/app/lib/merch/store-search";

const state = vi.hoisted(() => ({
  pathname: "/merch",
  search: "",
  push: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
  useSearchParams: () => new URLSearchParams(state.search),
  useRouter: () => ({ push: state.push }),
}));

import StoreSearch from "./store-search";

const product = (id: number, name: string): StoreSearchProduct => ({
  id,
  name,
  slug: `p-${id}`,
  imageUrl: null,
  price: 100,
  discount: 0,
  discountUnit: "percentage",
  variantPrices: [],
  rentalPrice: null,
});
const products = [
  product(1, "Totebag Gatos"),
  product(2, "Tote clásica"),
  product(3, "Pin Estrellita"),
  ...Array.from({ length: 8 }, (_, n) => product(10 + n, `Sticker ${n + 1}`)),
];

beforeEach(() => {
  state.pathname = "/merch";
  state.search = "";
  state.push.mockClear();
});
afterEach(cleanup);

const field = () =>
  screen.getByRole("searchbox", { name: "Buscar en la tiendita" });
const type = (text: string) => {
  fireEvent.focus(field());
  fireEvent.change(field(), { target: { value: text } });
};
const panel = () =>
  screen.queryByRole("region", { name: "Resultados de la búsqueda" });
const resultLinks = () =>
  [...(panel()?.querySelectorAll("a") ?? [])].map((link) => [
    link.textContent,
    link.getAttribute("href"),
  ]);

it("shows matching products under the field as the person types, with nothing to press", () => {
  render(<StoreSearch products={products} />);
  expect(screen.queryByRole("button")).toBeNull();
  // 16px on a touch screen, or iOS zooms into the field and stays zoomed.
  expect(field().className).toContain("[@media(pointer:coarse)]:text-base");
  expect(panel()).toBeNull();

  type("tote");
  expect(resultLinks()).toEqual([
    ["Totebag GatosBs100", "/store/products/p-1"],
    ["Tote clásicaBs100", "/store/products/p-2"],
    ["Ver los 2 resultados", "/merch?q=tote#catalogo"],
  ]);
  // Typing alone takes nobody anywhere.
  expect(state.push).not.toHaveBeenCalled();
});

it("shows a few results and says how many there are in all", () => {
  render(<StoreSearch products={products} />);
  type("sticker");
  const links = resultLinks();
  expect(links).toHaveLength(7);
  expect(links.at(-1)).toEqual([
    "Ver los 8 resultados",
    "/merch?q=sticker#catalogo",
  ]);
});

it("says so when nothing matches, and closes without a search", () => {
  render(<StoreSearch products={products} />);
  type("zzz");
  expect(panel()?.textContent).toBe("No encontramos productos para «zzz».");

  type("  ");
  expect(panel()).toBeNull();
});

it("goes to the full list on Enter, keeping the catalog's other choices", () => {
  state.search = "sort=price-asc&collection=festicker";
  render(<StoreSearch products={products} />);

  type("tote");
  fireEvent.submit(field().closest("form")!);
  expect(state.push).toHaveBeenCalledWith(
    "/merch?sort=price-asc&q=tote#catalogo",
    { scroll: false },
  );
  expect(panel()).toBeNull();
});

it("searches the whole catalog from another store page", () => {
  state.pathname = "/merch/category/totebags";
  state.search = "sale=1";
  render(<StoreSearch products={products} />);

  type("pin");
  expect(resultLinks().at(-1)).toEqual([
    "Ver el resultado en la tienda",
    "/merch?q=pin#catalogo",
  ]);

  // An empty search is no reason to leave the page.
  type("");
  fireEvent.submit(field().closest("form")!);
  expect(state.push).not.toHaveBeenCalled();
});

it("closes on Escape and when a result is chosen", () => {
  render(<StoreSearch products={products} />);

  type("tote");
  fireEvent.keyDown(field(), { key: "Escape" });
  expect(panel()).toBeNull();
  expect((field() as HTMLInputElement).value).toBe("tote");

  type("tote");
  fireEvent.click(screen.getByRole("link", { name: /Totebag Gatos/ }));
  expect(panel()).toBeNull();
});

it("stays open when the field loses focus to nothing, as a tapped result does on a touch screen", () => {
  render(<StoreSearch products={products} />);
  type("tote");

  // Safari and touch browsers do not focus a tapped link: the field blurs
  // with no next element, before the tap becomes a click.
  fireEvent.blur(field(), { relatedTarget: null });
  expect(resultLinks()).toHaveLength(3);
});

it("closes on a press outside it and on tabbing out of it", () => {
  render(
    <>
      <StoreSearch products={products} />
      <button type="button">Afuera</button>
    </>,
  );
  const outside = screen.getByRole("button", { name: "Afuera" });

  type("tote");
  fireEvent.pointerDown(panel()!.querySelector("a")!);
  expect(panel()).not.toBeNull();
  fireEvent.pointerDown(outside);
  expect(panel()).toBeNull();

  type("tote");
  fireEvent.blur(field(), { relatedTarget: outside });
  expect(panel()).toBeNull();
});

it("follows the URL when the search is cleared from outside the field", () => {
  state.search = "q=tote";
  const { rerender } = render(<StoreSearch products={products} />);
  expect((field() as HTMLInputElement).value).toBe("tote");

  state.search = "";
  rerender(<StoreSearch products={products} />);
  expect((field() as HTMLInputElement).value).toBe("");
});
