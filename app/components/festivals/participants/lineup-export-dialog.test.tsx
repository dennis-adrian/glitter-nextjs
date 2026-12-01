import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import LineupExportDialog from "@/app/components/festivals/participants/lineup-export-dialog";

vi.mock("@/app/hooks/use-media-query", () => ({
  useMediaQuery: () => true,
}));

afterEach(cleanup);

function open(isAdmin: boolean) {
  render(<LineupExportDialog festivalId={7} isAdmin={isAdmin} />);
  fireEvent.click(screen.getByRole("button", { name: "Exportar" }));
  return within(screen.getByRole("dialog"));
}

function downloadParams(dialog: ReturnType<typeof open>) {
  const href = dialog
    .getByRole("link", { name: /Descargar/ })
    .getAttribute("href")!;
  expect(href.startsWith("/dashboard/festivals/7/participants/export?")).toBe(
    true,
  );
  return new URLSearchParams(href.split("?")[1]);
}

describe("LineupExportDialog", () => {
  it("starts on the Line-up sheet's columns as .xlsx", () => {
    const params = downloadParams(open(true));
    expect(params.get("formato")).toBe("xlsx");
    expect(params.get("columnas")).toBe(
      "numero,participante,espacio,categoria,foto,observaciones",
    );
    expect(params.get("estados")).toBe("accepted,verification_payment,pending");
    expect(params.get("externos")).toBe("1");
  });

  it("follows the chosen columns, statuses and format", () => {
    const dialog = open(true);
    fireEvent.click(dialog.getByRole("checkbox", { name: "Observaciones" }));
    fireEvent.click(dialog.getByRole("checkbox", { name: "Correo" }));
    fireEvent.click(
      dialog.getByRole("checkbox", { name: "Pendiente de pago" }),
    );
    fireEvent.click(
      dialog.getByRole("checkbox", { name: "Incluir participantes externos" }),
    );
    fireEvent.click(dialog.getByRole("button", { name: "CSV (.csv)" }));
    const params = downloadParams(dialog);
    expect(params.get("formato")).toBe("csv");
    expect(params.get("columnas")).toBe(
      "numero,participante,espacio,categoria,foto,correo",
    );
    expect(params.get("estados")).toBe("accepted,verification_payment");
    expect(params.get("externos")).toBe("0");
  });

  it("does not offer contact columns to a festival admin", () => {
    const dialog = open(false);
    expect(dialog.queryByRole("checkbox", { name: "Correo" })).toBeNull();
    expect(dialog.queryByRole("checkbox", { name: "Teléfono" })).toBeNull();
    expect(dialog.getByRole("checkbox", { name: "Instagram" })).toBeTruthy();
  });

  it("has nothing to download without a column", () => {
    const dialog = open(false);
    for (const name of [
      "#",
      "Participante",
      "Espacio",
      "Categoría",
      "URL foto de perfil",
      "Observaciones",
    ]) {
      fireEvent.click(dialog.getByRole("checkbox", { name }));
    }
    expect(dialog.queryByRole("link", { name: /Descargar/ })).toBeNull();
    expect(
      dialog
        .getByRole("button", { name: /Descargar/ })
        .hasAttribute("disabled"),
    ).toBe(true);
  });
});
