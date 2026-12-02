import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { ImageResponse } from "next/og";

import { CULTURAL_ACTIVITY_COPY } from "@/app/lib/live_acts/definitions";
import { OG_BODY_FONT, OG_DISPLAY_FONT, loadOgFonts } from "@/app/lib/og-fonts";

/**
 * The link preview for /actividades-culturales (Instagram, WhatsApp). Static
 * copy only, so it renders without the database.
 */
export const alt = CULTURAL_ACTIVITY_COPY.title;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** `--brand-primary`, which a generated image cannot read from the CSS. */
const BRAND_PRIMARY = "#6200cb";
const LOGO = { width: 320, height: 140 };

export default async function CulturalActivitiesOpenGraphImage() {
  const logo = await readFile(
    join(process.cwd(), "public/img/logo/glitter-logo-full-white-1696x741.png"),
  );
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        padding: "80px",
        background: BRAND_PRIMARY,
        color: "#ffffff",
        fontFamily: OG_BODY_FONT,
        fontWeight: 500,
      }}
    >
      {/* eslint-disable-next-line jsx-a11y/alt-text */}
      <img
        src={`data:image/png;base64,${logo.toString("base64")}`}
        width={LOGO.width}
        height={LOGO.height}
      />
      <div
        style={{
          fontFamily: OG_DISPLAY_FONT,
          fontSize: 96,
          fontWeight: 800,
          lineHeight: 1.05,
          marginTop: 40,
        }}
      >
        {CULTURAL_ACTIVITY_COPY.title}
      </div>
      <div style={{ fontSize: 40, marginTop: 32, opacity: 0.95 }}>
        {CULTURAL_ACTIVITY_COPY.ogSubtitle}
      </div>
    </div>,
    { ...size, fonts: await loadOgFonts() },
  );
}
