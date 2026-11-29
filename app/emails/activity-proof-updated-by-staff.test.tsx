import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import ActivityProofUpdatedByStaffEmail from "@/app/emails/activity-proof-updated-by-staff";

type Props = Parameters<typeof ActivityProofUpdatedByStaffEmail>[0];

function render(overrides: Partial<Props> = {}) {
  return renderToStaticMarkup(
    ActivityProofUpdatedByStaffEmail({
      ...ActivityProofUpdatedByStaffEmail.PreviewProps,
      ...overrides,
    }),
  );
}

describe("ActivityProofUpdatedByStaffEmail", () => {
  it("shows the promotion as saved", () => {
    const html = render();

    expect(html).toContain("actualizó tu promoción");
    expect(html).toContain("2x1");
    expect(html).toContain("en stickers y llaveros");
    expect(html).toContain("hasta agotar stock");
    expect(html).toContain("Ya está aprobada");
  });

  it("follows the material's gender", () => {
    const html = render({
      materialLabel: "diseño del sticker",
      materialPastParticiple: "aprobado",
      promo: null,
      imageCount: 2,
      change: "added",
    });

    expect(html).toContain("agregó tu diseño del sticker");
    expect(html).toContain("Ya está aprobado");
    expect(html).toContain("Se agregaron 2 imágenes");
  });
});
