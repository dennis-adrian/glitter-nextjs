import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import VolunteerListControls from "@/app/components/volunteers/admin/tasks/list-controls";
import {
  NO_VOLUNTEER_LIST_FILTERS,
  VOLUNTEER_REVIEW_SORTS,
  type VolunteerListFilters,
} from "@/app/lib/volunteers/admin-list-filters";

const options = {
  roles: [
    { id: 1, label: "Fotos y redes" },
    { id: 2, label: "Montaje" },
  ],
  shifts: [{ id: 7, label: "Sáb 19 · 10:00–14:00", detail: "Festival" }],
};

function setup(filters: Partial<VolunteerListFilters> = {}, people = false) {
  const onChange = vi.fn();
  const props = {
    sort: "antiguas" as const,
    sorts: VOLUNTEER_REVIEW_SORTS,
    options,
    people,
    onChange,
  };
  const view = render(
    <VolunteerListControls
      {...props}
      filters={{ ...NO_VOLUNTEER_LIST_FILTERS, ...filters }}
    />,
  );
  const show = (next: Partial<VolunteerListFilters>) =>
    view.rerender(
      <VolunteerListControls
        {...props}
        filters={{ ...NO_VOLUNTEER_LIST_FILTERS, ...next }}
      />,
    );
  return { onChange, show };
}

const lastFilters = (onChange: ReturnType<typeof vi.fn>) =>
  onChange.mock.calls.at(-1)![0].filters as VolunteerListFilters;

/** Lets the typing delay run. */
async function settle() {
  await act(async () => {
    vi.advanceTimersByTime(350);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("VolunteerListControls", () => {
  it("searches once typing rests, as a typed change", async () => {
    const { onChange } = setup();
    const box = screen.getByRole("searchbox", {
      name: "Buscar por nombre o correo",
    });
    fireEvent.change(box, { target: { value: "ana" } });
    fireEvent.change(box, { target: { value: "  ana   mamani " } });
    expect(onChange).not.toHaveBeenCalled();
    await settle();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0]![1]).toBe("typed");
    expect(lastFilters(onChange).query).toBe("ana mamani");
  });

  it("keeps what is being typed while the URL catches up, and follows a clear from outside", async () => {
    const { show } = setup();
    const box = screen.getByRole<HTMLInputElement>("searchbox");
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: "ana m" } });
    // The list answers the first letters after more were typed.
    show({ query: "ana" });
    expect(box.value).toBe("ana m");
    fireEvent.blur(box);
    show({});
    expect(box.value).toBe("");
  });

  it("builds each change on the one before it, before the list has followed", () => {
    const { onChange } = setup();
    fireEvent.click(screen.getByRole("button", { name: /Filtros/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Fotos y redes" }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Sáb 19/ }));
    fireEvent.click(screen.getByRole("button", { name: "Dejó un enlace" }));
    expect(lastFilters(onChange)).toMatchObject({
      roleIds: [1],
      shiftIds: [7],
      link: "si",
    });
    expect(onChange.mock.calls.at(-1)![1]).toBe("picked");
    // The count and the chips show it at once.
    expect(
      screen.getByRole("button", { name: "Filtros, 3 activos" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: /Quitar el filtro Con enlace/ }),
    ).toBeTruthy();
  });

  it("takes one filter off from its chip, and all of them but the search", () => {
    const { onChange } = setup({
      query: "ana",
      ageMin: 18,
      ageMax: 25,
      skills: ["photography", "events"],
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Quitar el filtro 18 a 25 años/ }),
    );
    expect(lastFilters(onChange)).toMatchObject({
      query: "ana",
      ageMin: null,
      ageMax: null,
      skills: ["photography", "events"],
    });
    fireEvent.click(screen.getByRole("button", { name: /Filtros/ }));
    fireEvent.click(screen.getByRole("button", { name: "Quitar los filtros" }));
    expect(lastFilters(onChange)).toEqual({
      ...NO_VOLUNTEER_LIST_FILTERS,
      query: "ana",
    });
  });

  it("applies an age range once typing rests", async () => {
    const { onChange } = setup();
    fireEvent.click(screen.getByRole("button", { name: /Filtros/ }));
    fireEvent.change(screen.getByLabelText("De"), { target: { value: "20x" } });
    fireEvent.change(screen.getByLabelText("a"), { target: { value: "24" } });
    await settle();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(lastFilters(onChange)).toMatchObject({ ageMin: 20, ageMax: 24 });
  });

  it("offers whether they hold shifts only for accepted people", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: /Filtros/ }));
    expect(screen.queryByText("Turnos asignados")).toBeNull();
    cleanup();
    const { onChange } = setup({}, true);
    fireEvent.click(screen.getByRole("button", { name: /Filtros/ }));
    fireEvent.click(screen.getByRole("button", { name: "Sin turnos" }));
    expect(lastFilters(onChange).assigned).toBe("sin");
  });
});
