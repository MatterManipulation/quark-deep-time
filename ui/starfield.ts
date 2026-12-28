import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import { createGlimmers, type Glimmer } from "./galaxy-life.ts";

const { colored, hash, inkList, mix, pick, rgb, seeded, threshold, tinter, valueNoise } = pixelArt;
type Pixels = pixelArt.Pixels;
type Rgb = pixelArt.Rgb;

/** A star swells and fades over two to five seconds, about once in two minutes. */
const GLIMMER = {
  salt: 0x6000000,
  every: 900,
  lasts: [16, 38],
  swells: 0.42,
  uneven: 1,
} as const satisfies Glimmer;
/** The galaxy band's half width in art pixels, how far along it its core
 * widens it, and the nucleus there, in art pixels along and across the band:
 * a bulge of light round a brighter heart. */
const BAND = {
  width: 14,
  core: 70,
  nucleus: { along: 52, across: 34 },
  heart: { along: 22, across: 14 },
} as const;
/** Andromeda in art pixels: its disk's half length and half width, seen
 * nearly edge-on, and its two companions, placed and sized in half lengths. */
const ANDROMEDA = {
  length: 26,
  width: 8,
  companions: [
    { along: 0.06, across: 0.36, length: 0.06, width: 0.06 },
    { along: -0.15, across: -0.6, length: 0.11, width: 0.07 },
  ],
} as const;

/** The field's inks: each a ramp, dark to bright, a lone ink a ramp of one. */
function inks(palette: ThemePalette) {
  const { foreground, accent, magenta, yellow } = palette;
  const tint = tinter(palette);
  // The core glows warm: starlight on a dark theme; on a light one, where
  // the foreground is dark ink, a warmer color than the band's.
  const warm = mix(palette.mode === "dark" ? foreground : magenta, yellow, 0.5);
  return inkList({
    sky: [rgb(palette.darker_background)],
    // Cool star clouds along the band, warming toward its core.
    band: [
      tint(magenta, 0.06),
      tint(magenta, 0.1),
      tint(mix(magenta, foreground, 0.5), 0.14),
      tint(warm, 0.19),
      tint(warm, 0.27),
      tint(mix(warm, yellow, 0.6), 0.38),
    ],
    bandStars: [tint(foreground, 0.2), tint(foreground, 0.32)],
    // A cool disk round a warm core, like the band, brightening to starlight.
    galaxy: [
      tint(magenta, 0.07),
      tint(mix(magenta, foreground, 0.5), 0.12),
      tint(warm, 0.19),
      tint(warm, 0.28),
      tint(mix(warm, foreground, 0.4), 0.42),
      tint(foreground, 0.65),
    ],
    stars: [tint(foreground, 0.18), tint(foreground, 0.3), tint(foreground, 0.43)],
    accentStar: [tint(accent, 0.55)],
    brightStar: [tint(foreground, 0.85)],
    brightStarRays: [tint(foreground, 0.3)],
    // A glimmer is a step brighter than the star, never a flash.
    glimmerStar: [tint(foreground, 0.6)],
    glimmerAccent: [tint(accent, 0.8)],
    glimmerHeart: [tint(foreground, 0.95)],
    glimmerRays: [tint(foreground, 0.5)],
    glimmerFarRays: [tint(foreground, 0.18)],
  });
}
type Layout = ReturnType<typeof inks>["layout"];

/** A pixel to recolor on the star field, in art pixels. */
export interface SkyChange {
  x: number;
  y: number;
  color: Rgb;
  /** On a `clear` field, the pixel goes back to showing nothing. */
  clear?: boolean;
}

export interface Starfield {
  pixels: Pixels;
  /** The star pixels that change at `tick`, as glimmers swell and fade. Any
   * integer tick works; ending a glimmer restores the painted color. */
  glimmer(tick: number): SkyChange[];
}

/** A galaxy band through (`x`, `y`) across `normal`, a unit vector, its core
 * `core` art pixels along it: rightward when positive. */
interface Band {
  x: number;
  y: number;
  normal: readonly [number, number];
  core: number;
}

/** How bright the band is at a point, 0–1: star clouds, wider in places and
 * swelling round the nucleus at its core, with ragged edges and a lane of
 * dark dust winding down its middle, across the nucleus too. */
