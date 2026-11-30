// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { updateStand, toast } = vi.hoisted(() => ({
  updateStand: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

vi.mock("@/app/api/stands/actions", () => ({ updateStand }));
vi.mock("@/app/lib/festivals/stand-opened-notice-actions", () => ({
  fetchStandOpenedNoticePreview: vi.fn(),
  sendStandOpenedNotice: vi.fn(),
}));
vi.mock("@/app/hooks/use-media-query", () => ({ useMediaQuery: () => true }));
vi.mock("sonner", () => ({ toast }));

import type { StandWithReservationsWithParticipants } from "@/app/api/stands/definitions";
import StandEditFormDialog from "@/app/components/maps/admin/stand-manage/edit-form-dialog";

function stand(id: number, number: number) {
  return {
    id,
    label: "A",
    standNumber: number,
    status: "disabled",
    price: 0,
    standCategory: "illustration",
  } as unknown as StandWithReservationsWithParticipants;
}

const opening = {
  festivalId: 3,
  stands: [
    { id: 1, label: "A1", category: "illustration", triggers: ["enabled"] },
  ],
  receipt: "signed",
};

/** The table's wiring: it opens the dialog for a stand, the dialog closes. */
function Harness() {
  const [current, setCurrent] =
    useState<StandWithReservationsWithParticipants | null>(stand(1, 1));
  const [open, setOpen] = useState(true);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setCurrent(stand(2, 2));
          setOpen(true);
        }}
      >
        editar otro
      </button>
      <button
        type="button"
        onClick={() => {
          setCurrent(stand(1, 1));
          setOpen(true);
        }}
      >
        editar el mismo
      </button>
      <StandEditFormDialog
        stand={current}
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setCurrent(null);
        }}
      />
    </>
  );
}

describe("StandEditFormDialog", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("offers the notice after a save that opened the stand", async () => {
    updateStand.mockResolvedValue({
      success: true,
      message: "Espacio actualizado con éxito",
      opening,
    });
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByText("Espacio guardado")).toBeTruthy();
    expect(
      screen.getByRole("checkbox", {
        name: "Avisar a los participantes que pueden reservarlo",
      }),
    ).toBeTruthy();
  });

  it("offers nothing when the editor was closed before the save answered", async () => {
    let answer: (value: unknown) => void = () => {};
    updateStand.mockImplementation(
      () => new Promise((resolve) => (answer = resolve)),
    );
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(updateStand).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    answer({
      success: true,
      message: "Espacio actualizado con éxito",
      opening,
    });
    await waitFor(() => expect(toast.success).toHaveBeenCalled());

    // Reopened, for another stand: the edit form, not a stale offer.
    fireEvent.click(screen.getByRole("button", { name: "editar otro" }));
    expect(await screen.findByText("Editar espacio")).toBeTruthy();
    expect(screen.queryByText("Espacio guardado")).toBeNull();
  });

  it("offers nothing when the same stand is reopened after a late save", async () => {
    let answer: (value: unknown) => void = () => {};
    updateStand.mockImplementation(
      () => new Promise((resolve) => (answer = resolve)),
    );
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(updateStand).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    answer({
      success: true,
      message: "Espacio actualizado con éxito",
      opening,
    });
    await waitFor(() => expect(toast.success).toHaveBeenCalled());

    // The same stand: only the closed session keeps the late offer out.
    fireEvent.click(screen.getByRole("button", { name: "editar el mismo" }));
    expect(await screen.findByText("Editar espacio")).toBeTruthy();
    expect(screen.queryByText("Espacio guardado")).toBeNull();
  });
});
