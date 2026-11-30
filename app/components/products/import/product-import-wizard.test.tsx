import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type {
  ImportReview,
  ReviewedRow,
} from "@/app/lib/products/import/definitions";

const actions = vi.hoisted(() => ({
  reviewProductImport: vi.fn(),
  importProducts: vi.fn(),
  attachImportedProductImages: vi.fn(),
  copyImportedProductImageUrls: vi.fn(),
}));
const upload = vi.hoisted(() => ({ startUpload: vi.fn() }));
const downloads = vi.hoisted(() => ({ downloadTextFile: vi.fn() }));

vi.mock("@/app/lib/products/import/actions", () => actions);
vi.mock("@/app/vendors/uploadthing", () => ({
  useUploadThing: () => ({ startUpload: upload.startUpload }),
}));
vi.mock("@/app/lib/products/import/download", () => downloads);
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import ProductImportWizard from "./product-import-wizard";

function reviewedRow(overrides: Partial<ReviewedRow>): ReviewedRow {
  return {
    line: 2,
    name: "Tote",
    slug: "tote",
    outcome: "new",
    errors: [],
    warnings: [],
    changes: [],
    storeCategory: "merch",
    categoryName: null,
    price: 120.5,
    stock: 3,
    fileCount: 0,
    copiesImageUrl: false,
    ...overrides,
  };
}

function reviewOf(
  rows: ReviewedRow[],
  images: ImportReview["images"] = { matched: [], unmatched: [] },
): ImportReview {
  const counts = { new: 0, update: 0, unchanged: 0, error: 0 };
  for (const row of rows) counts[row.outcome] += 1;
  return {
    rows,
    counts,
    images,
    productsWithFiles: new Set(images.matched.map((match) => match.slug)).size,
  };
}

function csvFile(text: string, name = "productos.csv") {
  return new File([text], name, { type: "text/csv" });
}

async function loadSheet(text: string) {
  const { container } = render(<ProductImportWizard categories={[]} />);
  const input = container.querySelector('input[type="file"]')!;
  fireEvent.change(input, { target: { files: [csvFile(text)] } });
  return container;
}

const SHEET = "Nombre;Precio;Proveedor\nTote;120,50;Acme\nSin precio;;Acme\n";

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(cleanup);