function bandLight(band: Band, noise: (x: number, y: number) => number, next: () => number) {
  const [nx, ny] = band.normal;
  const clouds = valueNoise(next);
  const lanes = valueNoise(next);
  return (x: number, y: number) => {
    const across = (x - band.x) * nx + (y - band.y) * ny;
    const along = (x - band.x) * ny - (y - band.y) * nx;
    const fromCore = (along - band.core) / BAND.core;
    const bulge = Math.exp(-fromCore * fromCore);
    const half = BAND.width * (1 + 0.8 * bulge) * (0.55 + 0.9 * clouds(along / 40, 3.5));
    const t = across / half;
    const texture = 0.6 * noise(x / 9, y / 7) + 0.4 * clouds(x / 4 + 5, y / 4 + 9);
    const oval = (size: { along: number; across: number }) =>
      Math.exp(-(((along - band.core) / size.along) ** 2) - (across / size.across) ** 2);
    let light =
      Math.exp(-1.3 * t * t) * (0.4 + 0.4 * texture) * (0.75 + 0.25 * bulge) +
      oval(BAND.nucleus) * (0.25 + 0.2 * texture) +
      oval(BAND.heart) * 0.5;
    const lane = (t - 0.2 * Math.sin(along / 41 + 1)) / (0.2 + 0.1 * lanes(along / 17, 8.5));
    const dust =
      Math.exp(-lane * lane) * Math.min(1, Math.max(0, lanes(x / 11, y / 11) * 2.2 - 0.5));
    // Dust dims the nucleus behind it less than the band, which it hides.
    light *= 1 - dust * (0.85 - 0.35 * oval(BAND.heart));
    return Math.min(1, light);
  };
}

/** Where Andromeda shows: centered on (`x`, `y`), its long axis `angle`
 * radians from the horizontal. */
interface Galaxy {
  x: number;
  y: number;
  angle: number;
}

/** How bright Andromeda is at a point, 0–1: a disk whose arms show as rings,
 * seen nearly edge-on round a bright core, with lanes of dust arcing along
 * its near side, and its two small companions. */
function galaxyLight(galaxy: Galaxy) {
  const { length, width, companions } = ANDROMEDA;
  const [cos, sin] = [Math.cos(galaxy.angle), Math.sin(galaxy.angle)];
  const flat = width / length;
  return (x: number, y: number) => {
    const dx = x + 0.5 - galaxy.x;
    const dy = y + 0.5 - galaxy.y;
    // Along and across the long axis, in half lengths.
    const along = (dx * cos + dy * sin) / length;
    const across = (dy * cos - dx * sin) / length;
    const r = Math.hypot(along, across / flat);
    const disk = Math.exp(-1.8 * r) * (0.82 + 0.18 * Math.cos(r * 20));
    const core = Math.exp(-((r / 0.14) ** 2));
    const lanes =
      Math.exp(-(((r - 0.5) / 0.07) ** 2)) + 0.7 * Math.exp(-(((r - 0.75) / 0.06) ** 2));
    const near = Math.min(1, Math.max(0, 0.5 + across / flat));
    let light = disk * (1 - 0.65 * lanes * near) + core * 0.7;
    for (const companion of companions)
      light +=
        0.55 *
        Math.exp(
          -(((along - companion.along) / companion.length) ** 2) -
            ((across - companion.across) / companion.width) ** 2,
        );
    return Math.min(1, light);
  };
}

/** A field: its `seed`; a galaxy band when the view is from inside one;
 * Andromeda when it is placed; one star to every `sparsity` art pixels (160
 * unless given); `galaxies` faint distant ones scattered over it; and with
 * `clear`, no ground, only stars, for a sky drawn under them. */
type Field = {
  seed: number;
  band?: Band;
  andromeda?: Galaxy;
  sparsity?: number;
  galaxies?: number;
  clear?: boolean;
};

/** A field as places in its inks (`inkList`): what every theme shares. */
interface Drawing {
  /** Each pixel's ink, row by row. */
  places: Uint8Array;
  /** Each star's glimmer: the pixels it lights and the ink of each. */
  stars: { lit: (readonly [number, number, number])[] }[];
}

