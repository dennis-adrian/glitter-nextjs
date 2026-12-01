import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";

const { saveCategory, saveCollection, push, refresh } = vi.hoisted(() => ({
  saveCategory: vi.fn(),
  saveCollection: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("@/app/lib/products/ordering", () => ({
  saveCategoryProductOrder: saveCategory,
  saveCollectionProductOrder: saveCollection,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh }),
}));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

import type {
  ShowcaseContext,
  ShowcaseContextGroup,
  ShowcaseProduct,
} from "@/app/lib/products/ordering-definitions";
import ShowcaseOrderEditor from "./showcase-order-editor";

const category: ShowcaseContext = {
  kind: "category",
  storeCategory: "merch",
  productCategoryId: 7,
};
const collection: ShowcaseContext = { kind: "collection", collectionId: 3 };
const groups: ShowcaseContextGroup[] = [
  {
    label: "Tiendita",
    options: [{ context: category, label: "Totebags", productCount: 3 }],
  },
  {
    label: "Colecciones",
    options: [{ context: collection, label: "Clásicos", productCount: 3 }],
  },
];
const products: ShowcaseProduct[] = [
  {
    id: 1,
    name: "Tote azul",
    imageUrl: null,
    isVisible: true,
    outOfStock: false,
  },
  {
    id: 2,
    name: "Tote rojo",
    imageUrl: null,
    isVisible: false,
    outOfStock: true,
  },
  {
    id: 3,
    name: "Tote verde",
    imageUrl: null,
    isVisible: true,
    outOfStock: false,
  },
];

function names() {
  return screen
    .getAllByRole("listitem")
    .map((item) => item.querySelector("p")?.textContent);
}

beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("lists the products in order with their position and state notes", () => {
  render(
    <ShowcaseOrderEditor
      groups={groups}
      context={category}
      products={products}
    />,
  );
  expect(names()).toEqual([
    "Posición 1: Tote azul",
    "Posición 2: Tote rojo",
    "Posición 3: Tote verde",
  ]);
  expect(screen.getByText("Oculto · Agotado")).toBeTruthy();
  expect(screen.getByText("No hay cambios para guardar.")).toBeTruthy();
  expect(
    (screen.getByRole("button", { name: "Guardar orden" }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  // Ends that cannot move further say so instead of disappearing.
  expect(
    screen
      .getByRole("button", { name: "Mover Tote azul al principio" })
      .getAttribute("aria-disabled"),
  ).toBe("true");
  expect(
    screen
      .getByRole("button", { name: "Mover Tote verde al final" })
      .getAttribute("aria-disabled"),
  ).toBe("true");
});

it("moves a product to either end, announces it, and undoes the change", () => {
  render(
    <ShowcaseOrderEditor
      groups={groups}
      context={category}
      products={products}
    />,
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Mover Tote verde al principio" }),
  );
  expect(names()).toEqual([
    "Posición 1: Tote verde",
    "Posición 2: Tote azul",
    "Posición 3: Tote rojo",
  ]);
  expect(
    screen
      .getByText("Tote verde pasó a la posición 1 de 3.")
      .getAttribute("aria-live"),
  ).toBe("polite");
  expect(screen.getByText("Tenés cambios sin guardar.")).toBeTruthy();

  fireEvent.click(
    screen.getByRole("button", { name: "Mover Tote azul al final" }),
  );
  expect(names()).toEqual([
    "Posición 1: Tote verde",
    "Posición 2: Tote rojo",
    "Posición 3: Tote azul",
  ]);

  fireEvent.click(screen.getByRole("button", { name: "Deshacer cambios" }));
  expect(names()).toEqual([
    "Posición 1: Tote azul",
    "Posición 2: Tote rojo",
    "Posición 3: Tote verde",
  ]);
  expect(screen.getByText("No hay cambios para guardar.")).toBeTruthy();
});

it("saves a category's order with every id in its new position", async () => {
  saveCategory.mockResolvedValue({ success: true, message: "Orden guardado." });
  render(
    <ShowcaseOrderEditor
      groups={groups}
      context={category}
      products={products}
    />,
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Mover Tote rojo al principio" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Guardar orden" }));
  await waitFor(() =>
    expect(saveCategory).toHaveBeenCalledWith({
      storeCategory: "merch",
      productCategoryId: 7,
      orderedIds: [2, 1, 3],
    }),
  );
  await waitFor(() =>
    expect(screen.getByText("No hay cambios para guardar.")).toBeTruthy(),
  );
  expect(names()[0]).toBe("Posición 1: Tote rojo");
  expect(saveCollection).not.toHaveBeenCalled();
});

it("saves a collection through its own action", async () => {
  saveCollection.mockResolvedValue({
    success: true,
    message: "Orden guardado.",
  });
  render(
    <ShowcaseOrderEditor
      groups={groups}
      context={collection}
      products={products}
    />,
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Mover Tote azul al final" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Guardar orden" }));
  await waitFor(() =>
    expect(saveCollection).toHaveBeenCalledWith({
      collectionId: 3,
      orderedIds: [2, 3, 1],
    }),
  );
});

it("blocks saving and offers a reload when the products changed meanwhile", async () => {
  saveCategory.mockResolvedValue({
    success: false,
    stale: true,
    message: "Los productos cambiaron. Recargá la página y probá de nuevo.",
  });
  render(
    <ShowcaseOrderEditor
      groups={groups}
      context={category}
      products={products}
    />,
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Mover Tote verde al principio" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Guardar orden" }));
  await waitFor(() =>
    expect(
      screen.getByText("Los productos de esta lista cambiaron"),
    ).toBeTruthy(),
  );
  expect(
    (
      (await screen.findByRole("button", {
        name: "Guardar orden",
      })) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  expect(
    screen.getByText("Recargá los productos antes de guardar."),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Recargar productos" }));
  expect(refresh).toHaveBeenCalled();
});

it("warns before the tab closes only while the order is unsaved", () => {
  render(
    <ShowcaseOrderEditor
      groups={groups}
      context={category}
      products={products}
    />,
  );
  const clean = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(clean);
  expect(clean.defaultPrevented).toBe(false);

  fireEvent.click(
    screen.getByRole("button", { name: "Mover Tote verde al principio" }),
  );
  const dirty = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(dirty);
  expect(dirty.defaultPrevented).toBe(true);
});

it("explains an empty list instead of showing an empty grid", () => {
  render(
    <ShowcaseOrderEditor groups={groups} context={category} products={[]} />,
  );
  expect(
    screen.getByText("Esta lista todavía no tiene productos para ordenar."),
  ).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Guardar orden" })).toBeNull();
});
