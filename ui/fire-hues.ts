import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";

/** A colour's hue in degrees, and how much of it there is, 0 to 255. */
export function hueOf(color: string): [hue: number, chroma: number] {
  const [r, g, b] = pixelArt.rgb(color) as [number, number, number];
  const most = Math.max(r, g, b);
  const chroma = most - Math.min(r, g, b);
  if (chroma === 0) return [0, 0];
  const sixth =
    most === r ? (g - b) / chroma : most === g ? 2 + (b - r) / chroma : 4 + (r - g) / chroma;
  return [(sixth * 60 + 360) % 360, chroma];
}

/** The theme's colour nearest a hue, whatever it is named: the gold of some is their green. */
export function nearest(palette: ThemePalette, hue: number, within: number): string | undefined {
  const { red, yellow, green, cyan, blue, magenta, accent } = palette;
  const off = (color: string) => {
    const [own, chroma] = hueOf(color);
    const apart = Math.abs(((own - hue + 540) % 360) - 180);
    return chroma < 40 || apart > within ? Number.POSITIVE_INFINITY : apart - chroma * 0.12;
  };
  const best = [red, yellow, green, cyan, blue, magenta, accent].reduce((a, b) =>
    off(b) < off(a) ? b : a,
  );
  return off(best) < Number.POSITIVE_INFINITY ? best : undefined;
}
