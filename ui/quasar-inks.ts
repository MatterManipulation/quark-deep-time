import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import { quietLight } from "./quiet.ts";
import { smooth } from "./scene-noise.ts";

const { mix, pack, rgb } = pixelArt;

/** A light's colour, each part 0 to 1. */
export type Color = readonly [number, number, number];

/** How finely light is cut, and how much of an ink the picture gives at most. */
const [LEVELS, MOST] = [46, 0.97] as const;
/** The lobes' own ramps: how many steps of light each has, and how many ages of gas there
 * are, from just shocked to long left alone. */
export const [GLOWS, AGES] = [255, 15] as const;

const lerp = (from: number, to: number, by: number) => from + (to - from) * by;

/** A colour's hue in degrees, and how much of it there is, 0 to 255. */
function hueOf(color: string): [hue: number, chroma: number] {
  const [r, g, b] = rgb(color);
  const most = Math.max(r, g, b);
  const chroma = most - Math.min(r, g, b);
  if (chroma === 0) return [0, 0];
  const sixth =
    most === r ? (g - b) / chroma : most === g ? 2 + (b - r) / chroma : 4 + (r - g) / chroma;
  return [(sixth * 60 + 360) % 360, chroma];
}

/** A colour's own hue, as bright as an ink. */
function brightened(color: string): string {
  const parts = rgb(color);
  const by = 225 / Math.max(1, ...parts);
  const hex = parts.map((part) =>
    Math.round(part * by)
      .toString(16)
      .padStart(2, "0"),
  );
  return `#${hex.join("")}`;
}

/** The theme's colour nearest a hue, whatever it is named, or `otherwise`. */
function nearest(palette: ThemePalette, hue: number, within: number, otherwise: string): string {
  const { red, yellow, green, cyan, blue, magenta, accent, lighter_background } = palette;
  let best = otherwise;
  let least = within;
  // The night behind the windows has a hue of its own in many a theme.
  const night = brightened(lighter_background);
  for (const color of [red, yellow, green, cyan, blue, magenta, accent, night]) {
    const [own, chroma] = hueOf(color);
    const apart = Math.abs(((own - hue + 540) % 360) - 180) - chroma * 0.05;
    if (chroma > 40 && apart < least) [best, least] = [color, apart];
  }
  return best;
}

/** What each thing in the picture shines with, in a theme's colours, and how light becomes
 * ink: gold for old stars, and amber to deep red where dust stands before them; teal for lit
 * gas alone; cream through orange to deep red for the jets' gas as it ages; and the theme's
 * blue for young stars and the cluster's hot gas. */
