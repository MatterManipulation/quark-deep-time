import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import { quietLight } from "./quiet.ts";
import { smooth } from "./scene-noise.ts";

/** Light with no hue, which an ink is thinned with: no theme names it. */
// biome-ignore lint/plugin: art is mixed into pixels here, not styled.
const WHITE = "#ffffff";

const { mix, pack, rgb } = pixelArt;
/** So much light of the theme's red, green and blue. */
export type Light = readonly [number, number, number];

/** How finely light is cut, and the most of it the picture gives. */
const LEVELS = 36;
const MOST = 0.95;
/** The curve from light to level, as film takes it, worked out once. */
const STEPS = 2048;
const FINE = 400;
const EXPOSED = Float32Array.from(
  { length: STEPS + 1 },
  (_, k) => MOST * (1 - Math.exp(-(k + 0.5) / FINE / MOST)) * LEVELS,
);
const WHITES = Float32Array.from(
  { length: LEVELS + 2 },
  (_, k) => 0.75 * smooth(0.58, 0.98, k / LEVELS),
);
/** A share of the strongest colour, made purer. */
const PURER = Float32Array.from({ length: STEPS + 1 }, (_, k) => 255 * (k / STEPS) ** 1.35);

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

/** The theme's colour nearest a hue, whatever it is named: the gold of some is their green. */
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

/** How many tones of heat are told apart, up to the brightest. */
export const TONES = 512;

/** What each thing shines with in a theme, and how light becomes ink. */
export function inksOf(palette: ThemePalette, small: boolean) {
  const dark = palette.mode === "dark";
  const pale = dark ? palette.bright_foreground : mix(palette.background, WHITE, 0.5);
  const red = nearest(palette, 8, 34) ?? palette.red;
  const golden = nearest(palette, 38, 24) ?? mix(red, pale, 0.55);
  const sea = nearest(palette, 200, 44) ?? palette.blue;
  const teal = nearest(palette, 184, 40) ?? palette.cyan;
  /** A colour as bright as light can be. */
  const lit = (color: string, purer = 1): Light => {
    const own = rgb(color);
    const most = Math.max(...own, 1);
    const [r, g, b] = own.map((value) => (value / most) ** purer) as [number, number, number];
    return [r, g, b];
  };
  const blend = (a: Light, b: Light, by: number): Light => [
    a[0] + (b[0] - a[0]) * by,
    a[1] + (b[1] - a[1]) * by,
    a[2] + (b[2] - a[2]) * by,
  ];
  // A fire that dies down reddens; a pink red is warmed with gold until it burns.
  const burns = ((hueOf(red)[0] + 60) % 360) - 60 >= 6 ? red : mix(red, golden, 0.72);
  const ember = lit(burns, 1.9);
  const flame = lit(mix(burns, golden, 0.6), 1.35);
  const gold = lit(golden, 1.1);
  const cream = lit(mix(golden, pale, 0.4));
  /** What rock shines with as it heats up, by tone: from black through ember, red and gold to
   * cream. Three numbers a tone. */
  const heat = new Float32Array((TONES + 1) * 3);
  for (let k = 0; k <= TONES; k++) {
    const tone = k / TONES;
    const color =
      tone < 0.62
        ? blend(ember, flame, smooth(0.2, 0.62, tone))
        : tone < 0.86
          ? blend(flame, gold, smooth(0.6, 0.86, tone))
          : blend(gold, cream, smooth(0.84, 1, tone));
    const power = 3 * tone ** 2.6;
    for (let c = 0; c < 3; c++) heat[k * 3 + c] = (color[c] as number) * power;
  }
  // Many a theme's green is nearly its sea: then it is mixed from the sea and gold.
  const green = nearest(palette, 105, 38);
  const moss = green ? lit(green, 1.3) : lit(mix(teal, golden, 0.5), 3);
  const lights = {
    sun: lit(mix(pale, golden, dark ? 0.8 : 0.92)),
    dusk: lit(mix(golden, burns, 0.72), 1.2),
    rock: lit(mix(golden, pale, 0.5)),
    sea: lit(sea, 1.5),
    shoal: lit(teal, 1.15),
    air: lit(mix(sea, teal, 0.6), 1.2),
    moss,
    silver: lit(mix(mix(pale, WHITE, 0.6), mix(sea, teal, 0.6), 0.84), 0.8),
    star: lit(mix(pale, WHITE, 0.6)),
  };
  // On paper the night is a deep tint of the theme's coolest: a body out of the Sun is as deep as
  // words over it allow, and the sky behind it far lighter, or neither would be told apart.
  const night = mix(sea, palette.magenta, 0.8);
  const depth = dark ? 0 : Math.min(0.5, 0.86 * quietLight(palette, [[night, 1]]));
  const tint = (share: number) => rgb(mix(night, palette.darker_background, share)) as Light;
  const solid = tint(depth);
  const sky = tint(depth * 0.42);
  const top = rgb(mix(pale, golden, dark ? 0.6 : 0.95));
  const quiet = quietLight(palette, [[pale, MOST]]);
  const calm = Math.min(1, small ? quiet * 1.25 : dark ? 0.76 + 0.34 * quiet : 0.7 + 0.3 * quiet);
  /** So much light of each colour as ink, cut into levels with `dither`, 0 to 1, over a body or
   * over the sky. */
  const ink = (r: number, g: number, b: number, dither: number, body: boolean): number => {
    const most = Math.max(r, g, b, 1e-4);
    const step = Math.floor((EXPOSED[Math.min(STEPS, (most * FINE) | 0)] as number) + dither);
    const white = WHITES[step] as number;
    const level = (step / LEVELS) * calm;
    const scale = STEPS / most;
    const [gr, gg, gb] = body ? solid : sky;
    const r1 = PURER[(Math.max(0, r) * scale) | 0] as number;
    const g1 = PURER[(Math.max(0, g) * scale) | 0] as number;
    const b1 = PURER[(Math.max(0, b) * scale) | 0] as number;
    const x = gr + (r1 + ((top[0] as number) - r1) * white - gr) * level;
    const y = gg + (g1 + ((top[1] as number) - g1) * white - gg) * level;
    const z = gb + (b1 + ((top[2] as number) - b1) * white - gb) * level;
    return ((255 << 24) | (z << 16) | (y << 8) | x) >>> 0;
  };
  return { lights, heat, ink, dark, ground: pack(sky) };
}
export type Inks = ReturnType<typeof inksOf>;
