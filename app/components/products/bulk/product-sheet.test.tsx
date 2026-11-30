import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { SheetProduct } from "@/app/lib/products/bulk-edit";

const { saveProductSheet, push } = vi.hoisted(() => ({
  saveProductSheet: vi.fn(),
  push: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh: vi.fn() }),
}));
vi.mock("@/app/lib/products/bulk-actions", () => ({ saveProductSheet }));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

import ProductSheet from "./product-sheet";

const products: SheetProduct[] = [
  {
    id: 1,
    name: "Totebag negra",
    storeCategory: "merch",
    hasAvailableDate: false,
    productCategoryId: null,
    price: 120,
    discount: 0,
    discountUnit: "percentage",
    discountStartsAt: "",
    discountEndsAt: "",
    stock: 0,
    status: "available",
    collectionIds: [],
    variants: [
      { id: 7, productId: 1, label: "Color: Negro", price: null, stock: 3 },
      { id: 8, productId: 1, label: "Color: Crema", price: 130, stock: 4 },
    ],
  },
  {
    id: 2,
    name: "Papel kraft",
    storeCategory: "supplies",
    hasAvailableDate: false,
    productCategoryId: null,
    price: 20,
    discount: 0,
    discountUnit: "amount",
    discountStartsAt: "",
    discountEndsAt: "",
    stock: 15,
    status: "available",
    collectionIds: [],
    variants: [],
  },
];

function renderSheet() {
  return render(
    <ProductSheet
      products={products}
      categories={[{ id: 1, name: "Bolsos", storeCategory: "merch" }]}
      collections={[{ id: 10, name: "Festicker" }]}
      missingCount={0}
      backHref="/dashboard/store/products"
    />,
  );
}

