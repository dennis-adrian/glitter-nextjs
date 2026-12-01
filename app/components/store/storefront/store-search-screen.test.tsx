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

import StoreSearchScreen from "./store-search-screen";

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
  ...Array.from({ length: 15 }, (_, n) => product(10 + n, `Sticker ${n + 1}`)),
];

beforeEach(() => {
  state.pathname = "/merch/category/totebags";
  state.search = "";
  state.push.mockClear();
});
afterEach(cleanup);

function renderScreen() {
  const onOpenChange = vi.fn();
  render(
    <StoreSearchScreen products={products} open onOpenChange={onOpenChange} />,
  );
  return onOpenChange;
}
const field = () =>
  screen.getByRole("searchbox", { name: "Buscar en la tiendita" });
const type = (text: string) =>
  fireEvent.change(field(), { target: { value: text } });
const links = () =>
  screen.getAllByRole("link").map((link) => link.getAttribute("href"));

it("opens as a dialog with the field focused, in text iOS does not zoom into", () => {
  renderScreen();
  expect(
    screen.getByRole("dialog", { name: "Buscar en la tiendita" }),
  ).toBeTruthy();
  expect(document.activeElement).toBe(field());
  expect(field().className).toContain("text-base");
  expect(screen.queryByRole("link")).toBeNull();
});

it("keeps the results when the keyboard is put away", () => {
  const onOpenChange = renderScreen();
  type("tote");
  // Dismissing the keyboard blurs the field and names no next element.
  fireEvent.blur(field(), { relatedTarget: null });
  expect(links()).toEqual([
    "/store/products/p-1",
    "/store/products/p-2",
    "/merch?q=tote#catalogo",
  ]);
  expect(onOpenChange).not.toHaveBeenCalled();
});

it("shows more results than the header's panel and the way to them all", () => {
  renderScreen();
  type("sticker");
  expect(links()).toHaveLength(13);
  expect(
    screen.getByRole("link", { name: "Ver los 15 resultados" }),
  ).toBeTruthy();
});

it("closes when a result is chosen, on Enter and on Cancelar", () => {
  const onOpenChange = renderScreen();
  type("tote");
  fireEvent.click(screen.getByRole("link", { name: /Totebag Gatos/ }));
  expect(onOpenChange).toHaveBeenLastCalledWith(false);

  onOpenChange.mockClear();
  fireEvent.submit(field().closest("form")!);
  expect(state.push).toHaveBeenCalledWith("/merch?q=tote#catalogo", {
    scroll: true,
  });
  expect(onOpenChange).toHaveBeenLastCalledWith(false);

  onOpenChange.mockClear();
  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  expect(onOpenChange).toHaveBeenLastCalledWith(false);
});

it("stays open on an empty search away from the catalog, and clears with its button", () => {
  const onOpenChange = renderScreen();
  fireEvent.submit(field().closest("form")!);
  expect(state.push).not.toHaveBeenCalled();
  expect(onOpenChange).not.toHaveBeenCalled();

  type("zzz");
  expect(screen.getByText("No encontramos productos para «zzz».")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Borrar la búsqueda" }));
  expect((field() as HTMLInputElement).value).toBe("");
  expect(document.activeElement).toBe(field());
});
