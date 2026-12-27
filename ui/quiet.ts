import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";

const { rgb, tinter } = pixelArt;
type Rgb = pixelArt.Rgb;
const lerp = (from: number, to: number, by: number) => from + (to - from) * by;

/** The glass Matter starts with: half the window's colour over the art, which
 * a phone doesn't blur. */
const GLASS = { density: 0.5, saturation: 1.2 } as const;
/** WCAG 2's contrast of body text, with a little over for what lies round a part. */
const READS = 4.55;
/** A part is never put out: a theme whose words don't read on its own ground
 * can't be helped by the art. */
const LEAST = 0.3;
const STEP = 0.02;

const luminance = (color: readonly [number, number, number]) => {
  const [r, g, b] = color.map((value) => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** What shows of the art through the glass, in a window's colour. */
const throughGlass = (pane: Rgb, art: Rgb) => {
  const grey = 0.213 * art[0] + 0.715 * art[1] + 0.072 * art[2];
  return art.map((value, channel) => {
    const strong = Math.min(255, Math.max(0, grey + GLASS.saturation * (value - grey)));
    return (pane[channel] as number) * GLASS.density + strong * (1 - GLASS.density);
  }) as unknown as Rgb;
};

/** How much of its light a part of the art keeps on a small stage, where a
 * window's words lie over all of it: as much of each of its inks, a colour and
 * its share, as lets the theme's text read through the glass over it. `fills`
 * is how much of a letter's box its brightest inks fill. */
export function quietLight(
  palette: ThemePalette,
  inks: readonly (readonly [color: string, share: number])[],
  fills = 1,
): number {
  const tint = tinter(palette);
  const pane = rgb(palette.background);
  const words = luminance(rgb(palette.foreground));
  const reads = (light: number) =>
    inks.every(([color, share]) => {
      const art = tint(color, share * light * fills);
      const behind = luminance(throughGlass(pane, art));
      const [over, under] = [Math.max(words, behind), Math.min(words, behind)];
      return (over + 0.05) / (under + 0.05) >= READS;
    });
  let light = 1;
  while (light > LEAST && !reads(light)) light -= STEP;
  return light;
}

/** How much of a pixel a small stage shows, over the window's colour: all of it where the
 * theme's text reads through the glass over it, else as much as lets it read. Shades eight
 * apart share an answer, worked out once from the strongest of them. */
export function quietShare(palette: ThemePalette): (r: number, g: number, b: number) => number {
  const pane = rgb(palette.background);
  const words = luminance(rgb(palette.foreground));
  const strongest = words > luminance(pane) ? 7 : 0;
  const shares = new Float32Array(32 ** 3);
  const work = (art: Rgb) => {
    const reads = (share: number) => {
      const shown = art.map((value, k) => lerp(pane[k] as number, value, share)) as unknown as Rgb;
      const behind = luminance(throughGlass(pane, shown));
      const [over, under] = [Math.max(words, behind), Math.min(words, behind)];
      return (over + 0.05) / (under + 0.05) >= READS;
    };
    let share = 1;
    while (share > LEAST && !reads(share)) share -= STEP;
    return share;
  };
  return (r, g, b) => {
    const at = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    let share = shares[at] as number;
    if (!share) {
      share = work([(r & 248) | strongest, (g & 248) | strongest, (b & 248) | strongest]);
      shares[at] = share;
    }
    return share;
  };
}