const input = (name: RegExp) =>
  screen.getByRole("textbox", { name }) as HTMLInputElement;

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  saveProductSheet.mockReset();
  push.mockReset();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("lists products with their variants, and what each row can edit", () => {
  renderSheet();

  expect(screen.getByText("Editando 2 productos")).toBeTruthy();
  expect(screen.getByText("Sin cambios por guardar")).toBeTruthy();
  // A variant without its own price says what it inherits.
  expect(screen.getByText("Hereda Bs120")).toBeTruthy();
  expect(input(/^Precio propio de Totebag negra, Color: Crema/).value).toBe(
    "130",
  );
  // A product with variants shows their total instead of a stock cell.
  expect(
    screen.queryByRole("textbox", { name: "Stock de Totebag negra" }),
  ).toBeNull();
  expect(screen.getByText("Suma de sus variantes")).toBeTruthy();
  // Collections do not exist for Insumos, and the row says so.
  expect(
    screen.getByText("Las colecciones son solo de Tiendita."),
  ).toBeTruthy();
  expect(
    (screen.getByRole("button", { name: "Guardar" }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
});

it("counts unsaved cells, marks them, and goes back to zero when undone", () => {
  renderSheet();
  const price = input(/^Precio de Papel kraft/);

  fireEvent.change(price, { target: { value: "25" } });
  fireEvent.change(input(/^Stock de Totebag negra, Color: Negro/), {
    target: { value: "9" },
  });
  expect(screen.getByText("2 cambios sin guardar")).toBeTruthy();
  expect(screen.getAllByText("Cambio sin guardar.")).toHaveLength(2);
  expect(
    screen.getByRole("button", { name: "Guardar 2 cambios" }),
  ).toBeTruthy();

  fireEvent.change(price, { target: { value: "20,0" } });
  expect(screen.getByText("1 cambio sin guardar")).toBeTruthy();
});

it("moves between cells with the arrow keys, skipping a variant row's blanks", () => {
  renderSheet();
  const totePrice = input(/^Precio de Totebag negra/);
  const negroPrice = input(/^Precio propio de Totebag negra, Color: Negro/);
  const negroStock = input(/^Stock de Totebag negra, Color: Negro/);

  totePrice.focus();
  fireEvent.keyDown(totePrice, { key: "ArrowDown" });
  expect(document.activeElement).toBe(negroPrice);

  // Right from an empty cell: the caret is already at its edge.
  fireEvent.keyDown(negroPrice, { key: "ArrowRight" });
  expect(document.activeElement).toBe(negroStock);

  fireEvent.keyDown(negroStock, { key: "Enter" });
  expect(document.activeElement).toBe(
    input(/^Stock de Totebag negra, Color: Crema/),
  );

  // Inside text, left and right belong to the caret.
  totePrice.focus();
  totePrice.setSelectionRange(1, 1);
  fireEvent.keyDown(totePrice, { key: "ArrowRight" });
  expect(document.activeElement).toBe(totePrice);
});

it("sends only the changed cells and then has nothing left to save", async () => {
  saveProductSheet.mockResolvedValue({
    success: true,
    message: "Se guardaron 2 filas.",
    changed: 2,
  });
  renderSheet();

  fireEvent.change(input(/^Precio de Papel kraft/), {
    target: { value: "25" },
  });
  fireEvent.change(input(/^Precio propio de Totebag negra, Color: Crema/), {
    target: { value: "" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Guardar 2 cambios" }));

  await waitFor(() => expect(saveProductSheet).toHaveBeenCalledTimes(1));
  expect(saveProductSheet).toHaveBeenCalledWith({
    products: [{ id: 2, price: 25 }],
    variants: [{ id: 8, productId: 1, price: null }],
  });
  await waitFor(() =>
    expect(screen.getByText("Sin cambios por guardar")).toBeTruthy(),
  );
  expect(input(/^Precio de Papel kraft/).value).toBe("25");
});

it("does not send a sheet with a bad cell, and names the row and field", () => {
  renderSheet();

  fireEvent.change(input(/^Descuento de Papel kraft/), {
    target: { value: "20" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Guardar 1 cambio" }));

  expect(saveProductSheet).not.toHaveBeenCalled();
  expect(screen.getByRole("alert").textContent).toContain(
    "Papel kraft, descuento:",
  );
  expect(screen.getByText("1 cambio sin guardar")).toBeTruthy();
});

it("shows the server's cell errors and keeps the draft", async () => {
  saveProductSheet.mockResolvedValue({
    success: false,
    message: "Papel kraft, stock: no se pudo.",
    changed: 0,
    errors: [
      {
        kind: "product",
        id: 2,
        field: "stock",
        rowLabel: "Papel kraft",
        message: "El stock debe ser un número entero mayor o igual a 0.",
      },
    ],
  });
  renderSheet();

  fireEvent.change(input(/^Stock de Papel kraft/), { target: { value: "7" } });
  fireEvent.click(screen.getByRole("button", { name: "Guardar 1 cambio" }));

  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toContain(
      "Papel kraft, stock:",
    ),
  );
  expect(input(/^Stock de Papel kraft/).value).toBe("7");
  expect(screen.getByText("1 cambio sin guardar")).toBeTruthy();
});

it("asks before leaving with unsaved changes, and leaves at once without them", () => {
  renderSheet();

  fireEvent.click(screen.getByRole("button", { name: "Productos" }));
  expect(push).toHaveBeenCalledWith("/dashboard/store/products");
  push.mockReset();

  fireEvent.change(input(/^Precio de Papel kraft/), {
    target: { value: "25" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Productos" }));
  expect(push).not.toHaveBeenCalled();
  expect(screen.getByText("¿Salir sin guardar?")).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "Salir sin guardar" }));
  expect(push).toHaveBeenCalledWith("/dashboard/store/products");
});

it("warns the browser before a reload only while there are unsaved changes", () => {
  renderSheet();
  const fire = () => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };

  expect(fire()).toBe(false);
  fireEvent.change(input(/^Precio de Papel kraft/), {
    target: { value: "25" },
  });
  expect(fire()).toBe(true);
});

it("applies one value to the whole column as unsaved changes", () => {
  renderSheet();

  fireEvent.click(
    screen.getByRole("button", {
      name: "Aplicar un valor a toda la columna Precio",
    }),
  );
  fireEvent.change(
    screen.getByRole("textbox", { name: "Precio en bolivianos" }),
    {
      target: { value: "99" },
    },
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Aplicar a las 2 filas" }),
  );

  expect(input(/^Precio de Totebag negra/).value).toBe("99");
  expect(input(/^Precio de Papel kraft/).value).toBe("99");
  expect(screen.getByText("2 cambios sin guardar")).toBeTruthy();
  // The variant's inherited price follows the draft.
  expect(screen.getByText("Hereda Bs99")).toBeTruthy();
});

it("blocks the category fill, with the reason, when the rows mix both stores", () => {
  renderSheet();

  fireEvent.click(
    screen.getByRole("button", {
      name: "Aplicar un valor a toda la columna Categoría",
    }),
  );
  expect(
    screen.getByText(/mezcla productos de Tiendita y de Insumos/),
  ).toBeTruthy();
  expect(
    (
      screen.getByRole("button", {
        name: "Aplicar a las 2 filas",
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
});
