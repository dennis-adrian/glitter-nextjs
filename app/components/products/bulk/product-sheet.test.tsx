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
    imageUrl: null,
    storeCategory: "merch",
    availableDate: "",
    isFeatured: false,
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
    imageUrl: "/img/seed-merch/tote.svg",
    storeCategory: "supplies",
    availableDate: "",
    isFeatured: false,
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

/** In presale, with its date already stored. */
const poster: SheetProduct = {
  ...products[1],
  id: 3,
  name: "Póster preventa",
  storeCategory: "merch",
  status: "presale",
  availableDate: "2026-12-20",
};

function renderSheet(rows: SheetProduct[] = products) {
  return render(
    <ProductSheet
      products={rows}
      categories={[{ id: 1, name: "Bolsos", storeCategory: "merch" }]}
      collections={[{ id: 10, name: "Festicker" }]}
      missingCount={0}
      backHref="/dashboard/store/products"
    />,
  );
}

const input = (name: RegExp) =>
  screen.getByRole("textbox", { name }) as HTMLInputElement;

const dateInput = (name: string) =>
  screen.getByLabelText(
    `Fecha de disponibilidad de ${name}`,
  ) as HTMLInputElement;

/** Picks an option of one of the sheet's selects with the keyboard. */
function choose(trigger: HTMLElement, option: string) {
  fireEvent.keyDown(trigger, { key: "Enter" });
  const item = screen.getByRole("option", { name: option });
  item.focus();
  fireEvent.keyDown(item, { key: "Enter" });
}

beforeEach(() => {
  // Radix's select reads these, and jsdom has neither.
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.scrollIntoView = () => {};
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

it("locks the availability date, with the reason, on rows that are not in presale", () => {
  renderSheet([...products, poster]);

  expect(dateInput("Papel kraft").disabled).toBe(true);
  expect(dateInput("Totebag negra").disabled).toBe(true);
  expect(screen.getAllByText("Solo para productos en preventa.")).toHaveLength(
    2,
  );
  // The row in presale has it open, with the stored date.
  expect(dateInput("Póster preventa").disabled).toBe(false);
  expect(dateInput("Póster preventa").value).toBe("2026-12-20");
});

it("saves a new availability date for a row in presale", async () => {
  saveProductSheet.mockResolvedValue({
    success: true,
    message: "ok",
    changed: 1,
  });
  renderSheet([poster]);

  fireEvent.change(dateInput("Póster preventa"), {
    target: { value: "2027-01-15" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Guardar 1 cambio" }));

  await waitFor(() =>
    expect(saveProductSheet).toHaveBeenCalledWith({
      products: [{ id: 3, availableDate: "2027-01-15" }],
      variants: [],
    }),
  );
});

it("opens the date when a row is set to presale, and saves both together", async () => {
  saveProductSheet.mockResolvedValue({
    success: true,
    message: "ok",
    changed: 1,
  });
  renderSheet();

  choose(
    screen.getByRole("combobox", { name: "Estado de Papel kraft" }),
    "Preventa",
  );
  expect(dateInput("Papel kraft").disabled).toBe(false);

  // Without the date the save stops, and the error sits on the date column.
  fireEvent.click(screen.getByRole("button", { name: "Guardar 1 cambio" }));
  expect(saveProductSheet).not.toHaveBeenCalled();
  expect(screen.getByRole("alert").textContent).toContain(
    "Papel kraft, fecha de disponibilidad: Poné la fecha de disponibilidad en esta fila.",
  );

  fireEvent.change(dateInput("Papel kraft"), {
    target: { value: "2026-12-20" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Guardar 2 cambios" }));
  await waitFor(() =>
    expect(saveProductSheet).toHaveBeenCalledWith({
      products: [{ id: 2, status: "presale", availableDate: "2026-12-20" }],
      variants: [],
    }),
  );
});

it("drops a typed date when the row leaves presale again", () => {
  renderSheet([poster]);

  fireEvent.change(dateInput("Póster preventa"), {
    target: { value: "2027-01-15" },
  });
  choose(
    screen.getByRole("combobox", { name: "Estado de Póster preventa" }),
    "Disponible",
  );

  // Locked, back on the stored date, and only the status counts as a change.
  expect(dateInput("Póster preventa").disabled).toBe(true);
  expect(dateInput("Póster preventa").value).toBe("2026-12-20");
  expect(screen.getByText("1 cambio sin guardar")).toBeTruthy();
});

it("fills the availability date only on the rows in presale", () => {
  renderSheet([...products, poster]);

  fireEvent.click(
    screen.getByRole("button", {
      name: "Aplicar un valor a toda la columna Fecha de disponibilidad",
    }),
  );
  fireEvent.change(screen.getByLabelText("Fecha de disponibilidad"), {
    target: { value: "2027-02-01" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Aplicar a la fila en preventa" }),
  );

  expect(dateInput("Póster preventa").value).toBe("2027-02-01");
  expect(dateInput("Papel kraft").value).toBe("");
  expect(dateInput("Totebag negra").value).toBe("");
  expect(screen.getByText("1 cambio sin guardar")).toBeTruthy();
});

it("blocks the date fill, with the reason, when no row is in presale", () => {
  renderSheet();

  fireEvent.click(
    screen.getByRole("button", {
      name: "Aplicar un valor a toda la columna Fecha de disponibilidad",
    }),
  );
  expect(screen.getByText(/Ninguna fila está en preventa/)).toBeTruthy();
  expect(
    (
      screen.getByRole("button", {
        name: "Aplicar a las 0 filas en preventa",
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
});

it("toggles featured on a row and saves only that cell", async () => {
  saveProductSheet.mockResolvedValue({
    success: true,
    message: "ok",
    changed: 1,
  });
  renderSheet();

  const box = screen.getByRole("checkbox", { name: "Destacar Papel kraft" });
  expect(box.getAttribute("aria-checked")).toBe("false");
  fireEvent.click(box);
  expect(box.getAttribute("aria-checked")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "Guardar 1 cambio" }));

  await waitFor(() =>
    expect(saveProductSheet).toHaveBeenCalledWith({
      products: [{ id: 2, isFeatured: true }],
      variants: [],
    }),
  );
});

it("fills featured down the whole column", () => {
  renderSheet();

  fireEvent.click(
    screen.getByRole("button", {
      name: "Aplicar un valor a toda la columna Destacado",
    }),
  );
  choose(screen.getByRole("combobox", { name: "Destacado" }), "Destacado");
  fireEvent.click(
    screen.getByRole("button", { name: "Aplicar a las 2 filas" }),
  );

  for (const name of ["Totebag negra", "Papel kraft"])
    expect(
      screen
        .getByRole("checkbox", { name: `Destacar ${name}` })
        .getAttribute("aria-checked"),
    ).toBe("true");
  expect(screen.getByText("2 cambios sin guardar")).toBeTruthy();
});
