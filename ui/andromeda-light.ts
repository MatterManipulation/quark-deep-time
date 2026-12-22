import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import { smooth } from "./noise.ts";
import { quietLight } from "./quiet.ts";

const { mix, pack, rgb, threshold } = pixelArt;
const lerp = (from: number, to: number, by: number) => from + (to - from) * by;

export type Color = readonly [number, number, number];
/** How finely light is cut, how much of it the picture gives at most, and how
 * bright it all is, as a camera's exposure. */
const [LEVELS, MOST, EXPOSURE] = [44, 0.96, 1.55];

/** The hue of old starlight, in degrees. */
const AMBER = 35;
/** A warm colour's hue: 0 red, 60 yellow. */
const hueOf = (color: string) => {
  const [r, g, b] = rgb(color);
  return r > g && g > b ? (60 * (g - b)) / (r - b) : g >= r ? 60 : 0;
};

/** The light of a theme: what each kind of thing in the sky shines with, and
 * how light becomes ink. */
export function lightOf(palette: ThemePalette, small: boolean) {
  const { red, yellow, blue, cyan, magenta } = palette;
  const dark = palette.mode === "dark";
  const pale = dark ? palette.bright_foreground : palette.background;
  const of = (color: string, share = 1): Color => {
    const [r, g, b] = rgb(color);
    return [(r / 255) * share, (g / 255) * share, (b / 255) * share];
  };
  // Old stars are amber: the theme's yellow, as far toward its red as that takes.
  let gold = yellow;
  for (let share = 0.95; share > 0.6 && hueOf(gold) > AMBER; share -= 0.05)
    gold = mix(yellow, red, share);
  const kinds = {
    old: of(mix(gold, pale, 0.62)),
    // A great old galaxy's far outskirts: nearly white in the dark, and gold on paper.
    cream: of(mix(gold, pale, dark ? 0.26 : 0.62)),
    // Stars drawn out of a small galaxy, in a stream or a shell: paler and cooler.
    wan: of(
      dark ? mix(mix(blue, magenta, 0.8), pale, 0.3) : mix(mix(blue, magenta, 0.45), pale, 0.6),
    ),
    // The young among them: a breath of blue, toward violet.
    lilac: of(mix(mix(blue, magenta, 0.74), pale, dark ? 0.72 : 0.6)),
    // Newborn stars are blue; the thin light between them, and out along a tail, is
    // deeper, toward violet.
    young: of(mix(blue, pale, 0.84)),
    faint: of(mix(blue, magenta, 0.74)),
    // Hydrogen lit by them, and the edge of a dust cloud with light behind it.
    gas: of(dark ? mix(red, magenta, 0.38) : mix(mix(red, magenta, 0.2), pale, 0.85)),
    ember: of(mix(red, gold, 0.55)),
    oxygen: of(cyan),
    night: of(mix(blue, magenta, 0.85)),
    star: of(pale),
    hot: of(mix(blue, pale, 0.85)),
    cool: of(mix(gold, pale, 0.85)),
  };
  const ground = rgb(palette.darker_background);
  const top = rgb(pale);
  const strongest = (color: string) => Math.max(...rgb(color));
  // On paper a colour is no brighter than the theme has it.
  const own = [red, yellow, cyan, blue, magenta].map(strongest).reduce((a, b) => a + b, 0) / 5;
  const full = dark ? 255 : own;
  // Ink on paper is thin, so words read over it, and nearly black inks thinner.
  const thin = dark ? 1 : 0.77 * lerp(0.75, 1, smooth(60, 200, own));
  // Words lie over all of it on a phone, so it gives up the light they need.
  const quiet = quietLight(palette, [[mix(yellow, pale, 0.26), MOST]]);
  const calm = (small ? quiet : lerp(1, quiet, 0.3)) * thin;
  /** The ink of so much light at pixel (`x`, `y`). */
  const ink = (r: number, g: number, b: number, x: number, y: number) => {
    const most = Math.max(r, g, b, 1e-4);
    const level =
      Math.floor(MOST * (1 - Math.exp((-most * EXPOSURE) / MOST)) * LEVELS + threshold(x, y)) /
      LEVELS;
    const white = 0.7 * smooth(0.5, 0.95, level);
    // Faint gold is ember, never olive.
    const warm = r > b ? (1 - smooth(0.1, 0.65, level)) * Math.min(1, (r - b) / r) : 0;
    const channel = (value: number, c: number) =>
      Math.round(
        lerp(
          ground[c] as number,
          lerp(full * (Math.max(0, value) / most) ** 1.5, top[c] as number, white),
          level * calm,
        ),
      );
    return pack([channel(r, 0), channel(g * (1 - 0.16 * warm), 1), channel(b, 2)]);
  };
  // Some themes' blue is a green, and a veil of it would be moss.
  const [, green, most] = rgb(blue);
  const blues = smooth(0, 0.2, 1 - green / Math.max(1, most));
  return { kinds, ink, dark, blues };
}
export type Light = ReturnType<typeof lightOf>;
