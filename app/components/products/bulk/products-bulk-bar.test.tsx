import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { ProductListRow } from "@/app/lib/products/bulk-edit";

const actions = vi.hoisted(() => ({
  bulkSetProductPrice: vi.fn(),
  bulkSetProductDiscount: vi.fn(),
  bulkRemoveProductDiscount: vi.fn(),
  bulkSetProductCategory: vi.fn(),
  bulkUpdateProductCollection: vi.fn(),
  bulkSetProductFeatured: vi.fn(),
  bulkToggleProductVisibility: vi.fn(),
  bulkDeleteProducts: vi.fn(),
  toggleProductVisibility: vi.fn(),
}));
vi.mock("@/app/lib/products/bulk-actions", () => actions);
vi.mock("@/app/lib/products/actions", () => actions);
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element -- a test stand-in
  default: ({ alt }: { alt: string }) => <img alt={alt} />,
}));

import ProductsCardGrid from "@/app/components/organisms/products/products-card-grid";
import ProductsBulkBar from "./products-bulk-bar";

function row(overrides: Partial<ProductListRow>): ProductListRow {
  return {
    id: 1,
    name: "Totebag negra",
    slug: "totebag-negra",
    price: 120,
    stock: 10,
    lowStockThreshold: 5,
    storeCategory: "merch",
    productCategoryId: null,
    productCategoryName: null,
    discount: 0,
    discountUnit: "percentage",
    discountStartsAt: null,
    discountEndsAt: null,
    status: "available",
    isVisible: true,
    isFeatured: false,
    images: [],
    variants: [],
    collectionIds: [],
    collectionNames: [],
    ...overrides,
  } as ProductListRow;
}

const tote = row({});
const sticker = row({ id: 2, name: "Sticker holo", price: 20, stock: 0 });
const paper = row({ id: 3, name: "Papel kraft", storeCategory: "supplies" });
const categories = [{ id: 5, name: "Bolsos", storeCategory: "merch" as const }];
const collections = [{ id: 10, name: "Festicker" }];

function renderBar(selected: ProductListRow[], onClear = vi.fn()) {
  render(
    <ProductsBulkBar
      placement="inline"
      selected={selected}
      categories={categories}
      collections={collections}
      onClear={onClear}
    />,
  );
  return onClear;
}

const button = (name: string | RegExp) =>
  screen.getByRole("button", { name }) as HTMLButtonElement;

beforeEach(() => {
  // Desktop: the action forms open as dialogs.
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: true,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
  }));
  for (const action of Object.values(actions)) action.mockReset();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("shows nothing without a selection", () => {
  renderBar([]);
  expect(screen.queryByRole("region")).toBeNull();
});

it("shows the count and every action for a selection from one store", () => {
  renderBar([tote, sticker]);
  expect(screen.getByText("2 seleccionados")).toBeTruthy();
  for (const name of [
    "Precio",
    "Descuento",
    "Categoría",
    "Colección",
    "Mostrar",
    "Ocultar",
    "Destacar",
    "Quitar destacado",
    "Eliminar",
  ])
    expect(button(name).disabled).toBe(false);
  expect(
    screen
      .getByRole("link", { name: "Editar en planilla" })
      .getAttribute("href"),
  ).toBe("/dashboard/store/products/bulk-edit?ids=1,2");
});

it("disables category and collection, with the reason, when the selection mixes stores", () => {
  renderBar([tote, paper]);
  expect(button("Categoría").disabled).toBe(true);
  expect(button("Colección").disabled).toBe(true);
  expect(
    screen.getByText(/mezcla productos de Tiendita y de Insumos/),
  ).toBeTruthy();
  expect(screen.getByText(/colecciones son solo de Tiendita/)).toBeTruthy();
  // The rest still works on a mixed selection.
  expect(button("Precio").disabled).toBe(false);
  expect(button("Descuento").disabled).toBe(false);
});

it("sets one price and clears the selection", async () => {
  actions.bulkSetProductPrice.mockResolvedValue({
    success: true,
    message: "ok",
    changed: 2,
  });
  const onClear = renderBar([tote, sticker]);

  fireEvent.click(button("Precio"));
  const dialog = screen.getByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText("Precio nuevo (Bs)"), {
    target: { value: "49,50" },
  });
  fireEvent.click(
    within(dialog).getByRole("button", { name: "Aplicar a 2 productos" }),
  );

  await waitFor(() =>
    expect(actions.bulkSetProductPrice).toHaveBeenCalledWith({
      ids: [1, 2],
      price: 49.5,
    }),
  );
  await waitFor(() => expect(onClear).toHaveBeenCalled());
});

