// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { VisitorAudienceCard } from "@/app/components/comunicados/admin/composer/audience-kind-card";
import { VISITOR_TOO_LARGE_TEXT } from "@/app/components/comunicados/admin/composer/composer-copy";
import {
  composerFieldsOf,
  draftFieldsOf,
} from "@/app/components/comunicados/admin/composer/types";
import type { VisitorScopeFields } from "@/app/components/comunicados/admin/composer/visitor-scope-picker";
import type { ComunicadoAudiencePreview } from "@/app/lib/comunicados/audience";

const FESTIVAL = {
  id: 491,
  name: "Glitter ¡Calurosa Navidad! Edición especial de fin de año 2026",
};

const PREVIEW = {
  matched: 320,
  eligible: 300,
  willReceive: 300,
  skipped: [{ reason: "Se dio de baja de las novedades", count: 20 }],
  skippedTotal: 20,
  narrowed: false,
  tooLarge: false,
} as unknown as ComunicadoAudiencePreview;

function renderCard(
  scope: Partial<VisitorScopeFields>,
  preview: ComunicadoAudiencePreview | null = PREVIEW,
  previewStale = false,
) {
  const onScopeChange = vi.fn();
  render(
    <VisitorAudienceCard
      scope={{
        visitorScope: "all",
        visitorFestivalId: null,
        visitorSurvey: false,
        ...scope,
      }}
      festivals={[FESTIVAL]}
      onScopeChange={onScopeChange}
      preview={preview}
      previewStale={previewStale}
      previewError={null}
      onRetryPreview={vi.fn()}
      env="production"
    />,
  );
  return { onScopeChange };
}

describe("VisitorAudienceCard (§L8)", () => {
  afterEach(() => {
    cleanup();
  });

  it("opens on every visitor, with no festival or survey to set", () => {
    renderCard({});
    expect(
      screen
        .getByRole("radio", { name: "Todos los visitantes y compradores" })
        .getAttribute("aria-checked"),
    ).toBe("true");
    expect(
      screen.getByText(
        "Todos los festivales, una vez por dirección de correo.",
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(/no lo reciben; los contactos de antes/),
    ).toBeTruthy();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("offers the check-in audience, and asks for its festival before counting", () => {
    const { onScopeChange } = renderCard({});
    fireEvent.click(
      screen.getByRole("radio", {
        name: "Quienes hicieron check-in en un festival",
      }),
    );
    expect(onScopeChange).toHaveBeenCalledWith({
      visitorScope: "festival_checkin",
    });

    cleanup();
    // No festival is preselected, and nothing is counted without one.
    renderCard({ visitorScope: "festival_checkin" }, null);
    expect(screen.getByRole("combobox").textContent).toContain(
      "Elegí un festival",
    );
    expect(
      screen.getByText(
        "Elegí un festival para ver a cuántas direcciones les llega.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/Pueden recibirlo hoy/)).toBeNull();
    expect(screen.queryByText(/Todos los festivales/)).toBeNull();
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe(
      "false",
    );
  });

  it("names the festival in full and explains the survey's consent rule", () => {
    const { onScopeChange } = renderCard({
      visitorScope: "festival_checkin",
      visitorFestivalId: FESTIVAL.id,
      visitorSurvey: true,
    });
    expect(
      screen.getByText(`Quienes hicieron check-in en ${FESTIVAL.name}`),
    ).toBeTruthy();
    expect(screen.getByText(/Pueden recibirlo hoy: 300/)).toBeTruthy();
    expect(
      screen.getByText(/Por ser una encuesta, también la reciben/),
    ).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/entradas/i);

    fireEvent.click(
      screen.getByRole("switch", {
        name: "Es una encuesta sobre este festival",
      }),
    );
    expect(onScopeChange).toHaveBeenCalledWith({ visitorSurvey: false });
  });

  it("shows no number or warning of an earlier choice while recounting", () => {
    const scope = {
      visitorScope: "festival_checkin" as const,
      visitorFestivalId: FESTIVAL.id,
    };
    const tooLarge = { ...PREVIEW, tooLarge: true };
    renderCard(scope, tooLarge);
    expect(screen.getByText(VISITOR_TOO_LARGE_TEXT)).toBeTruthy();

    cleanup();
    renderCard(scope, tooLarge, true);
    expect(screen.getByText("Contando…")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/300|320/);
    expect(screen.queryByText(/Se dio de baja/)).toBeNull();
    expect(screen.queryByText(VISITOR_TOO_LARGE_TEXT)).toBeNull();
  });
});

describe("the composer's stored visitor scope (§L8)", () => {
  const draft = {
    id: 1,
    version: 1,
    title: "",
    doc: [],
    actionLabel: null,
    actionPath: null,
    previewText: null,
    sendEmail: true,
    sendPush: false,
    audienceKind: "visitors" as const,
    visitorScope: "festival_checkin" as const,
    visitorFestivalId: 491,
    visitorSurvey: true,
    audience: { festivals: [], lists: [], people: [] },
    audienceUnreadable: false,
    essential: false,
    essentialReason: null,
    scheduleMissedDetail: null,
    scheduleMissed: false,
  };

  it("always saves all three fields, and clears the festival off a check-in", () => {
    const fields = composerFieldsOf(draft);
    expect(draftFieldsOf(fields)).toMatchObject({
      visitorScope: "festival_checkin",
      visitorFestivalId: 491,
      visitorSurvey: true,
    });
    // Back on "Todos" the composer remembers them, but stores none.
    expect(draftFieldsOf({ ...fields, visitorScope: "all" })).toMatchObject({
      visitorScope: "all",
      visitorFestivalId: null,
      visitorSurvey: false,
    });
  });
});
