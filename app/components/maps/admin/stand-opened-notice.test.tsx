// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { fetchStandOpenedNoticePreview, sendStandOpenedNotice, toast } =
  vi.hoisted(() => ({
    fetchStandOpenedNoticePreview: vi.fn(),
    sendStandOpenedNotice: vi.fn(),
    toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
  }));

vi.mock("@/app/lib/festivals/stand-opened-notice-actions", () => ({
  fetchStandOpenedNoticePreview,
  sendStandOpenedNotice,
}));
vi.mock("sonner", () => ({ toast }));

import { StandOpenedNoticePanel } from "@/app/components/maps/admin/stand-opened-notice";
import type { StandOpening } from "@/app/lib/stands/stand-openings";

const ALL = { email: true, inApp: true, push: true };

const opening: StandOpening = {
  festivalId: 3,
  stands: [
    {
      id: 11,
      label: "E12",
      category: "entrepreneurship",
      triggers: ["category_changed"],
    },
    { id: 12, label: "I4", category: "illustration", triggers: ["enabled"] },
  ],
  receipt: "signed-receipt",
};

function preview(overrides: Record<string, unknown> = {}) {
  return {
    success: true,
    preview: {
      kind: "ok",
      categories: [
        { category: "illustration", stands: 1, labels: ["I4"] },
        { category: "entrepreneurship", stands: 1, labels: ["E12"] },
      ],
      audiences: {
        terms_accepted: { recipients: 7, withPush: 2 },
        all_eligible: { recipients: 20, withPush: 5 },
      },
      recent: [],
      repeatWindowMinutes: 60,
      defaultChannels: ALL,
      ...overrides,
    },
  };
}

function renderPanel(onDone = vi.fn()) {
  render(<StandOpenedNoticePanel opening={opening} onDone={onDone} />);
  return onDone;
}

function notifyBox() {
  return screen.getByRole("checkbox", {
    name: "Avisar a los participantes que pueden reservarlo",
  });
}