it("previews a discount and refuses one that zeroes a selected product", () => {
  renderBar([tote, sticker]);
  fireEvent.click(button("Descuento"));
  const dialog = within(screen.getByRole("dialog"));
  const apply = () =>
    dialog.getByRole("button", {
      name: "Aplicar a 2 productos",
    }) as HTMLButtonElement;

  fireEvent.change(dialog.getByLabelText("Descuento"), {
    target: { value: "25" },
  });
  // 25% off Bs120 and Bs20.
  expect(dialog.getByText("Bs90")).toBeTruthy();
  expect(dialog.getByText("Bs15")).toBeTruthy();
  expect(apply().disabled).toBe(false);

  // Bs25 off: more than the Bs20 sticker costs.
  fireEvent.click(dialog.getByRole("button", { name: "Monto en bolivianos" }));
  expect(dialog.getByText(/dejaría en Bs0 a "Sticker holo"/)).toBeTruthy();
  expect(apply().disabled).toBe(true);
  expect(actions.bulkSetProductDiscount).not.toHaveBeenCalled();
});

it("sends the discount with its window", async () => {
  actions.bulkSetProductDiscount.mockResolvedValue({
    success: true,
    message: "ok",
    changed: 1,
  });
  renderBar([tote]);
  fireEvent.click(button("Descuento"));
  const dialog = within(screen.getByRole("dialog"));

  fireEvent.change(dialog.getByLabelText("Descuento"), {
    target: { value: "20" },
  });
  fireEvent.change(dialog.getByLabelText("Empieza"), {
    target: { value: "2026-12-01T00:00" },
  });
  fireEvent.change(dialog.getByLabelText("Termina"), {
    target: { value: "2026-12-24T23:59" },
  });
  fireEvent.click(dialog.getByRole("button", { name: "Aplicar a 1 producto" }));

  await waitFor(() =>
    expect(actions.bulkSetProductDiscount).toHaveBeenCalledWith({
      ids: [1],
      discount: 20,
      discountUnit: "percentage",
      startsAt: "2026-12-01T00:00",
      endsAt: "2026-12-24T23:59",
    }),
  );
});

it("marks the selection as featured, and removes it", async () => {
  actions.bulkSetProductFeatured.mockResolvedValue({
    success: true,
    message: "ok",
    changed: 2,
  });
  const onClear = renderBar([tote, paper]);

  fireEvent.click(button("Destacar"));
  await waitFor(() =>
    expect(actions.bulkSetProductFeatured).toHaveBeenLastCalledWith({
      ids: [1, 3],
      isFeatured: true,
    }),
  );
  await waitFor(() => expect(onClear).toHaveBeenCalledTimes(1));

  fireEvent.click(button("Quitar destacado"));
  await waitFor(() =>
    expect(actions.bulkSetProductFeatured).toHaveBeenLastCalledWith({
      ids: [1, 3],
      isFeatured: false,
    }),
  );
});

it("asks before deleting", async () => {
  actions.bulkDeleteProducts.mockResolvedValue({
    success: true,
    message: "ok",
  });
  renderBar([tote, sticker]);

  fireEvent.click(button("Eliminar"));
  expect(actions.bulkDeleteProducts).not.toHaveBeenCalled();
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", {
      name: "Eliminar 2 productos",
    }),
  );
  await waitFor(() =>
    expect(actions.bulkDeleteProducts).toHaveBeenCalledWith([1, 2]),
  );
});

it("lets the phone grid select cards and offers the same actions", () => {
  render(
    <ProductsCardGrid
      products={[tote, sticker, paper]}
      categoryScope="all"
      categories={categories}
      collections={collections}
      initialFilters={{ productCategory: [], stock: [] }}
    />,
  );
  expect(screen.queryByRole("region")).toBeNull();

  fireEvent.click(
    screen.getByRole("checkbox", { name: "Seleccionar Sticker holo" }),
  );
  expect(screen.getByText("1 seleccionado")).toBeTruthy();
  expect(button("Acciones")).toBeTruthy();

  fireEvent.click(button("Seleccionar todos"));
  expect(screen.getByText("3 seleccionados")).toBeTruthy();

  fireEvent.click(button("Quitar selección"));
  expect(screen.queryByText(/seleccionado/)).toBeNull();
});

it("filters the phone grid by search and by an incoming stock filter", () => {
  render(
    <ProductsCardGrid
      products={[tote, sticker, paper]}
      categoryScope="all"
      categories={categories}
      collections={collections}
      initialFilters={{ productCategory: [], stock: ["low"] }}
    />,
  );
  // Only the sold-out sticker is at or under its threshold.
  expect(screen.getByText("1 de 3 productos")).toBeTruthy();
  expect(screen.getByText("Sticker holo")).toBeTruthy();
  expect(screen.queryByText("Totebag negra")).toBeNull();

  fireEvent.change(
    screen.getByRole("searchbox", { name: "Buscar productos" }),
    {
      target: { value: "papel" },
    },
  );
  expect(screen.getByText(/Ningún producto coincide/)).toBeTruthy();
});
