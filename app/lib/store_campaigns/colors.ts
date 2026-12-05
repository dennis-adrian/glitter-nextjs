/** A banner colour as stored: "#rrggbb". Client-safe. */
export const BANNER_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;

/** What a banner gets when someone turns its own colours on. */
export const DEFAULT_BANNER_COLORS = {
  backgroundColor: "#2a1158",
  textColor: "#ffffff",
};

/**
 * Below this the form warns that the copy is hard to read. It is WCAG's
 * threshold for large text, not the stricter 4.5 for body text: a banner is
 * mostly its title, and brand colours such as white on Glitter's pink
 * (about 3.7) are meant to pass.
 */
export const MIN_BANNER_CONTRAST = 3;

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.03928
      ? value / 12.92
      : Math.pow((value + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

/** WCAG contrast ratio of two "#rrggbb" colours, from 1 to 21. */
export function contrastRatio(first: string, second: string): number {
  const a = luminance(first);
  const b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
