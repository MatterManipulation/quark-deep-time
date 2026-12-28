import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import { quietLight } from "./quiet.ts";
import { smooth } from "./scene-noise.ts";

const { mix, rgb, threshold } = pixelArt;
const RADIANS = Math.PI / 180;
const lerp = (from: number, to: number, by: number) => from + (to - from) * by;

/** Red, green and blue, 1 a theme colour at its full. */
export type Color = readonly [number, number, number];
export type Vector = readonly [number, number, number];

export const blend = (a: Color, b: Color, by: number): Color => [
  lerp(a[0], b[0], by),
  lerp(a[1], b[1], by),
  lerp(a[2], b[2], by),
];
const times = (a: Color, by: number): Color => [a[0] * by, a[1] * by, a[2] * by];

/** The island lies at 17° south, as Moʻorea does, and the eye looks a little north of west. */
export const [SOUTH, EYE] = [-17 * RADIANS, 285 * RADIANS];
/** The sun is June's: it stands in the north at noon. So it lights the land from over the
 * eye's right shoulder in the morning, from the side at noon, and goes down before it. */
const SEASON = 23 * RADIANS;
/** Midday, and hours of sun on either side of it. A June day there is an hour shorter. */
const [NOON, HALF] = [12.4, 6.3];
/** How far the sky has turned from noon when the sun sets. */
const SETS = Math.acos(-Math.tan(SOUTH) * Math.tan(SEASON));

/** Toward the sun at `hour`: x right, y up, z away from the eye. */
export function sunAt(hour: number): Vector {
  let past = ((((hour - NOON) % 24) + 36) % 24) - 12;
  past =
    Math.abs(past) <= HALF
      ? (past / HALF) * SETS
      : Math.sign(past) * (SETS + ((Math.abs(past) - HALF) / (12 - HALF)) * (Math.PI - SETS));
  const up =
    Math.sin(SOUTH) * Math.sin(SEASON) + Math.cos(SOUTH) * Math.cos(SEASON) * Math.cos(past);
  const east = -Math.cos(SEASON) * Math.sin(past);
  const north =
    Math.cos(SOUTH) * Math.sin(SEASON) - Math.sin(SOUTH) * Math.cos(SEASON) * Math.cos(past);
  return [
    east * Math.cos(EYE) - north * Math.sin(EYE),
    up,
    east * Math.sin(EYE) + north * Math.cos(EYE),
  ];
}

/** The young moon follows the sun by this many hours, and sets that much after it. */
const MOON = 3.6;

/** What the light is at one moment. */
export interface Light {
  /** Toward the sun, whose glow the sky keeps after it has set. */
  sun: Vector;
  moon: Vector;
  /** Toward whichever of them things are lit by. */
  lamp: Vector;
  /** Its light, and what the whole sky sheds on things. */
  beam: Color;
  shed: Color;
  /** The sky overhead, half way down, and at its foot toward the sun and away from it. */
  high: Color;
  middle: Color;
  foot: Color;
  away: Color;
  /** 1 once the stars are out. */
  night: number;
  /** 0 with the sun on the horizon, 1 with it well up. */
  day: number;
}

/** Where a colour stands round the wheel, in degrees: red 0, green 120, blue 240. */
function hueOf([r, g, b]: Color): number {
  const [most, least] = [Math.max(r, g, b), Math.min(r, g, b)];
  if (most === least) return 0;
  const span = most - least;
  const turn = most === r ? (g - b) / span : most === g ? 2 + (b - r) / span : 4 + (r - g) / span;
  return ((turn + 6) % 6) * 60;
}

