import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import { hueOf, nearest } from "./fire-hues.ts";
import { quietLight } from "./quiet.ts";
import { BLUE, EMBER, GOLD, SEA } from "./supernova-sheet.ts";

const { mix, rgb, pack } = pixelArt;

const LEVELS = 48;
/** Light as faint as this is left out: spread over a large part of the sky it would only
 * grey it. */
const UNSEEN = 0.025;

/** The hue, in degrees, a red burns at. */
const BURNS = 11;
const burns = (color: string) => ((hueOf(color)[0] + 60) % 360) - 60 >= BURNS;
/** A colour as bright as light can be. */
const lit = (color: string) => {
  const own = rgb(color);
  const most = Math.max(...own);
  return own.map((value) => (value * 250) / most) as [number, number, number];
};

/** The same light when it is dim: a pale colour has further to go. */
const deep = (color: string, much: number) => {
  const own = rgb(color);
  const most = Math.max(...own);
  const power = 1 + much * Math.min(2, 1 + (2 * Math.min(...own)) / most);
  return own.map((value) => most * (value / most) ** power);
};
type Stop = readonly [at: number, color: readonly number[]];

/** The colour of light at a place in `light`, of which so `much` is seen. */
export type Ink = (light: Float32Array, at: number, dither: number, much: number) => number;

/** Whether a light theme has the hues to draw fire with, and not only ink. */
export const hasPaperFire = (palette: ThemePalette) =>
  palette.mode === "light" &&
  nearest(palette, 32, 24) !== undefined &&
  nearest(palette, 8, 34) !== undefined;

/** How the four lights become a theme's inks: iron, calcium and sulphur burn in its fire,
 * oxygen in its sea colour, and the light of the pulsar in its blue. Where they meet they
 * pass through cream, as they do in the photographs. */