function draw(layout: Layout, width: number, height: number, field: Field): Drawing {
  const { band } = field;
  const places = new Uint8Array(width * height);
  const put = (x: number, y: number, place: number) => {
    if (x >= 0 && y >= 0 && x < width && y < height) places[y * width + x] = place;
  };
  const next = seeded(field.seed);
  // The band draws from a stream of its own, so the stars keep their places.
  const light = band && bandLight(band, valueNoise(next), seeded(field.seed ^ 0xba4d));
  if (!light) places.fill(field.clear ? 0 : layout.sky.first);
  else
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const glow = light(x, y);
        // Dithered between the sky and each tone in turn.
        const tone = Math.floor(glow * layout.band.steps + threshold(x, y) - 0.5) - 1;
        put(
          x,
          y,
          tone < 0 ? layout.sky.first : layout.band.first + Math.min(tone, layout.band.steps - 1),
        );
        // Faint stars too many to count, where the band is bright.
        const crowd = glow * glow * 0.1;
        const speck = hash(x * 7919 + field.seed, y);
        if (speck < crowd) put(x, y, pick(layout.bandStars, speck / crowd, 0.5));
      }
  if (field.galaxies) {
    // Distant galaxies: a few pixels each, a brighter core in the larger ones,
    // from a stream of their own.
    const far = seeded(field.seed ^ 0x9a1a);
    for (let count = field.galaxies; count > 0; count--) {
      const x = Math.floor(far() * width);
      const y = Math.floor(far() * height);
      const size = far();
      const angle = far() * Math.PI;
      const flat = 0.3 + far() * 0.7;
      const length = 1 + size * size * 3.5;
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      const reach = Math.ceil(length) + 1;
      for (let dy = -reach; dy <= reach; dy++)
        for (let dx = -reach; dx <= reach; dx++) {
          const along = (dx * cos + dy * sin) / length;
          const across = (dy * cos - dx * sin) / (length * flat);
          const glow = Math.exp(-2 * (along * along + across * across)) * (0.25 + size * 0.35);
          const tone = Math.floor(glow * layout.galaxy.steps + threshold(x + dx, y + dy) - 0.5) - 1;
          if (tone >= 0) put(x + dx, y + dy, layout.galaxy.first + Math.min(tone, 2));
        }
    }
  }
  if (field.andromeda) {
    const { x: cx, y: cy } = field.andromeda;
    const reach = ANDROMEDA.length + 2;
    const glow = galaxyLight(field.andromeda);
    const { first, steps } = layout.galaxy;
    for (let y = Math.floor(cy - reach); y < cy + reach; y++)
      for (let x = Math.floor(cx - reach); x < cx + reach; x++) {
        const tone = Math.floor(glow(x, y) * steps + threshold(x, y) - 0.5) - 1;
        if (tone >= 0) put(x, y, first + Math.min(tone, steps - 1));
      }
  }
  const rays = (distance: number) =>
    [
      [distance, 0],
      [-distance, 0],
      [0, distance],
      [0, -distance],
    ] as const;
  const stars: Drawing["stars"] = [];
  for (let count = Math.round((width * height) / (field.sparsity ?? 160)); count > 0; count--) {
    const x = Math.floor(next() * width);
    const y = Math.floor(next() * height);
    const kind = next();
    const lit: [number, number, number][] = [];
    if (kind > 0.97) {
      put(x, y, layout.brightStar.first);
      for (const [dx, dy] of rays(1)) put(x + dx, y + dy, layout.brightStarRays.first);
      lit.push([x, y, layout.glimmerHeart.first]);
      for (const [dx, dy] of rays(1)) lit.push([x + dx, y + dy, layout.glimmerRays.first]);
      for (const [dx, dy] of rays(2)) lit.push([x + dx, y + dy, layout.glimmerFarRays.first]);
    } else if (kind > 0.9) {
      put(x, y, layout.accentStar.first);
      lit.push([x, y, layout.glimmerAccent.first]);
    } else {
      put(x, y, pick(layout.stars, kind / 0.9, 0.5));
      lit.push([x, y, layout.glimmerStar.first]);
    }
    // Two more draws, which keep the stars after it in their places.
    next();
    next();
    stars.push({
      lit: lit.filter(([px, py]) => px >= 0 && py >= 0 && px < width && py < height),
    });
  }
  return { places, stars };
}

/** How many fields stay drawn: the sizes of both backdrops on a screen or two,
 * not every size the window has been. */
const KEPT = 4;
/** Drawn fields by size and field, the most recently used last. */
const drawings = new Map<string, Drawing>();

function drawn(layout: Layout, width: number, height: number, field: Field): Drawing {
  const key = JSON.stringify([width, height, field]);
  const drawing = drawings.get(key) ?? draw(layout, width, height, field);
  drawings.delete(key);
  drawings.set(key, drawing);
  for (const old of drawings.keys()) {
    if (drawings.size <= KEPT) break;
    drawings.delete(old);
  }
  return drawing;
}

/** The still star field: a galaxy band and Andromeda when they are placed,
 * distant galaxies when asked for, and three tiers of stars, each of which
 * glimmers now and then. One `seed` gives
 * the same field in every theme, so it is drawn once per size and a theme,
 * or another backdrop of that size, only recolors it, without moving a star. */
export function createStarfield(
  palette: ThemePalette,
  width: number,
  height: number,
  field: Field,
): Starfield {
  const { layout, words, color } = inks(palette);
  const { places, stars } = drawn(layout, width, height, field);
  const glimmers = createGlimmers(GLIMMER, stars.length);
  /** The stars alight at the last tick. */
  let alight = new Set<number>();
  return {
    pixels: { width, height, data: new Uint8ClampedArray(colored(places, words).buffer) },
    glimmer(tick) {
      const changes: SkyChange[] = [];
      const now = new Set<number>();
      const show = (star: number, light: number) => {
        for (const [x, y, place] of stars[star]?.lit ?? []) {
          // Ending restores the painted ink, which a neighbour's may have covered.
          const under = places[y * width + x] as number;
          const [from, to] = [color(under), color(place)];
          const mixed = from.map((value, k) =>
            Math.round(value + ((to[k] as number) - value) * light),
          ) as unknown as Rgb;
          const isClear = under === 0 && light === 0;
          changes.push({ x, y, color: mixed, ...(isClear ? { clear: true } : {}) });
        }
      };
      glimmers(tick, (star, _, light) => {
        now.add(star);
        show(star, light);
      });
      for (const star of alight) if (!now.has(star)) show(star, 0);
      alight = now;
      return changes;
    },
  };
}