/** A theme's own colours for the things of this place, and how light becomes ink. */
export function lightOf(palette: ThemePalette, small: boolean) {
  const { red, yellow, green, blue, cyan, magenta } = palette;
  const dark = palette.mode === "dark";
  const pale = dark ? palette.bright_foreground : palette.background;
  const of = (color: string, share = 1): Color => {
    const [r, g, b] = rgb(color);
    return [(r / 255) * share, (g / 255) * share, (b / 255) * share];
  };
  const cream = mix(pale, yellow, 0.88);
  // Some themes' palest ink is blue: cloud and foam are whiter than that.
  const [warm, , cold] = rgb(pale);
  const white = mix(pale, yellow, cold > warm ? 0.8 : 1);
  const aqua = mix(cyan, green, 0.78);
  // Where a theme's green is a sea green, forest is that green sunk deep, with gold on its
  // crowns, and grass is all gold: land would be lost against the water otherwise.
  const teal = smooth(125, 170, hueOf(rgb(green)));
  const kinds = {
    forest: of(
      mix(mix(green, yellow, lerp(1, 0.8, teal)), cyan, lerp(0.8, 1, teal)),
      lerp(0.4, 0.27, teal),
    ),
    crowns: of(
      mix(mix(green, yellow, lerp(0.86, 0.6, teal)), cream, lerp(1, 0.92, teal)),
      lerp(0.66, 0.46, teal),
    ),
    meadow: of(
      mix(mix(green, yellow, lerp(0.7, 0.3, teal)), cream, lerp(1, 0.84, teal)),
      lerp(0.76, 0.66, teal),
    ),
    rock: of(mix(red, yellow, 0.45), 0.5),
    basalt: of(mix(mix(blue, red, 0.5), yellow, 0.6), 0.34),
    sand: of(mix(cream, pale, 0.5), 1),
    coral: of(mix(yellow, green, 0.55), 0.62),
    shallow: of(mix(aqua, white, 0.7), 1.75),
    lagoon: of(aqua, 1.8),
    channel: of(mix(aqua, blue, 0.5), 0.95),
    ocean: of(mix(blue, magenta, 0.86), 0.4),
    foam: of(white),
    cloud: of(white, 1.12),
    lava: of(mix(red, yellow, 0.62)),
    ember: of(red),
    molten: of(mix(yellow, pale, 0.55)),
    glow: of(mix(cyan, green, 0.7)),
    star: of(white, 1.1),
    milk: of(mix(mix(blue, magenta, 0.5), white, 0.5)),
    dust: of(mix(red, yellow, 0.6)),
  };

  // The sky and the sun by how high the sun stands, in degrees.
  const dusk = mix(red, yellow, 0.5);
  const rose = mix(mix(red, magenta, 0.75), pale, 0.76);
  const violet = mix(magenta, blue, 0.5);
  // On paper night is a pale blue wash, never a grey one.
  const [dim, late, soon] = dark ? [0.9, 1, 1] : [1.7, 1.6, 1.25];
  const skies: readonly (Pick<Light, "beam" | "shed" | "high" | "middle" | "foot" | "away"> & {
    at: number;
  })[] = [
    {
      at: -23,
      beam: of(blue, 0),
      shed: of(mix(blue, cyan, 0.8), 0.5 * dim),
      high: of(mix(blue, magenta, 0.62), 0.27 * dim),
      middle: of(mix(blue, magenta, 0.8), 0.36 * dim),
      foot: of(mix(blue, cyan, 0.5), 0.52 * dim),
      away: of(mix(blue, cyan, 0.5), 0.52 * dim),
    },
    {
      at: -13,
      beam: of(blue, 0),
      shed: of(mix(blue, magenta, 0.6), 0.36 * late),
      high: of(mix(blue, magenta, 0.7), 0.26 * late),
      middle: of(violet, 0.36 * late),
      foot: of(mix(rose, yellow, 0.7), 0.56 * late),
      away: of(mix(blue, magenta, 0.7), 0.4 * late),
    },
    {
      at: -3.5,
      beam: of(dusk, 0),
      shed: of(mix(violet, pale, 0.86), 0.46 * soon),
      high: of(mix(blue, magenta, 0.7), 0.44 * soon),
      middle: of(mix(violet, rose, 0.4), 0.6 * soon),
      foot: of(dusk, 0.9),
      away: of(mix(violet, blue, 0.5), 0.56 * soon),
    },
    {
      at: 2,
      beam: of(mix(dusk, yellow, 0.7), 0.8),
      shed: of(mix(violet, pale, 0.75), 0.5),
      high: of(mix(blue, magenta, 0.8), 0.56),
      middle: of(mix(mix(blue, pale, 0.6), rose, 0.6), 0.72),
      foot: of(mix(dusk, yellow, 0.35), 0.98),
      away: of(mix(rose, pale, 0.62), 0.78),
    },
    {
      at: 12,
      beam: of(mix(yellow, pale, 0.7), 1.2),
      shed: of(mix(blue, pale, 0.66), 0.48),
      high: of(blue, 0.62),
      middle: of(mix(blue, mix(yellow, pale, 0.4), 0.72), 0.74),
      foot: of(mix(yellow, cream, 0.55), 0.98),
      away: of(mix(mix(cyan, pale, 0.6), yellow, 0.75), 0.82),
    },
    {
      at: 32,
      beam: of(cream, 1.18),
      shed: of(mix(blue, pale, 0.6), 0.5),
      high: of(blue, 0.7),
      middle: of(mix(blue, cyan, 0.62), 0.8),
      foot: of(mix(cyan, pale, 0.58), 0.9),
      away: of(mix(cyan, pale, 0.58), 0.9),
    },
  ];
  const silver = of(mix(white, blue, 0.72), 0.42);
  const lightAt = (hour: number): Light => {
    const sun = sunAt(hour);
    const up = Math.asin(sun[1]) / RADIANS;
    let next = 1;
    while (next < skies.length - 1 && up > (skies[next] as (typeof skies)[number]).at) next++;
    const [a, b] = [skies[next - 1], skies[next]] as [
      (typeof skies)[number],
      (typeof skies)[number],
    ];
    const by = Math.min(1, Math.max(0, (up - a.at) / (b.at - a.at)));
    // The moon takes over once the sun's own light is gone, so nothing turns while it is lit.
    const moon = sunAt(hour - MOON);
    const moonlit = up < -4;
    const strong = smooth(-5, -11, up) * smooth(-0.02, 0.1, moon[1]);
    return {
      sun,
      moon,
      lamp: moonlit ? moon : sun,
      beam: moonlit ? times(silver, strong) : blend(a.beam, b.beam, by),
      shed: blend(a.shed, b.shed, by),
      high: blend(a.high, b.high, by),
      middle: blend(a.middle, b.middle, by),
      foot: blend(a.foot, b.foot, by),
      away: blend(a.away, b.away, by),
      night: 1 - smooth(-15, -5, up),
      day: smooth(-2, 16, up),
    };
  };

  /** Turns light into ink: how bright it is in even steps, ordered dither between them,
   * its hue kept. In the dark it shines on the theme's ground; on paper the deepest
   * shade is still pale enough for words to read. */
  const ground = rgb(palette.darker_background);
  const paper = rgb(palette.background);
  const STEPS = 30;
  const VIVID = 0.6;
  // Words lie over all of it on a phone, so it gives up some light for them there. In a window
  // only what is brightest does, in themes whose words stand out the least.
  const quiet = dark ? quietLight(palette, [[white, 0.7]]) : 1;
  const MOST = dark ? 0.9 : 1;
  const TONES = Float32Array.from({ length: 1024 }, (_, i) => {
    const value = (i / 1023) * 2;
    // Only the sun and the hottest lava come to a theme's full brightness.
    const full = smooth(1.3, 2, value) * 0.1;
    const tone = MOST * (1 - Math.exp((-value * 1.5) / MOST));
    return dark
      ? (tone + full) * (small ? quiet : lerp(1, quiet, 0.62 * smooth(0.2, 0.55, tone)))
      : 1 - Math.exp(-value * 1.75);
  });
  const ink = (r0: number, g0: number, b0: number, x: number, y: number) => {
    const most = Math.max(r0, g0, b0, 1e-4);
    // Laid on a dark ground a colour greys a little: its own hue is drawn out to make up.
    const least = Math.min(r0, g0, b0) * VIVID * Math.max(0, 1 - most * 0.75);
    const more = most / (most - least);
    const r = Math.max(0, r0 - least) * more;
    const g = Math.max(0, g0 - least) * more;
    const b = Math.max(0, b0 - least) * more;
    const tone = TONES[Math.min(1023, (most * 511.5) | 0)] as number;
    const level = Math.min(1, Math.floor(tone * STEPS + threshold(x, y)) / STEPS);
    let red: number;
    let grn: number;
    let blu: number;
    if (dark) {
      const by = (255 * level) / most;
      const keep = 1 - level;
      red = r * by + (ground[0] as number) * keep;
      grn = g * by + (ground[1] as number) * keep;
      blu = b * by + (ground[2] as number) * keep;
    } else {
      const lift = 0.5 + 0.5 * level;
      const by = level / most;
      const keep = 0.38;
      red =
        (paper[0] as number) * Math.min(1, lift * (keep + (1 - keep) * (r * by + 1 - level) * 1));
      grn = (paper[1] as number) * Math.min(1, lift * (keep + (1 - keep) * (g * by + 1 - level)));
      blu = (paper[2] as number) * Math.min(1, lift * (keep + (1 - keep) * (b * by + 1 - level)));
    }
    return ((255 << 24) | (blu << 16) | (grn << 8) | red) >>> 0;
  };
  return { kinds, lightAt, ink };
}
export type Lights = ReturnType<typeof lightOf>;