export function inksOf(palette: ThemePalette, small: boolean): Ink {
  const dark = palette.mode === "dark";
  const burnsOnPaper = hasPaperFire(palette);
  const { background, darker_background: ground, bright_foreground: words } = palette;
  const pale = dark ? words : background;
  const gold = nearest(palette, 32, 24) ?? palette.yellow;
  const reddest = nearest(palette, 8, 34);
  let red = reddest ?? palette.red;
  // A pink red is warmed with gold until it burns.
  for (let share = 0.95; reddest && share > 0.4 && !burns(red); share -= 0.05)
    red = mix(reddest, gold, share);
  const sea = nearest(palette, 184, 34) ?? palette.cyan;
  const blue = nearest(palette, 215, 30) ?? palette.cyan;
  // Where a theme's words are bluish, its gold makes the cream.
  const [hue, chroma] = hueOf(pale);
  const isCool = chroma > 12 && hue > 150 && hue < 330;
  const cream = dark ? lit(mix(gold, pale, isCool ? 0.45 : 0.12)) : rgb(gold);
  const base = rgb(ground);
  /** A ramp of `LEVELS` colours from the theme's ground through `stops`. */
  const rampOf = (...stops: Stop[]) => {
    const all: Stop[] = [[0, base], ...stops];
    const ramp = new Float32Array((LEVELS + 1) * 3);
    for (let k = 0; k <= LEVELS; k++) {
      const at = k / LEVELS;
      const next = Math.max(
        1,
        all.findIndex(([place]) => place >= at),
      );
      const [[from, a], [to, b]] = [all[next - 1], all[next]] as [Stop, Stop];
      const t = (at - from) / (to - from);
      for (let c = 0; c < 3; c++)
        ramp[k * 3 + c] = (a[c] as number) + ((b[c] as number) - (a[c] as number)) * t;
    }
    return ramp;
  };
  const laid = (color: readonly number[], share: number) =>
    base.map((value, c) => value + ((color[c] as number) - value) * share);
  /** A light that is dim keeps its colour and deepens it. On paper it is the ink that
   * thickens. */
  const own = (color: string, top: readonly number[]) =>
    dark
      ? rampOf(
          [0.3, laid(deep(color, 0.8), 0.5)],
          [0.58, deep(color, 0.35)],
          [0.78, lit(color)],
          [1, top],
        )
      : rampOf([0.5, laid(rgb(color), 0.62)], [0.8, laid(rgb(color), 0.92)], [1, laid(top, 0.95)]);
  const ramps: Float32Array[] = [];
  // On paper red ink deepens as it thickens, and gold pales as it burns hotter.
  ramps[EMBER] = own(
    red,
    dark ? lit(mix(red, gold, 0.35)) : burnsOnPaper ? deep(red, 1.3) : rgb(red),
  );
  ramps[GOLD] = own(
    gold,
    dark ? cream : burnsOnPaper ? lit(mix(gold, background, 0.55)) : rgb(gold),
  );
  ramps[SEA] = own(sea, dark ? lit(mix(sea, pale, 0.5)) : rgb(sea));
  ramps[BLUE] = own(blue, dark ? lit(mix(blue, pale, 0.35)) : rgb(blue));
  // What drowns words most: the palest light on a dark ground, and on paper the deepest red.
  const drowns = burnsOnPaper ? deep(red, 1.3) : cream;
  const inked = `#${drowns.map((value) => Math.round(value).toString(16).padStart(2, "0")).join("")}`;
  const quiet = quietLight(palette, [[inked, 0.95]]);
  const phone = 1 - 0.7 * (1 - quiet);
  const yields = dark ? 0.42 * (1 - quiet) : 0;
  const [redRamp, goldRamp, seaRamp, blueRamp] = [EMBER, GOLD, SEA, BLUE].map(
    (kind) => ramps[kind] as Float32Array,
  ) as [Float32Array, Float32Array, Float32Array, Float32Array];
  const empty = pack(base);
  const [ground0, ground1, ground2] = base;
  const [cream0, cream1, cream2] = cream;
  return (light, at, dither, much) => {
    const a = (light[at + EMBER] as number) * much;
    const b = (light[at + GOLD] as number) * much;
    const c = (light[at + SEA] as number) * much;
    const d = (light[at + BLUE] as number) * much;
    const sum = a + b + c + d;
    if (sum <= UNSEEN) return empty;
    const full = 1 - Math.exp(UNSEEN - sum);
    // Where words would drown, the brightest light gives way: first to its deeper colour.
    const t = full * (1 - yields * full * full);
    const place = Math.min(LEVELS, (t * LEVELS + dither) | 0) * 3;
    // The stronger light keeps its hue.
    let [aa, bb, cc, dd] = [a * a, b * b, c * c, d * d];
    if (burnsOnPaper) {
      // On paper fire and sea would make mud, while red and gold make every orange.
      const fire = (a + b) ** 2;
      const cold = 0.8 * (c + d);
      [aa, bb, cc, dd] = [fire * a, fire * b, cc * cold, dd * cold];
    }
    const whole = 1 / (aa + bb + cc + dd);
    const share = (aa + bb) * whole;
    const meets = dark ? 2.2 * share * (1 - share) * t : 0;
    const calm = small ? phone : 1 - (1 - quiet) * (0.05 + 0.75 * t * t);
    const mixed = (k: number) =>
      (aa * (redRamp[place + k] as number) +
        bb * (goldRamp[place + k] as number) +
        cc * (seaRamp[place + k] as number) +
        dd * (blueRamp[place + k] as number)) *
      whole;
    const red = mixed(0);
    const green = mixed(1);
    const blue = mixed(2);
    const r = ground0 + (red + (cream0 - red) * meets - ground0) * calm;
    const g = ground1 + (green + (cream1 - green) * meets - ground1) * calm;
    const l = ground2 + (blue + (cream2 - blue) * meets - ground2) * calm;
    return ((255 << 24) | ((l + 0.5) << 16) | ((g + 0.5) << 8) | (r + 0.5)) >>> 0;
  };
}
