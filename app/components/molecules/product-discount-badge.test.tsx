import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { ProductDiscountBadge } from "./product-discount-badge";

afterEach(cleanup);

it("shows a percentage discount", () => {
  render(<ProductDiscountBadge value={50} unit="percentage" />);
  expect(screen.getByText("-50%")).toBeTruthy();
  expect(screen.getByText("Descuento de 50%")).toBeTruthy();
});

it("shows an amount discount in bolivianos", () => {
  render(<ProductDiscountBadge value={3.5} unit="amount" />);
  expect(screen.getByText("-Bs3.50")).toBeTruthy();
});

it("renders nothing without a discount", () => {
  const { container } = render(
    <ProductDiscountBadge value={0} unit="percentage" />,
  );
  expect(container.textContent).toBe("");
});

it("drops the padding from a fractional percentage", () => {
  render(<ProductDiscountBadge value={12.5} unit="percentage" />);
  expect(screen.getByText("-12.5%")).toBeTruthy();
});
