import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import { quietLight } from "./quiet.ts";

const { mix, rgb, threshold } = pixelArt;
/** `pixelArt.pack` without a list made for every pixel. */
const word = (r: number, g: number, b: number) => ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
/** How finely brightness is told apart, how hot gas is, and how old stars are. */
const [TONES, HEATS, AGES] = [48, 20, 8] as const;

/** A colour's hue in degrees, and how much of it there is, 0 to 255. */
function hueOf(color: string): [hue: number, chroma: number] {
  const [r, g, b] = rgb(color) as [number, number, number];
  const most = Math.max(r, g, b);
  const chroma = most - Math.min(r, g, b);
  if (chroma === 0) return [0, 0];
  const sixth =
    most === r ? (g - b) / chroma : most === g ? 2 + (b - r) / chroma : 4 + (r - g) / chroma;
  return [(sixth * 60 + 360) % 360, chroma];
}

/** The theme's colour nearest a hue, whatever it is named. */
function nearest(palette: ThemePalette, hue: number, within: number): string | undefined {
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

type Stop = readonly [at: number, color: string, share: number];

/** Red light and blue light laid over one another: the rose of a theme that has none. One
 * without hues keeps to its greys. */
function crossed(red: string, blue: string): string {
  if (hueOf(red)[1] < 40) return red;
  const [a, b] = [rgb(red), rgb(blue)];
  const [r, g, l] = [0, 1, 2].map((k) =>
    (k === 1 ? Math.min : Math.max)(a[k] as number, b[k] as number),
  );
  return `#${[r, g, l].map((value) => (value as number).toString(16).padStart(2, "0")).join("")}`;
}

/** What a pixel shines with, 0 to 255 each. */
export interface Tones {
  /** How bright its gas is. */
  gas: Uint8ClampedArray;
  /** How hot that is: cold, then warm in the threads, then hottest about clusters. */
  heat: Uint8ClampedArray;
  /** How bright its stars are. */
  stars: Uint8ClampedArray;
  /** How old those are. */
  age: Uint8ClampedArray;
}
export const tonesOf = (size: number): Tones => ({
  gas: new Uint8ClampedArray(size),
  heat: new Uint8ClampedArray(size),
  stars: new Uint8ClampedArray(size),
  age: new Uint8ClampedArray(size),
});

/** The tone of so much starlight. */
export const starTone = (light: number) => (1 - Math.exp(-light)) * 255;

/** Light that is laid over a picture for a while, in steps of their own. */
export interface Lifts {
  /** How much brighter its gas is, `GASES` steps to as bright again. */
  gas: Uint8Array;
  /** What starlight is added, `SHINES` steps to all there can be, and how old it is, 0 to 255. */
  stars: Uint8Array;
  age: Uint8Array;
}
export const [GASES, SHINES] = [16, 32] as const;

/** How light becomes ink. Cold gas shines in the theme's cold colours, warm gas in its
 * embers and the hottest in rose and violet, and all of it turns gold and then nearly
 * white where it is brightest. Young stars are blue, old ones gold. */
export function inksOf(palette: ThemePalette, small: boolean) {
  const dark = palette.mode === "dark";
  const { darker_background: ground, background, foreground } = palette;
  const pale = dark ? palette.bright_foreground : background;
  const red = nearest(palette, 10, 30) ?? palette.red;
  const gold = nearest(palette, 36, 22) ?? palette.yellow;
  const cold = nearest(palette, 205, 48) ?? palette.blue;
  const light = nearest(palette, 180, 40) ?? palette.cyan;
  const rose = nearest(palette, 335, 30) ?? crossed(red, cold);
  const violet = nearest(palette, 280, 30) ?? mix(rose, cold, 0.55);
  const ember = mix(red, gold, dark ? 0.62 : 0.24);
  /** Gas by how hot it is: its own colour, what it brightens to, and what that turns to
   * before it is nearly white. */
  const heats: readonly (readonly [at: number, own: string, bright: string, blaze: string])[] = [
    [0, cold, light, mix(light, pale, 0.7)],
    [0.26, mix(violet, cold, 0.55), mix(rose, light, 0.4), mix(gold, light, 0.5)],
    [0.5, ember, gold, gold],
    [0.78, mix(rose, red, dark ? 0.6 : 0.8), mix(gold, rose, 0.7), gold],
    [1, mix(violet, rose, 0.6), mix(gold, rose, 0.5), gold],
  ];
  const gasStops = (own: string, bright: string, blaze: string): Stop[] =>
    dark
      ? [
          [0, own, 0],
          [0.2, own, 0.13],
          [0.42, own, 0.46],
          [0.6, mix(bright, own, 0.3), 0.8],
          [0.74, mix(blaze, bright, 0.5), 0.97],
          [0.88, mix(pale, blaze, 0.35), 1],
          [1, mix(pale, blaze, 0.92), 1],
        ]
      : [
          [0, own, 0],
          [0.3, own, 0.2],
          [0.62, own, 0.6],
          [1, mix(own, foreground, 0.6), 0.96],
        ];
  const starStops = (own: string): Stop[] =>
    dark
      ? [
          [0, own, 1],
          [0.45, own, 1],
          [0.8, mix(own, pale, 0.4), 1],
          [1, mix(pale, own, 0.94), 1],
        ]
      : [
          [0, own, 1],
          [0.5, own, 1],
          [1, mix(own, foreground, 0.55), 1],
        ];
  const at = (stops: Stop[], tone: number): readonly number[] => {
    const next = Math.max(
      1,
      stops.findIndex(([place]) => place >= tone),
    );
    const [a, b] = [stops[next - 1], stops[next]] as [Stop, Stop];
    const t = (tone - a[0]) / (b[0] - a[0]);
    const [from, to] = [rgb(mix(a[1], ground, a[2])), rgb(mix(b[1], ground, b[2]))];
    return from.map((value, c) => value + ((to[c] as number) - value) * t);
  };
  const quiet = quietLight(palette, [[mix(gold, pale, 0.18), 1]]);
  const calm = (tone: number) =>
    small ? 1 - 0.84 * (1 - quiet) : 1 - (1 - quiet) * (0.06 + 0.5 * tone ** 3 * (1 - tone ** 4));
  const base = rgb(ground);
  const calmed = (color: readonly number[], tone: number) =>
    color.map((value, k) => (base[k] as number) + (value - (base[k] as number)) * calm(tone));
  const gas = new Float32Array((TONES + 1) * (HEATS + 1) * 3);
  for (let h = 0; h <= HEATS; h++) {
    const heat = h / HEATS;
    const next = Math.max(
      1,
      heats.findIndex(([place]) => place >= heat),
    );
    const [a, b] = [heats[next - 1], heats[next]] as [
      (typeof heats)[number],
      (typeof heats)[number],
    ];
    const t = (heat - a[0]) / (b[0] - a[0]);
    const stops = gasStops(mix(b[1], a[1], t), mix(b[2], a[2], t), mix(b[3], a[3], t));
    for (let k = 0; k <= TONES; k++)
      gas.set(calmed(at(stops, k / TONES), k / TONES), (h * (TONES + 1) + k) * 3);
  }
  const stars = new Float32Array((TONES + 1) * (AGES + 1) * 3);
  const [young, old] = dark ? [mix(light, cold, 0.4), gold] : [cold, mix(red, gold, 0.6)];
  for (let h = 0; h <= AGES; h++) {
    const stops = starStops(mix(old, young, h / AGES));
    for (let k = 0; k <= TONES; k++)
      stars.set(calmed(at(stops, k / TONES), k / TONES), (h * (TONES + 1) + k) * 3);
  }
  /** The ink of a pixel, with what is laid over it. */
  return (tones: Tones, lifts: Lifts, i: number, x: number, y: number): number => {
    const dither = threshold(x, y);
    const base = (tones.gas[i] as number) / 255;
    // Bright gas nears white as it glows up, and dark gas stays dark.
    const lift = ((lifts.gas[i] as number) / GASES) * Math.min(1, base * 3.2);
    const lit = lift > 0 ? (base * (1 + lift)) / (1 + base * lift) : base;
    const g =
      (Math.floor(((tones.heat[i] as number) / 255) * HEATS + dither) * (TONES + 1) +
        Math.floor(lit * TONES + dither)) *
      3;
    const own = (tones.stars[i] as number) / 255;
    const more = (lifts.stars[i] as number) / SHINES;
    const star = own + (1 - own) * more;
    if (star <= 0) return word(gas[g] as number, gas[g + 1] as number, gas[g + 2] as number);
    const age = ((more > own ? lifts : tones).age[i] as number) / 255;
    const s =
      (Math.floor(age * AGES + dither) * (TONES + 1) + Math.floor(star * TONES + dither)) * 3;
    // Starlight covers the gas behind it as it grows.
    const over = Math.min(1, star * 1.3);
    const rest = 1 - over;
    return word(
      (gas[g] as number) * rest + (stars[s] as number) * over,
      (gas[g + 1] as number) * rest + (stars[s + 1] as number) * over,
      (gas[g + 2] as number) * rest + (stars[s + 2] as number) * over,
    );
  };
}