describe("StandOpenedNoticePanel", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("is unticked by default and sends nothing when the admin is done", () => {
    const onDone = renderPanel();
    expect(notifyBox().getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText("Emprendimiento: E12")).toBeTruthy();
    expect(screen.getByText("Ilustración: I4")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Listo" }));
    expect(onDone).toHaveBeenCalledOnce();
    expect(fetchStandOpenedNoticePreview).not.toHaveBeenCalled();
    expect(sendStandOpenedNotice).not.toHaveBeenCalled();
  });

  it("shows who it reaches before sending, and sends once per tick", async () => {
    fetchStandOpenedNoticePreview.mockResolvedValue(preview());
    sendStandOpenedNotice.mockResolvedValue({
      success: true,
      alreadySent: false,
      recipients: 20,
      emails: 20,
      pushes: 5,
    });
    const onDone = renderPanel();

    fireEvent.click(notifyBox());
    expect(
      await screen.findByRole("button", { name: "Avisar a 7 personas" }),
    ).toBeTruthy();
    expect(screen.getByText(/· 20 personas/)).toBeTruthy();
    expect(fetchStandOpenedNoticePreview).toHaveBeenCalledWith({
      receipt: "signed-receipt",
    });
    fireEvent.click(
      screen.getByRole("radio", { name: /Todos los participantes/ }),
    );
    const confirm = screen.getByRole("button", {
      name: "Avisar a 20 personas",
    });
    fireEvent.click(confirm);
    fireEvent.click(confirm);

    await waitFor(() => expect(onDone).toHaveBeenCalled());
    const ids = new Set(
      sendStandOpenedNotice.mock.calls.map(([input]) => input.requestId),
    );
    expect(ids.size).toBe(1);
    // Only the save's signed receipt says which stands, never the browser.
    expect(sendStandOpenedNotice.mock.calls[0]![0]).toEqual({
      receipt: "signed-receipt",
      requestId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      audience: "all_eligible",
      channels: ALL,
      acknowledgedCampaignIds: [],
    });
  });

  it("says when nobody would be told, and cannot send", async () => {
    fetchStandOpenedNoticePreview.mockResolvedValue(
      preview({
        audiences: {
          terms_accepted: { recipients: 0, withPush: 0 },
          all_eligible: { recipients: 0, withPush: 0 },
        },
      }),
    );
    renderPanel();
    fireEvent.click(notifyBox());
    expect(
      await screen.findByText(/Nadie de este grupo puede reservar/),
    ).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Avisar" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it("warns when the same category was told recently", async () => {
    fetchStandOpenedNoticePreview.mockResolvedValue(
      preview({
        recent: [
          {
            campaignId: 9,
            trigger: "stand_opened",
            createdAt: new Date(Date.now() - 10 * 60_000),
            sentByName: "Ana Admin",
            categories: ["entrepreneurship"],
          },
        ],
      }),
    );
    renderPanel();
    fireEvent.click(notifyBox());
    expect(
      await screen.findByText(
        "Ya se avisó a Emprendimiento hace 10 minutos (Ana Admin).",
      ),
    ).toBeTruthy();
    // A warning, not a block.
    expect(
      (
        screen.getByRole("button", {
          name: "Avisar a 7 personas",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
  });

  it("says why when it can no longer be sent", async () => {
    fetchStandOpenedNoticePreview.mockResolvedValue({
      success: false,
      message:
        "El espacio ya no está disponible (alguien lo reservó o cambió): no se envió ningún aviso.",
    });
    renderPanel();
    fireEvent.click(notifyBox());
    expect(
      await screen.findByText(/El espacio ya no está disponible/),
    ).toBeTruthy();
    expect(screen.queryByLabelText("Calculando")).toBeNull();
  });

  it("keeps the dialog open after a failed send, so it can be retried", async () => {
    fetchStandOpenedNoticePreview.mockResolvedValue(preview());
    sendStandOpenedNotice.mockRejectedValue(new Error("network"));
    const onDone = renderPanel();
    fireEvent.click(notifyBox());
    await screen.findByRole("button", { name: "Avisar a 7 personas" });
    const confirm = screen.getByRole("button", {
      name: "Avisar a 7 personas",
    }) as HTMLButtonElement;
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "No se pudo enviar el aviso. El cambio del espacio ya quedó guardado; podés intentarlo de nuevo.",
      ),
    );
    expect(onDone).not.toHaveBeenCalled();
    await waitFor(() => expect(confirm.disabled).toBe(false));
  });

  it("shows a send that went out since the preview, and asks again with it acknowledged", async () => {
    fetchStandOpenedNoticePreview.mockResolvedValue(preview());
    const recent = {
      campaignId: 41,
      trigger: "manual",
      createdAt: new Date(Date.now() - 60_000),
      sentByName: "Beto Admin",
      categories: ["illustration"],
    };
    sendStandOpenedNotice
      .mockResolvedValueOnce({
        success: false,
        message: "Mientras tanto se envió otro aviso para esta categoría.",
        recent: [recent],
      })
      .mockResolvedValueOnce({
        success: true,
        alreadySent: false,
        recipients: 7,
        emails: 7,
        pushes: 2,
      });
    const onDone = renderPanel();
    fireEvent.click(notifyBox());
    const confirm = await screen.findByRole("button", {
      name: "Avisar a 7 personas",
    });

    fireEvent.click(confirm);
    expect(
      await screen.findByText(/Ya se avisó a Ilustración .*\(Beto Admin\)/),
    ).toBeTruthy();
    expect(onDone).not.toHaveBeenCalled();

    await waitFor(() => expect(confirm.hasAttribute("disabled")).toBe(false));
    fireEvent.click(confirm);
    await waitFor(() => expect(onDone).toHaveBeenCalledOnce());
    const [first, second] = sendStandOpenedNotice.mock.calls.map(
      ([input]) => input,
    );
    expect(first.acknowledgedCampaignIds).toEqual([]);
    expect(second.acknowledgedCampaignIds).toEqual([41]);
    // Nothing was written the first time, so it is the same confirm.
    expect(second.requestId).toBe(first.requestId);
  });

  it("does not close whatever is showing when a send answers after its panel closed", async () => {
    fetchStandOpenedNoticePreview.mockResolvedValue(preview());
    let answer: (value: unknown) => void = () => {};
    sendStandOpenedNotice.mockImplementation(
      () => new Promise((resolve) => (answer = resolve)),
    );
    const onDone = vi.fn();
    const view = render(
      <StandOpenedNoticePanel opening={opening} onDone={onDone} />,
    );
    fireEvent.click(notifyBox());
    fireEvent.click(
      await screen.findByRole("button", { name: "Avisar a 7 personas" }),
    );
    view.unmount();
    answer({
      success: true,
      alreadySent: false,
      recipients: 7,
      emails: 7,
      pushes: 2,
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(onDone).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalled();
  });
});
