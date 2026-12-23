// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { deleteSurveyLinkText } from "@/app/components/surveys/admin/delete-survey-link-dialog";
import {
  SURVEY_BUILTIN_NOTE,
  SURVEY_REFUSED_NOTE,
} from "@/app/components/surveys/admin/survey-link-card";
import SurveyLinksManager from "@/app/components/surveys/admin/survey-links-manager";
import { createSurveyLink } from "@/app/lib/surveys/actions";
import type { SurveyLinkRow } from "@/app/lib/surveys/definitions";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("@/app/hooks/use-media-query", () => ({ useMediaQuery: () => true }));
vi.mock("@/app/lib/surveys/actions", () => ({
  createSurveyLink: vi.fn(),
  updateSurveyLinkUrl: vi.fn(),
  deleteSurveyLink: vi.fn(),
}));

const STORED: SurveyLinkRow = {
  id: 7,
  slug: "feria-de-otono-2027",
  url: "https://docs.google.com/forms/d/e/abc/viewform",
  source: "stored",
  allowed: true,
  updatedAt: new Date("2026-12-22T12:00:00Z"),
};
const BUILTIN: SurveyLinkRow = {
  id: null,
  slug: "calurosa-navidad-2026",
  url: "https://docs.google.com/forms/d/e/xyz/viewform",
  source: "builtin",
  allowed: true,
  updatedAt: null,
};

describe("SurveyLinksManager", () => {
  afterEach(() => {
    cleanup();
  });

  it("says so when there is none, and offers to add one", () => {
    render(<SurveyLinksManager links={[]} />);
    expect(screen.getByText(/Todavía no hay enlaces de encuesta/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Nuevo enlace" }));
    expect(screen.getByLabelText("Nombre del enlace")).toBeTruthy();
    expect(screen.getByLabelText("Enlace del formulario")).toBeTruthy();
  });

  it("shows each link's Glitter address and where it leads", () => {
    render(<SurveyLinksManager links={[STORED, BUILTIN]} />);
    expect(screen.getByText("/survey/feria-de-otono-2027")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: STORED.url }).getAttribute("href"),
    ).toBe(STORED.url);
    expect(screen.queryByText(SURVEY_REFUSED_NOTE)).toBeNull();
  });

  it("keeps a link from the code undeletable, with the reason, but changeable", () => {
    render(<SurveyLinksManager links={[BUILTIN]} />);
    expect(screen.getByText(SURVEY_BUILTIN_NOTE)).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Eliminar" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Cambiar formulario" }));
    // Its name is fixed: only the form is asked for.
    expect(screen.queryByLabelText("Nombre del enlace")).toBeNull();
    expect(
      (screen.getByLabelText("Enlace del formulario") as HTMLInputElement)
        .value,
    ).toBe(BUILTIN.url);
  });

  it("warns about a stored address the site no longer follows", () => {
    render(<SurveyLinksManager links={[{ ...STORED, allowed: false }]} />);
    expect(screen.getByRole("alert").textContent).toBe(SURVEY_REFUSED_NOTE);
  });

  it("says what deleting does before doing it", () => {
    render(<SurveyLinksManager links={[STORED]} />);
    fireEvent.click(screen.getByRole("button", { name: "Eliminar" }));
    expect(
      screen.getByText(deleteSurveyLinkText(STORED.slug, false)),
    ).toBeTruthy();
    expect(deleteSurveyLinkText(STORED.slug, false)).toContain(
      "inicio del sitio",
    );
    expect(deleteSurveyLinkText(BUILTIN.slug, true)).toContain(
      "viene incluido",
    );
  });

  it("stays open while a save is in flight, so its answer cannot close another link's", async () => {
    let answer: (result: { success: true; message: string }) => void = () => {};
    vi.mocked(createSurveyLink).mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    render(<SurveyLinksManager links={[STORED]} />);
    fireEvent.click(screen.getByRole("button", { name: "Nuevo enlace" }));
    fireEvent.change(screen.getByLabelText("Nombre del enlace"), {
      target: { value: "otra-feria" },
    });
    fireEvent.change(screen.getByLabelText("Enlace del formulario"), {
      target: { value: STORED.url },
    });
    fireEvent.submit(
      screen.getByLabelText("Nombre del enlace").closest("form")!,
    );
    await waitFor(() => expect(createSurveyLink).toHaveBeenCalledTimes(1));

    // Escape, the close button: nothing dismisses it until the save answers.
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: "Escape",
    });
    fireEvent.click(screen.getByRole("button", { name: /close|cerrar/i }));
    expect(screen.getByLabelText("Nombre del enlace")).toBeTruthy();

    await act(async () => {
      answer({ success: true, message: "Enlace creado." });
    });
    await waitFor(() =>
      expect(screen.queryByLabelText("Nombre del enlace")).toBeNull(),
    );
  });
});
