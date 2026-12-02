import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { ImageResponse } from "next/og";

import { OG_BODY_FONT, OG_DISPLAY_FONT, loadOgFonts } from "@/app/lib/og-fonts";

export const OG_SHARE_IMAGE_SIZE = { width: 1200, height: 630 };

/** `--brand-primary`, which a generated image cannot read from the CSS. */
const BRAND_PRIMARY = "#6200cb";
const LOGO = { width: 320, height: 140 };

/**
 * The link preview (Instagram, WhatsApp) shared by the public landing pages:
 * the Glitter logo, a title and one line under it, on the brand colour.
 */
export async function brandShareImage({
  title,
  subtitle,
}: {
  title: string;
  subtitle: string;
}) {
  const [logo, fonts] = await Promise.all([
    readFile(
      join(
        process.cwd(),
        "public/img/logo/glitter-logo-full-white-1696x741.png",
      ),
    ),
    loadOgFonts(),
  ]);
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
      {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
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
        {title}
      </div>
      <div style={{ fontSize: 40, marginTop: 32, opacity: 0.95 }}>
        {subtitle}
      </div>
    </div>,
    { ...OG_SHARE_IMAGE_SIZE, fonts },
  );
}
