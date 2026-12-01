import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ pathname: "/merch" }));
vi.mock("next/navigation", () => ({ usePathname: () => state.pathname }));

import CategoryBar from "./category-bar";

afterEach(cleanup);

const categories = [
  { slug: "totebags", name: "Totebags" },
  { slug: "stickers", name: "Stickers" },
];
const current = () =>
  screen
    .getAllByRole("link")
    .filter((link) => link.getAttribute("aria-current") === "page")
    .map((link) => link.textContent);

it("links the section and each category, marking the section's own page", () => {
  state.pathname = "/merch";
  render(<CategoryBar section="merch" categories={categories} />);
  expect(
    screen.getAllByRole("link").map((link) => link.getAttribute("href")),
  ).toEqual(["/merch", "/merch/category/totebags", "/merch/category/stickers"]);
  expect(current()).toEqual(["Todo"]);
});

it("marks the category whose page this is, in Insumos too", () => {
  state.pathname = "/supplies/category/stickers";
  render(<CategoryBar section="supplies" categories={categories} />);
  expect(
    screen.getByRole("link", { name: "Stickers" }).getAttribute("href"),
  ).toBe("/supplies/category/stickers");
  expect(current()).toEqual(["Stickers"]);
});

it("follows the path, so one mounted bar serves every category page", () => {
  state.pathname = "/merch/category/totebags";
  const { rerender } = render(
    <CategoryBar section="merch" categories={categories} />,
  );
  expect(current()).toEqual(["Totebags"]);

  state.pathname = "/merch/category/stickers";
  rerender(<CategoryBar section="merch" categories={categories} />);
  expect(current()).toEqual(["Stickers"]);
});

it.each(["/merch/collections/festicker", "/merch/combos/regalo"])(
  "stays out of %s, which is not a category page",
  (pathname) => {
    state.pathname = pathname;
    const { container } = render(
      <CategoryBar section="merch" categories={categories} />,
    );
    expect(container.innerHTML).toBe("");
  },
);

it("renders nothing at all without categories", () => {
  state.pathname = "/merch";
  const { container } = render(<CategoryBar section="merch" categories={[]} />);
  expect(container.innerHTML).toBe("");
});
