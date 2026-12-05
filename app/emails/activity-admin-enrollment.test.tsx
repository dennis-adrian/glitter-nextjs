import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import ActivityAdminEnrollmentEmail from "@/app/emails/activity-admin-enrollment";

type Props = Parameters<typeof ActivityAdminEnrollmentEmail>[0];

function render(overrides: Partial<Props> = {}) {
  return renderToStaticMarkup(
    ActivityAdminEnrollmentEmail({
      ...ActivityAdminEnrollmentEmail.PreviewProps,
      ...overrides,
    }),
  );
}

describe("ActivityAdminEnrollmentEmail", () => {
  it("names the activity, festival and variant", () => {
    const html = render();

    expect(html).toContain("Cuponera de Descuentos");
    expect(html).toContain("Glitter 10ma edición");
    expect(html).toContain("Variante 1");
  });

  it("reminds of an upload deadline still ahead", () => {
    expect(render()).toContain("Recordá subir tu promoción antes del");
  });

  it("skips the reminder without a deadline", () => {
    expect(render({ proofUploadLimitDate: null })).not.toContain(
      "Recordá subir",
    );
  });

  it("skips the reminder when the activity asks for nothing", () => {
    expect(render({ uploadTarget: null })).not.toContain("Recordá subir");
  });
});
