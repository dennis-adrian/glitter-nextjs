import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { ProductStatusBadge } from "./ProductStatusBadge";

afterEach(cleanup);

it("shows a percentage discount whatever the product's status", () => {
  render(<ProductStatusBadge status="available" discount={50} stock={3} />);
  expect(screen.getByText("-50%")).toBeTruthy();
  expect(screen.getByText("Descuento de 50%")).toBeTruthy();
});

it("shows an amount discount in bolivianos", () => {
  render(
    <ProductStatusBadge
      status="sale"
      discount={3.5}
      discountUnit="amount"
      stock={3}
    />,
  );
  expect(screen.getByText("-Bs3.50")).toBeTruthy();
});

it("shows both badges for a presale product on discount", () => {
  render(<ProductStatusBadge status="presale" discount={10} stock={3} />);
  expect(screen.getByText("Pre-venta")).toBeTruthy();
  expect(screen.getByText("-10%")).toBeTruthy();
});

it("shows no discount badge without a discount", () => {
  const { container } = render(
    <ProductStatusBadge status="sale" discount={0} stock={3} />,
  );
  expect(container.textContent).toBe("");
});

it("shows only Agotado when out of stock", () => {
  render(<ProductStatusBadge status="presale" discount={10} stock={0} />);
  expect(screen.getByText("Agotado")).toBeTruthy();
  expect(screen.queryByText("-10%")).toBeNull();
  expect(screen.queryByText("Pre-venta")).toBeNull();
});
