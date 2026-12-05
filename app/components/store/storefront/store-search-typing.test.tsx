import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { StoreSearchProduct } from "@/app/lib/merch/store-search";

const state = vi.hoisted(() => ({
  search: "",
  push: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/merch/search",
  useSearchParams: () => new URLSearchParams(state.search),
  useRouter: () => ({ push: state.push }),
}));

import StoreSearchTyping from "./store-search-typing";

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
  state.search = "";
  state.push.mockClear();
});
afterEach(cleanup);

function renderPage(query = "") {
  state.search = query ? `q=${query}` : "";
  render(
    <StoreSearchTyping products={products} query={query}>
      <p>Resultados de la página</p>
    </StoreSearchTyping>,
  );
}
const field = () =>
  screen.getByRole("searchbox", { name: "Buscar en la tiendita" });
const type = (text: string) =>
  fireEvent.change(field(), { target: { value: text } });
const suggestions = () => screen.queryByRole("region", { name: "Sugerencias" });
const hrefs = () =>
  [...(suggestions()?.querySelectorAll("a") ?? [])].map((link) =>
    link.getAttribute("href"),
  );
const pageResults = () =>
  screen.getByText("Resultados de la página").parentElement!;

it("is ready to type on arriving without a search, in text iOS does not zoom into", () => {
  renderPage();
  expect(document.activeElement).toBe(field());
  expect(field().className).toContain("text-base");
  expect(suggestions()).toBeNull();
  expect(pageResults().className).toBe("");
});

it("shows the results it arrived with, without taking the keyboard out", () => {
  renderPage("tote");
  expect((field() as HTMLInputElement).value).toBe("tote");
  expect(document.activeElement).not.toBe(field());
  expect(suggestions()).toBeNull();
  expect(pageResults().className).toBe("");
});

it("suggests in the results' place while what is typed differs from what is shown", () => {
  renderPage("tote");
  type("sticker");
  expect(hrefs()).toHaveLength(13);
  expect(hrefs().at(-1)).toBe("/merch/search?q=sticker");
  // A wide screen has no suggestions here and keeps the results.
  expect(pageResults().className).toBe("hidden md:block");

  // Putting the keyboard away leaves them where they are.
  fireEvent.blur(field(), { relatedTarget: null });
  expect(hrefs()).toHaveLength(13);

  type("tote ");
  expect(suggestions()).toBeNull();
  expect(pageResults().className).toBe("");
});

it("goes to the results on Enter and not on an empty field", () => {
  renderPage();
  fireEvent.submit(field().closest("form")!);
  expect(state.push).not.toHaveBeenCalled();

  type("  tote gatos ");
  fireEvent.submit(field().closest("form")!);
  expect(state.push).toHaveBeenCalledWith("/merch/search?q=tote%20gatos");
});

it("says so when nothing matches, and clears with its button", () => {
  renderPage();
  type("zzz");
  expect(suggestions()?.textContent).toBe(
    "No encontramos productos para «zzz».",
  );

  fireEvent.click(screen.getByRole("button", { name: "Borrar la búsqueda" }));
  expect((field() as HTMLInputElement).value).toBe("");
  expect(document.activeElement).toBe(field());
  expect(suggestions()).toBeNull();
});