export function inksOf(palette: ThemePalette, small: boolean) {
  const dark = palette.mode === "dark";
  const pale = dark ? palette.bright_foreground : palette.background;
  const of = (color: string, share = 1): Color => {
    const [r, g, b] = rgb(color);
    return [(r / 255) * share, (g / 255) * share, (b / 255) * share];
  };
  /** Lit hydrogen lies in dust, which takes away the gold round it. */
  const rosy = ([r, g, b]: Color): Color => [r * 0.9, g - 0.22, b];
  const red = nearest(palette, 10, 45, palette.red);
  const gold = nearest(palette, 36, 26, palette.yellow);
  const teal = nearest(palette, 174, 40, palette.cyan);
  const blue = nearest(palette, 222, 50, palette.blue);
  const violet = nearest(palette, 268, 50, blue);
  const kinds = {
    star: of(mix(gold, pale, dark ? 0.64 : 0.7)),
    amber: of(mix(gold, red, 0.55)),
    ember: of(mix(red, gold, 0.25), 0.8),
    nest: dark ? rosy(of(mix(red, pale, 0.12))) : of(mix(red, pale, 0.3)),
    young: of(mix(blue, pale, dark ? 0.66 : 0.85)),
    gas: of(mix(teal, pale, dark ? 0.9 : 0.96)),
    cold: of(mix(red, pale, 0.3)),
    hot: of(mix(blue, violet, 0.25)),
    jet: of(mix(blue, pale, dark ? 0.68 : 0.8)),
    white: of(pale),
  };

  /** The lobes' light, from its faintest to its brightest, three numbers a step, one ramp
   * after another by the gas's age. What is old has lost its bluest light first. */
  const glow = new Float32Array((GLOWS + 1) * 3 * (AGES + 1));
  type Stops = readonly (readonly [at: number, color: Color])[];
  const fresh: Stops = [
    [0, of(mix(red, gold, 0.15))],
    [0.22, of(mix(red, gold, 0.55))],
    [0.45, of(mix(gold, pale, dark ? 0.3 : 0.2))],
    [0.75, of(mix(gold, pale, dark ? 0.72 : 0.5))],
    [1, of(mix(gold, pale, dark ? 0.94 : 0.7))],
  ];
  const old: Stops = [
    [0, of(red, 0.75)],
    [0.3, of(red, 0.88)],
    [0.7, of(red)],
    [1, of(mix(red, gold, 0.6))],
  ];
  const along = (stops: Stops, at: number, c: 0 | 1 | 2) => {
    const next = Math.max(
      1,
      stops.findIndex(([place]) => place >= at),
    );
    const [[from, a], [to, b]] = [stops[next - 1], stops[next]] as [Stops[number], Stops[number]];
    return lerp(a[c], b[c], (at - from) / (to - from));
  };
  for (let age = 0; age <= AGES; age++)
    for (let k = 0; k <= GLOWS; k++) {
      const at = k / GLOWS;
      const much = lerp(1.35, 1, age / AGES) * at ** 1.12;
      for (const c of [0, 1, 2] as const)
        glow[(age * (GLOWS + 1) + k) * 3 + c] =
          much * lerp(along(fresh, at, c), along(old, at, c), age / AGES);
    }

  const ground = rgb(palette.darker_background);
  const top = rgb(pale);
  const strongest = (color: string) => Math.max(...rgb(color));
  const own = [red, gold, teal, blue].map(strongest).reduce((a, b) => a + b, 0) / 4;
  const full = dark ? 255 : own;
  // Ink on paper is thin, so words read over it, and nearly black inks thinner.
  const thin = dark ? 1 : 0.74 * lerp(0.7, 1, smooth(60, 200, own));
  const quiet = quietLight(palette, [[mix(gold, pale, 0.3), MOST]]);
  const calm = (small ? quiet : lerp(1, quiet, 0.34)) * thin;

  /** By a light's brightest part: the level it settles to, before the dither. */
  const STEPS = 1024;
  const REACH = 4;
  const levels = Float32Array.from(
    { length: STEPS + 1 },
    (_, k) => MOST * (1 - Math.exp((-(k / STEPS) * REACH * 1.7) / MOST)) * LEVELS,
  );
  const powers = Float32Array.from(
    { length: 257 },
    (_, k) => full * (k / 256) ** (dark ? 1.75 : 1.4),
  );
  const whites = Float32Array.from(
    { length: LEVELS + 1 },
    (_, k) => (dark ? 0.75 : 0.3) * smooth(0.55, 1, k / LEVELS),
  );

  // On paper light is ink, so dust can't be a lack of it: it is a darker ink of its own.
  const soot = rgb(mix(mix(red, gold, 0.4), palette.foreground, 0.42));
  const sooty = dark ? 0 : 0.62 * lerp(1, quiet, 0.5);

  /** The ink of so much light, its three parts, behind so much `dust`, 0 to 1, where the
   * dither stands at `dither`. */
  const ink = (r: number, g: number, b: number, dust: number, dither: number) => {
    const most = 1e-4 + Math.max(r, g, b);
    const step = most >= REACH ? STEPS : ((most * STEPS) / REACH) | 0;
    const level = Math.min(LEVELS, ((levels[step] as number) + dither) | 0);
    if (level === 0 && dust === 0) return bare;
    const by = 256 / most;
    const white = whites[level] as number;
    const share = (level / LEVELS) * calm;
    const veil = Math.min(1, ((dust * 12 + dither) | 0) / 12) * sooty;
    const [red, green, blue] = [r * by, g * by, b * by];
    return (
      black +
      units[0] * channel(powers[red | 0] as number, 0, white, share, veil) +
      units[1] * channel(powers[green | 0] as number, 1, white, share, veil) +
      units[2] * channel(powers[blue | 0] as number, 2, white, share, veil)
    );
  };
  const channel = (color: number, c: 0 | 1 | 2, white: number, share: number, veil: number) => {
    const lit = color + (top[c] - color) * white;
    const seen = ground[c] + (lit - ground[c]) * share;
    return (seen + (soot[c] - seen) * veil + 0.5) | 0;
  };
  const bare = pack(ground);
  // Tens of thousands of pixels are painted a second, so one makes no list to be packed: this
  // is what a step of each colour is worth in a packed one.
  const black = pack([0, 0, 0]);
  const units = [
    pack([1, 0, 0]) - black,
    pack([0, 1, 0]) - black,
    pack([0, 0, 1]) - black,
  ] as const;
  return { kinds, glow, ink, dark };
}
export type Inks = ReturnType<typeof inksOf>;