describe("ProductImportWizard", () => {
  it("refuses a sheet with only headers", async () => {
    await loadSheet("nombre,precio\n");
    expect(
      await screen.findByText(/solo tiene la fila de encabezados/),
    ).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Continuar" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it("refuses more than 500 rows", async () => {
    const rows = Array.from({ length: 501 }, (_, i) => `P${i},1`).join("\n");
    await loadSheet(`nombre,precio\n${rows}\n`);
    expect(await screen.findByText(/el máximo es 500/)).toBeTruthy();
  });

  it("blocks the columns step until nombre and precio are mapped", async () => {
    await loadSheet("Producto;Importe\nTote;120\n");
    expect(
      await screen.findByText(/1 fila · 1 columna reconocida/),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(
      await screen.findByText("Falta indicar qué columna es precio."),
    ).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Continuar" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(actions.reviewProductImport).not.toHaveBeenCalled();
  });

  it("walks from the sheet to a confirmed import", async () => {
    const review = reviewOf([
      reviewedRow({}),
      reviewedRow({
        line: 3,
        name: "Sin precio",
        slug: "sin-precio",
        outcome: "error",
        errors: ["Falta el precio."],
        price: null,
      }),
    ]);
    actions.reviewProductImport.mockResolvedValue({ success: true, review });
    actions.importProducts.mockResolvedValue({
      success: true,
      created: 1,
      updated: 0,
      products: [
        { line: 2, productId: 7, slug: "tote", name: "Tote", imageUrl: null },
      ],
      images: { matched: [], unmatched: [] },
    });

    await loadSheet(SHEET);
    expect(
      await screen.findByText(/2 filas · 2 columnas reconocidas/),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

    // Columnas: the unknown header is listed and flagged.
    expect(await screen.findByText("Proveedor")).toBeTruthy();
    expect(screen.getByText("No reconocimos este encabezado.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

    // Only mapped columns travel, keyed by field, with their sheet rows.
    await waitFor(() =>
      expect(actions.reviewProductImport).toHaveBeenCalledWith({
        rows: [
          { line: 2, values: { name: "Tote", price: "120,50" } },
          { line: 3, values: { name: "Sin precio", price: "" } },
        ],
        options: { createHidden: true, updateExisting: false },
        imageFileNames: [],
      }),
    );

    fireEvent.click(
      await screen.findByRole("button", { name: "Continuar sin fotos" }),
    );

    // Revisar: outcomes, reasons and a button that says what it will do.
    expect(await screen.findByText("Falta el precio.")).toBeTruthy();
    expect(screen.getByText("Bs120.50")).toBeTruthy();
    const confirm = screen.getByRole("button", { name: "Crear 1 producto" });

    fireEvent.click(screen.getByRole("button", { name: /Descargar errores/ }));
    const [fileName, csv] = downloads.downloadTextFile.mock.calls[0];
    expect(fileName).toBe("productos-errores.csv");
    // The original cells, the ignored column included, in the file's own
    // delimiter, plus why the row failed.
    expect(csv).toBe(
      "﻿Nombre;Precio;Proveedor;error\r\nSin precio;;Acme;Falta el precio.\r\n",
    );

    fireEvent.click(confirm);
    await waitFor(() =>
      expect(actions.importProducts).toHaveBeenCalledWith(
        expect.objectContaining({ expected: { create: 1, update: 0 } }),
      ),
    );
    expect(await screen.findByText("Importación terminada")).toBeTruthy();
    expect(screen.getByText("1 producto creado")).toBeTruthy();
    expect(upload.startUpload).not.toHaveBeenCalled();
  });

  it("re-reviews when updating existing products is switched on", async () => {
    actions.reviewProductImport
      .mockResolvedValueOnce({
        success: true,
        review: reviewOf([
          reviewedRow({ outcome: "error", errors: ["Ya existe."] }),
        ]),
      })
      .mockResolvedValueOnce({
        success: true,
        review: reviewOf([
          reviewedRow({
            outcome: "update",
            changes: ["Precio: Bs100 → Bs120"],
          }),
        ]),
      });

    await loadSheet("nombre,precio\nTote,120\n");
    fireEvent.click(await screen.findByRole("button", { name: "Continuar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Continuar" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Continuar sin fotos" }),
    );

    // Nothing to import: the button is disabled and says why.
    expect(
      await screen.findByText(/Ninguna fila se puede importar/),
    ).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Importar" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);

    fireEvent.click(
      screen.getByRole("switch", { name: "Actualizar los que ya existen" }),
    );
    expect(
      await screen.findByRole("button", { name: "Actualizar 1 producto" }),
    ).toBeTruthy();
    expect(actions.reviewProductImport).toHaveBeenLastCalledWith(
      expect.objectContaining({
        options: { createHidden: true, updateExisting: true },
      }),
    );
  });

  it("uploads matched photos after the products and reports the ones that fail", async () => {
    const images = {
      matched: [
        { fileName: "tote.jpg", slug: "tote", position: 1 },
        { fileName: "tote-2.jpg", slug: "tote", position: 2 },
      ],
      unmatched: ["suelta.jpg"],
    };
    const review = reviewOf(
      [
        reviewedRow({ fileCount: 2 }),
        reviewedRow({
          line: 3,
          name: "Pin",
          slug: "pin",
          copiesImageUrl: true,
        }),
      ],
      images,
    );
    actions.reviewProductImport.mockResolvedValue({ success: true, review });
    actions.importProducts.mockResolvedValue({
      success: true,
      created: 2,
      updated: 0,
      products: [
        { line: 2, productId: 7, slug: "tote", name: "Tote", imageUrl: null },
        {
          line: 3,
          productId: 8,
          slug: "pin",
          name: "Pin",
          imageUrl: "https://x.test/pin.jpg",
        },
      ],
      images,
    });
    actions.copyImportedProductImageUrls.mockResolvedValue({
      success: true,
      results: [{ productId: 8, ok: false, reason: "No se pudo leer." }],
    });
    upload.startUpload.mockImplementation(async (files: File[]) =>
      files.map((file, index) => ({
        name: file.name,
        serverData: { imageId: 100 + index, imageUrl: "https://utfs.io/f/x" },
      })),
    );
    actions.attachImportedProductImages.mockResolvedValue({
      success: true,
      attached: 2,
      failed: [],
    });

    const container = await loadSheet(
      "nombre,precio,imagen_url\nTote,1,\nPin,1,https://x.test/pin.jpg\n",
    );
    fireEvent.click(await screen.findByRole("button", { name: "Continuar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Continuar" }));

    await screen.findByText("Sumá las fotos");
    const imageInput = container.querySelector('input[type="file"]')!;
    const jpg = (name: string, size = 10) =>
      new File([new Uint8Array(size)], name, { type: "image/jpeg" });
    fireEvent.change(imageInput, {
      target: {
        files: [
          jpg("tote-2.jpg"),
          jpg("tote.jpg"),
          jpg("suelta.jpg"),
          jpg("enorme.jpg", 4 * 1024 * 1024 + 1),
          new File(["x"], "notas.txt", { type: "text/plain" }),
        ],
      },
    });

    expect(
      await screen.findByText(/enorme.jpg: pesa más de 4 MB/),
    ).toBeTruthy();
    expect(screen.getByText(/notas.txt: no es una imagen/)).toBeTruthy();
    expect(
      await screen.findByText(
        /3 fotos elegidas · 2 emparejadas con 1 producto · 1 sin producto/,
      ),
    ).toBeTruthy();
    expect(actions.reviewProductImport).toHaveBeenLastCalledWith(
      expect.objectContaining({
        imageFileNames: ["tote-2.jpg", "tote.jpg", "suelta.jpg"],
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Crear 2 productos" }),
    );

    expect(await screen.findByText("Importación terminada")).toBeTruthy();
    // Main image first, the unmatched file never uploaded.
    expect(
      upload.startUpload.mock.calls[0][0].map((file: File) => file.name),
    ).toEqual(["tote.jpg", "tote-2.jpg"]);
    expect(actions.attachImportedProductImages).toHaveBeenCalledWith({
      slugs: ["tote", "pin"],
      images: [
        { imageId: 100, fileName: "tote.jpg" },
        { imageId: 101, fileName: "tote-2.jpg" },
      ],
    });
    expect(actions.copyImportedProductImageUrls).toHaveBeenCalledWith({
      items: [{ productId: 8, url: "https://x.test/pin.jpg" }],
    });
    expect(screen.getByText("2 fotos asociadas")).toBeTruthy();
    expect(screen.getByText("1 imagen no se pudo asociar")).toBeTruthy();
    expect(screen.getByText(/No se pudo leer\./)).toBeTruthy();
  });

  it("stays on the review, with the fresh one, when the server refuses", async () => {
    const review = reviewOf([reviewedRow({})]);
    actions.reviewProductImport.mockResolvedValue({ success: true, review });
    actions.importProducts.mockResolvedValue({
      success: false,
      message: "El catálogo cambió desde la revisión y no se importó nada.",
      review: reviewOf([
        reviewedRow({ outcome: "error", errors: ["Ya existe un producto."] }),
      ]),
    });

    await loadSheet("nombre,precio\nTote,120\n");
    fireEvent.click(await screen.findByRole("button", { name: "Continuar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Continuar" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Continuar sin fotos" }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Crear 1 producto" }),
    );

    expect(await screen.findByText(/El catálogo cambió/)).toBeTruthy();
    expect(screen.getByText("Ya existe un producto.")).toBeTruthy();
    expect(screen.queryByText("Importación terminada")).toBeNull();
  });
});
