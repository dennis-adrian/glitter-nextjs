import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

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
  render(
    <CategoryBar section="merch" categories={categories} currentSlug={null} />,
  );
  expect(
    screen.getAllByRole("link").map((link) => link.getAttribute("href")),
  ).toEqual([
    "/merch",
    "/merch/categoria/totebags",
    "/merch/categoria/stickers",
  ]);
  expect(current()).toEqual(["Todo"]);
});

it("marks the category whose page this is, in Insumos too", () => {
  render(
    <CategoryBar
      section="supplies"
      categories={categories}
      currentSlug="stickers"
    />,
  );
  expect(
    screen.getByRole("link", { name: "Stickers" }).getAttribute("href"),
  ).toBe("/supplies/categoria/stickers");
  expect(current()).toEqual(["Stickers"]);
});

it("renders nothing at all without categories", () => {
  const { container } = render(
    <CategoryBar section="merch" categories={[]} currentSlug={null} />,
  );
  expect(container.innerHTML).toBe("");
});
