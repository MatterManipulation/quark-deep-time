import type { ThemePalette } from "@matter/sdk/window";

/** WCAG 2's contrast ratio between two `#rrggbb` colours, 1 to 21. */
export function contrast(a: string, b: string) {
  const luminance = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((at) => {
      const channel = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/** A `#rrggbb` colour's channels, and back. */
export const channels = (hex: string) =>
  [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as [number, number, number];
export const hexOf = (rgb: readonly number[]) =>
  `#${rgb.map((channel) => Math.round(channel).toString(16).padStart(2, "0")).join("")}`;

/** The glass Matter starts with: half the window's colour over the art,
 * blurred over about a letter's box. */
const GLASS = { density: 0.5, saturation: 1.2 };
/** A letter's box, in CSS pixels. */
const LETTER = 16;

/** The least a theme's text contrasts with the glass over the art, over
 * every letter's box of the stage. */
export function leastContrast(
  palette: ThemePalette,
  data: Uint8ClampedArray,
  width: number,
  pixel: number,
) {
  const letter = Math.round(LETTER / pixel);
  const height = data.length / 4 / width;
  const ground = channels(palette.darker_background);
  const pane = channels(palette.background);
  let least = 21;
  for (let top = 0; top + letter <= height; top += letter)
    for (let left = 0; left + letter <= width; left += letter) {
      const behind = [0, 0, 0];
      for (let y = top; y < top + letter; y++)
        for (let x = left; x < left + letter; x++) {
          const at = (y * width + x) * 4;
          // Where the art is clear, the stage's ground shows.
          for (let k = 0; k < 3; k++)
            behind[k] =
              (behind[k] as number) +
              ((data[at + 3] ? data[at + k] : ground[k]) as number) / letter ** 2;
        }
      const grey =
        0.213 * (behind[0] as number) +
        0.715 * (behind[1] as number) +
        0.072 * (behind[2] as number);
      const glass = behind.map((value, k) => {
        const strong = Math.min(255, Math.max(0, grey + GLASS.saturation * (value - grey)));
        return (pane[k] as number) * GLASS.density + strong * (1 - GLASS.density);
      });
      least = Math.min(least, contrast(palette.foreground, hexOf(glass)));
    }
  return least;
}
