import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import type { Scene } from "./andromeda-model.ts";
import { fbm, filaments, noise, noiseTable, scatter, smooth, tiled } from "./noise.ts";
import { fromStage, type Stage, stageOf } from "./stage.ts";

const { inkList, mix, rgb, threshold, tinter } = pixelArt;

/** CSS pixels per art pixel, as the Milky Way's. */
export const PIXEL = 4;
/** The painting is repainted every this many ticks, 6 s, a share a tick:
 * the scene changes slowly, and even at the pass a share's lag is a pixel at
 * most. */
export const REPAINT = 48;
/** The shares of the glow's levels, faint to brightest. */
const LEVELS = [
  0.04, 0.055, 0.075, 0.1, 0.13, 0.17, 0.22, 0.28, 0.33, 0.39, 0.45, 0.52, 0.6, 0.68, 0.76, 0.84,
  0.91, 0.97,
] as const;
const TOP = LEVELS.length - 1;
/** The brightest level the painted glow reaches: all of them, so the cores
 * glow fully; on a small stage, where a window's words lie over all of it,
 * little enough that they read over the cores through the glass. */
const CAP = { full: TOP, small: 13 } as const;

const SEEDS = {
  arms: 0x3d1c7e55,
  clumps: 0x29a4f1c3,
  dust: 0x5e2b9d17,
  breaks: 0x6f13ac29,
  knots: 0x12cd8e4b,
  sky: 0x7a3e5c91,
  burst: 0x44b19e07,
  stream: 0x0f6a3d85,
} as const;

/** The scene's inks: each glow a ramp of levels shifting hue as it brightens,
 * every ramp mixing theme hues with each other, never with grey. */
export function inks(palette: ThemePalette) {
  const { foreground, yellow, blue, magenta, red, cyan } = palette;
  const tint = tinter(palette);
  const dark = palette.mode === "dark";
  const white = (color: string) => (dark ? mix(color, foreground, 0.6) : color);
  // Paler toward starlight: on a light theme the hue itself, as the
  // foreground's slate would stain it.
  const paler = (color: string, amount: number) => (dark ? mix(color, foreground, amount) : color);
  const soft = dark ? 1 : 0.6;
  const ramp = (shadow: string, middle: string, light: string) =>
    LEVELS.map((share, level) => {
      const f = level / TOP;
      const color =
        f < 0.35
          ? mix(shadow, middle, f / 0.35)
          : f < 0.65
            ? middle
            : mix(middle, light, (f - 0.65) / 0.35);
      return tint(color, share * soft);
    });
  const amber = mix(yellow, red, 0.3);
  // Nebulae glow red with hydrogen: the theme's pink touched with red, or its
  // red where its magenta is only another blue, so they never glow teal.
  const hueOf = (color: string) => {
    const [r, g, b] = rgb(color).map((v) => v / 255) as [number, number, number];
    const [max, min] = [Math.max(r, g, b), Math.min(r, g, b)];
    if (max === min) return 0;
    const d = max - min;
    const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return (h * 60 + 360) % 360;
  };
  const apart = (a: string, b: string) => {
    const d = Math.abs(hueOf(a) - hueOf(b)) % 360;
    return Math.min(d, 360 - d);
  };
  const glowing =
    apart(magenta, blue) < 30 || apart(magenta, cyan) < 30 ? red : mix(magenta, red, 0.75);
  return inkList({
    // Milkomeda's glow, and its companions' before it: one gold from its
    // faintest level to the middle, paling to cream close to white at the
    // heart, so a glow spread over the whole sky changes only in brightness
    // and shows no ring of another colour anywhere in it.
    pale: LEVELS.map((share, level) => {
      const f = level / TOP;
      // (`mix(a, b, t)` takes `t` of `a`.) A warm gold touched with rose,
      // so its faint reaches never go olive; then warm white at the heart.
      const gilt = paler(mix(yellow, magenta, 0.78), 0.85);
      const hot = dark ? mix(palette.bright_foreground, yellow, 0.6) : yellow;
      const color = f < 0.55 ? gilt : mix(hot, gilt, (f - 0.55) / 0.45);
      return tint(color, share * soft);
    }),
    gold: LEVELS.map((share, level) => {
      const f = level / TOP;
      const shadow = mix(magenta, blue, 0.3);
      const gilt = mix(amber, yellow, 0.6);
      const cream = paler(yellow, 0.35);
      const color =
        f < 0.3
          ? mix(shadow, gilt, f / 0.3)
          : f < 0.6
            ? mix(gilt, cream, (f - 0.3) / 0.3)
            : mix(cream, white(yellow), (f - 0.6) / 0.4);
      return tint(color, share * soft);
    }),
    // The inner disc of old stars: tan.
    warm: ramp(mix(magenta, blue, 0.3), mix(yellow, red, 0.25), white(yellow)),
    // The arms: blue, violet at their faint edges.
    blue: ramp(mix(blue, magenta, 0.25), blue, white(blue)),
    // The outer disc and the halo: lavender.
    cool: ramp(mix(blue, magenta, 0.4), mix(blue, magenta, 0.3), white(blue)),
    // Where young blue light and old warm light meet: mauve, so the one
    // passes into the other without an edge.
    mauve: ramp(
      mix(blue, magenta, 0.5),
      mix(mix(blue, yellow, 0.5), magenta, 0.35),
      mix(white(blue), white(yellow), 0.5),
    ),
    // Dust across the warm disc: the glow a step redder.
    rust: ramp(mix(red, magenta, 0.25), mix(red, yellow, 0.4), mix(yellow, red, 0.3)),
    // Star-forming gas: pink, white-pink at its hottest.
    gas: [
      tint(magenta, 0.3),
      tint(magenta, 0.46),
      tint(magenta, 0.66),
      tint(mix(magenta, white(magenta), 0.3), 0.8),
      tint(white(magenta), 0.9),
    ],
    // From the pass on, nebula complexes: a red-pink glow of lit gas, and
    // hot white-pink cores in it.
    haze: ramp(mix(glowing, magenta, 0.6), glowing, white(glowing)),
    hot: [tint(mix(glowing, white(glowing), 0.4), 0.78), tint(white(glowing), 0.92)],
    // The shells round the merged galaxy: the torn discs' stars, teal-blue,
    // as round NGC 474.
    shell: ramp(mix(blue, magenta, 0.7), mix(cyan, blue, 0.45), white(cyan)),
    // The Milky Way's band, seen edge-on: its star clouds.
    band: ramp(mix(blue, magenta, 0.55), paler(blue, 0.4), white(blue)),
    // From the pass, its star clouds opened up: cream-white at their
    // brightest, blue in their faint reaches.
    openBand: ramp(
      mix(blue, magenta, 0.55),
      paler(blue, 0.55),
      mix(white(blue), white(yellow), 0.5),
    ),
    youngStars: [
      tint(white(cyan), 0.5 * soft),
      tint(white(blue), 0.72 * soft),
      tint(white(blue), 0.88 * soft),
    ],
    // Old stars, gold-white: Milkomeda's swarm round us, and globular clusters.
    oldStars: [
      tint(white(yellow), 0.24),
      tint(white(yellow), 0.4),
      tint(white(yellow), 0.6),
      tint(white(yellow), 0.8),
    ],
    // Our own galaxy's stars in front: most of them faint.
    stars: [
      tint(foreground, 0.18),
      tint(foreground, 0.3),
      tint(foreground, 0.5),
      tint(foreground, 0.75),
    ],
    // Galaxies far behind Andromeda, dim: old ellipticals cream, spirals'
    // discs blue.
    distant: [0.12, 0.17, 0.24, 0.33].map((share) => tint(paler(yellow, 0.45), share * soft)),
    distantCool: [0.12, 0.17, 0.24, 0.33].map((share) => tint(paler(blue, 0.35), share * soft)),
    nucleus: [tint(white(yellow), 0.66 * soft), tint(white(yellow), 0.8 * soft)],
    nebula: [tint(magenta, 0.5), tint(magenta, 0.68), tint(white(magenta), 0.8)],
    cluster: [tint(white(blue), 0.5), tint(white(blue), 0.65), tint(white(blue), 0.8)],
    rim: [rgb(palette.darker_background)],
    label: [tint(foreground, 0.5)],
  });
}
export type Inks = ReturnType<typeof inks>;
export type Layout = Inks["layout"];

/** exp(−x²) by x², from a table. */
const GAUSS = Float32Array.from({ length: 1025 }, (_, i) => Math.exp(-i / 64));
const gauss = (x: number) => {
  const at = x * x * 64;
  return at >= 1024 ? 0 : (GAUSS[at | 0] as number);
};

/** Andromeda's disc in its own plane, drawn once: tables over u, v ∈ ±SPAN/2,
 * in units of its half length. Its arms are two tightly wound spirals, so they
 * read as the rings its photographs show, the brightest 10 kpc out. */
const TABLE = 360;
const SPAN = 3.2;
interface Disc {
  /** Young blue light along the arms, 0–1. */
  arms: Float32Array;
  /** Dust in thin broken lanes along the arms' inner edges, 0–1. */
  dust: Float32Array;
  /** Where stars are forming: sites along the arms, 0–1. */
  knots: Float32Array;
}
const disc = (() => {
  let made: Disc | undefined;
  return (): Disc => {
    if (made) return made;
    const count = TABLE * TABLE;
    const arms = new Float32Array(count);
    const dust = new Float32Array(count);
    const knots = new Float32Array(count);
    const pitch = 7 * (Math.PI / 180);
    const tan = Math.tan(pitch);
    for (let j = 0; j < TABLE; j++)
      for (let i = 0; i < TABLE; i++) {
        const u = ((i + 0.5) / TABLE - 0.5) * SPAN;
        const v = ((j + 0.5) / TABLE - 0.5) * SPAN;
        const r = Math.max(0.01, Math.hypot(u, v));
        const phi = Math.atan2(v, u);
        const cell = j * TABLE + i;
        let crest = 0;
        let lane = 0;
        // Two arms, half a turn apart, wound from 0.18 out to the edge; a
        // little wandering, so no winding is a perfect ellipse.
        for (let k = 0; k < 2; k++) {
          const wander = 0.06 * (noise(phi * 1.3 + k * 9, r * 3, SEEDS.arms ^ k) - 0.5);
          const along =
            Math.log(r / 0.18) / tan - phi - k * Math.PI + wander / (r * Math.sin(pitch));
          let offset = along % (2 * Math.PI);
          if (offset < 0) offset += 2 * Math.PI;
          if (offset > Math.PI) offset -= 2 * Math.PI;
          const across = r * offset * Math.sin(pitch);
          const width = 0.022 + 0.035 * r;
          const there = smooth(0.18, 0.3, r) * (1 - smooth(0.85, 1.3, r));
          // Brightest at the 10 kpc ring, half the half length out.
          const ring = 0.55 + 0.45 * Math.exp(-(((r - 0.48) / 0.16) ** 2));
          // Light thins out from the crest; on the outer side more slowly.
          const x = across / width;
          // Thicker and thinner along its length, broken for a stretch here
          // and there.
          const swell = 0.55 + 0.9 * noise(r * 6 + k * 4, phi * 1.5 + k, SEEDS.arms ^ (k + 8));
          const gap = smooth(0.25, 0.4, noise(r * 4 + phi * 0.6, k * 5.1, SEEDS.breaks ^ (k + 3)));
          crest = Math.max(
            crest,
            there * ring * swell * (0.25 + 0.75 * gap) * (x < 0 ? gauss(x / 1.1) : gauss(x / 1.8)),
          );
          // Dust lanes run along the inner edge, broken: a broad band that
          // reddens the light, and in it a few darker threads that waver
          // along it rather than one stroke.
          const laneX = (across + width * 0.9) / (width * 0.85);
          const threads = filaments(r * 38 + k * 3, phi * 4 + k * 2, SEEDS.dust ^ k, 2.2);
          const breaks = smooth(
            0.36,
            0.5,
            noise(r * 7 + phi * 1.6, k * 7.7 + phi * 1.3, SEEDS.breaks ^ k),
          );
          lane = Math.max(lane, there * gauss(laneX) * (0.45 + 0.6 * threads) * breaks);
        }
        arms[cell] = crest;
        // Fine dust between the arms too, across the inner disc.
        const fine =
          r < 0.8
            ? 0.45 * filaments(u * 9, v * 9, SEEDS.dust ^ 0x77, 3) * (1 - smooth(0.5, 0.8, r))
            : 0;
        dust[cell] = Math.min(1, lane + fine * smooth(0.12, 0.22, r));
        // Sites where the arms' knots crowd, most along the 10 kpc ring
        // beside its dust; long quiet stretches between.
        knots[cell] =
          crest *
          smooth(0.55, 0.72, fbm(u * 4.5, v * 4.5, SEEDS.knots, 2)) *
          smooth(0.45, 0.7, noise(u * 22, v * 22, SEEDS.knots ^ 0x31)) *
          smooth(0.3, 0.42, r) *
          (0.6 + 0.6 * Math.exp(-(((r - 0.5) / 0.14) ** 2)));
      }
    made = { arms, dust, knots };
    return made;
  };
})();

/** A table at (u, v), bilinear; 0 outside it. */
function sample(table: Float32Array, u: number, v: number): number {
  const fx = (u / SPAN + 0.5) * TABLE - 0.5;
  const fy = (v / SPAN + 0.5) * TABLE - 0.5;
  if (fx < 0 || fy < 0 || fx >= TABLE - 1 || fy >= TABLE - 1) return 0;
  const ix = fx | 0;
  const iy = fy | 0;
  const tx = fx - ix;
  const ty = fy - iy;
  const at = iy * TABLE + ix;
  const a = table[at] as number;
  const b = table[at + 1] as number;
  const c = table[at + TABLE] as number;
  const d = table[at + TABLE + 1] as number;
  return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
}

/** What each pixel of a stage keeps: where it is in the scene, in units of
 * the half view, and its dithers. */
export interface Geometry {
  width: number;
  height: number;
  stage: Stage;
  x: Float32Array;
  y: Float32Array;
  dither: Float32Array;
  hueDither: Float32Array;
}

export function measure(width: number, height: number): Geometry {
  const count = width * height;
  const x = new Float32Array(count);
  const y = new Float32Array(count);
  const dither = new Float32Array(count);
  const hueDither = new Float32Array(count);
  const stage = stageOf(width, height);
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      const at = j * width + i;
      [x[at], y[at]] = fromStage(stage, i + 0.5, j + 0.5);
      dither[at] = threshold(i, j);
      hueDither[at] = threshold(i + 2, j + 1);
    }
  return { width, height, stage, x, y, dither, hueDither };
}

const measured = new Map<string, Geometry>();
export function geometryOf(width: number, height: number): Geometry {
  const key = `${width}x${height}`;
  const geometry = measured.get(key) ?? measure(width, height);
  measured.delete(key);
  measured.set(key, geometry);
  for (const old of measured.keys()) {
    if (measured.size <= 3) break;
    measured.delete(old);
  }
  return geometry;
}

/** A level from a raw one, dithered: as it is below the last few steps,
 * then easing into the brightest, so a bright heart keeps its gradient
 * instead of flattening into a disc. */
function softLevel(raw: number, dither: number, cap: number): number {
  const knee = cap - 1.5;
  const eased = raw <= knee ? raw : knee + 2 * (1 - Math.exp(-(raw - knee) / 2));
  return Math.min(cap, Math.floor(eased + dither - 0.5));
}

/** Sky textures, drawn once, read as tiles: soft clouds, and ridged noise
 * for dust filaments and the burst's nebulae. */
const sky = (() => {
  let made:
    | {
        clouds: ReturnType<typeof noiseTable>;
        ridges: ReturnType<typeof noiseTable>;
        grain: ReturnType<typeof noiseTable>;
      }
    | undefined;
  return () => {
    made ??= {
      clouds: noiseTable(192, 4, SEEDS.sky, 4),
      ridges: noiseTable(192, 5, SEEDS.stream, 4, true),
      grain: noiseTable(128, 16, SEEDS.burst, 2),
    };
    return made;
  };
})();

/** A curved stream of stars: light along a circular arc round (`cx`, `cy`)
 * of radius `radius`, from angle `from` to `to` (radians), `width` across,
 * all in degrees, fading at both ends and thinning out on both sides. */
function streamLight(
  X: number,
  Y: number,
  s: { cx: number; cy: number; radius: number; from: number; to: number; width: number },
): number {
  const dx = X - s.cx;
  const dy = Y - s.cy;
  const across = Math.hypot(dx, dy) - s.radius;
  let angle = Math.atan2(dy, dx);
  const middle = (s.from + s.to) / 2;
  const half = Math.abs(s.to - s.from) / 2;
  angle -= Math.round((angle - middle) / (2 * Math.PI)) * 2 * Math.PI;
  const t = (angle - middle) / half;
  if (Math.abs(t) > 1.2) return 0;
  const ends = 1 - smooth(0.55, 1.15, Math.abs(t));
  return ends * gauss(across / (s.width * (0.6 + 0.4 * (1 - Math.abs(t)))));
}

/** The final merger's plumes: the angle each is thrown out at, radians,
 * its length, in degrees, and its spread, radians. */
const PLUMES = [
  [0.6, 9, 0.35],
  [2.5, 7, 0.45],
  [4.3, 11, 0.3],
] as const;

/** The loops the falling-back tails make round the new heart: their
 * centres, degrees; their sizes, in half-light radii; the arcs they span,
 * radians; and how thick they are, degrees. */
const LOOPS = [
  { cx: 6, cy: -4, reach: 0.75, from: 0.5, to: 2.3, width: 0.8 },
  { cx: -7, cy: 3, reach: 1.0, from: 3.6, to: 5.3, width: 1.0 },
  { cx: 4, cy: 6, reach: 1.3, from: 1.4, to: 2.9, width: 1.3 },
] as const;

/** The line the new galaxy's dust lane settles on, radians from the
 * stage's horizontal: the merger's tangled dust lies along it already. */
const LANE = { angle: 0.98, cos: Math.cos(0.98), sin: Math.sin(0.98) } as const;

/** The shells: when the first forms, billions of years from now, how many
 * form, and how far apart. */
const SHELL = { first: 6.5, count: 22, every: 0.5, axis: -0.45 } as const;

/** Plumes of torn disc stars round the new heart, as arcs: centres and
 * sizes in half-light radii, the arcs they span, radians, and their width. */
const FANS = [
  { cx: 0.35, cy: -0.55, reach: 0.9, from: 3.3, to: 5.6, width: 0.14 },
  { cx: -0.5, cy: 0.3, reach: 1.15, from: 0.2, to: 1.9, width: 0.18 },
  { cx: 0.2, cy: 0.6, reach: 1.4, from: 4.0, to: 5.4, width: 0.2 },
] as const;

/** The shells standing at `scene`'s time, worked out once a frame: each
 * born half a billion years after the last, off the centre a little so none
 * is concentric with the next, most on either side of the line the two
 * galaxies fell in along, a quarter to a third of a turn wide, creeping
 * outward, and fainter each generation as the torn stars spread thinner. */
function shellsAt(scene: Scene) {
  const Er = scene.elliptical.radius;
  const found: {
    k: number;
    ox: number;
    oy: number;
    radius: number;
    side: number;
    open: number;
    strength: number;
  }[] = [];
  for (let k = 0; k < SHELL.count; k++) {
    // Further apart as time goes on.
    const born = SHELL.first + SHELL.every * k * (1 + 0.06 * k) + 0.25 * scatter(k, 1, SEEDS.sky);
    const age = scene.time - born;
    if (age <= 0) break;
    const strength =
      smooth(0, 0.7, age) * Math.exp(-age / 8) * Math.exp(-(born - SHELL.first) / 24) * 0.95;
    if (strength < 0.01) continue;
    const lean = 2 * Math.PI * scatter(k, 5, SEEDS.sky);
    found.push({
      k,
      ox: 0.14 * Er * Math.cos(lean),
      oy: 0.14 * Er * Math.sin(lean),
      radius: Er * (0.3 + 0.33 * age ** 0.7) * (0.9 + 0.2 * scatter(k, 2, SEEDS.sky)),
      side: SHELL.axis + (k % 2) * Math.PI + 0.9 * (scatter(k, 3, SEEDS.sky) - 0.5),
      open: 0.45 + 0.3 * scatter(k, 4, SEEDS.sky),
      strength,
    });
  }
  return found;
}

/** The scene at one moment, as places in its inks, into `places`, every
 * `REPAINT`th pixel from `share`. Layer on layer: a faint sky glow; the Milky
 * Way's band when the view is wide enough to hold it; Andromeda, a warm bulge
 * in a tilted disc of old stars, its arms blue clouds of young stars, thin
 * dust lanes along their inner edges, darkest on the near side where they
 * cross the bulge; its companions; and later the pass's starburst, the
 * streams, the two cores and the elliptical they become. */
export function paintScene(
  geometry: Geometry,
  layout: Layout,
  scene: Scene,
  places: Uint8Array,
  share: number,
) {
  const { x: gx, y: gy, dither, hueDither } = geometry;
  const tables = disc();
  const { clouds, ridges, grain } = sky();
  const cap = geometry.stage.small ? CAP.small : CAP.full;
  const W = scene.field;
  const A = scene.andromeda;
  const [ca, sa] = [Math.cos(A.angle), Math.sin(A.angle)];
  const L = A.halfLength;
  const minor = L * A.flat;
  // How big Andromeda is on the stage: far off, its young stars and nebulae
  // are too small to show one by one, and only its glow is seen.
  const resolved = smooth(0.3, 0.7, L / W);
  // The companions, from Andromeda's nucleus in degrees on the sky (north to
  // the right, east up), scaled with it as it comes: M32 just off the disc's
  // far edge, M110 beyond the near, and seven degrees off, NGC 185 and
  // NGC 147, which drift off the stage's side as Andromeda nears.
  const scale = L / 1.56;
  const m32 = { x: A.x - 0.39 * scale, y: A.y + 0.07 * scale, r: 0.04 * scale };
  const m110 = { x: A.x + 0.49 * scale, y: A.y - 0.34 * scale, r: 0.11 * scale };
  const n185 = { x: A.x + 7.07 * scale, y: A.y - 0.67 * scale, r: 0.12 * scale };
  const n147 = { x: A.x + 7.24 * scale, y: A.y - 1.69 * scale, r: 0.11 * scale };
  const band = scene.milkyWay.band;
  const [bn, bs] = [Math.cos(band.angle - Math.PI / 2), Math.sin(band.angle - Math.PI / 2)];
  const core = scene.milkyWay.core;
  const E = scene.elliptical;
  // The Milky Way's stream after the pass: an arc round the upper left.
  const mwStream = {
    cx: core.x + 18,
    cy: core.y - 30,
    radius: 34,
    from: 1.45,
    to: 2.9,
    width: 5.5,
  };
  // Andromeda's tails: arcs from the ends of its disc, one each way.
  const tailSpan = L * (1.4 + 1.2 * A.tails);
  // How far the merger has drawn the tails out thin.
  const thin = smooth(5.1, 5.7, scene.time);
  const M = scene.merger;
  const T = scene.triangulum;
  // The final merger's body: round the point between the two cores.
  const body = { x: (A.x + core.x) / 2, y: (A.y + core.y) / 2 };
  const shells = shellsAt(scene);
  const { gold, warm, blue, cool, rust, gas: pink } = layout;
  for (let i = share; i < places.length; i += REPAINT) {
    const X = (gx[i] as number) * W;
    const Y = (gy[i] as number) * W;
    const d = dither[i] as number;
    const hd = (hueDither[i] as number) - 0.5;

    let warmLight = 0;
    let youngLight = 0;
    let bandLight = 0;
    let gasLight = 0;
    let dust = 0;
    // Thin dust that only reddens the warm light: the disc's lanes.
    let redden = 0;
    // Dust across the brightest light there is, the merger's and the new
    // heart's: darker by as much as the light is bright.
    let deepDust = 0;
    // The new heart's dust lane: dark bands across the brightest light,
    // darker in proportion still.
    let lane = 0;
    let bulgeLight = 0;
    let ellipticalLight = 0;
    // The two galaxies' old stars, which become the elliptical's as they
    // puff up after the pass.
    let lobeLight = 0;
    // The shells' and plumes' light: the torn discs' stars, cooler than the
    // heart they lie round.
    let shellLight = 0;
    // Young stars bright enough to show one by one, where the arms' star
    // clouds are densest.
    let sparkle = 0;
    // Old stars bright enough to show one by one, cream, in the shaken-loose
    // galaxies' swarms.
    let oldSparkle = 0;

    // Andromeda, along and across its long axis, then in its own plane.
    // Its tails outlast it: they stream on after its disc is gone, falling
    // back into the shells round the galaxy it becomes.
    if (A.presence > 0 || A.tails > 0.01) {
      const dx = X - A.x;
      const dy = Y - A.y;
      const a = dx * ca + dy * sa;
      const b = -dx * sa + dy * ca;
      let u = a / L;
      // The pass bends the disc into an S, its ends turning opposite ways,
      // and tears its arms and dust into chaotic filaments.
      let v = b / minor - A.warp * 0.9 * u * Math.abs(u);
      if (A.shred > 0) {
        u += A.shred * 0.5 * (tiled(clouds, u * 0.35 + 0.5, v * 0.35) - 0.5);
        v += A.shred * 1.6 * (tiled(clouds, u * 0.35 + 3.2, v * 0.35 + 7.1) - 0.5);
      }
      const r = Math.hypot(u, v);
      const rb = Math.hypot(a, b / 0.72) / L;
      // Shaken loose, the bulge and the disc's old stars spread into a smooth glow.
      const spread = 1 + 1.5 * A.puff;
      // A small bright heart in a wide glow, falling off all the way out,
      // so only its middle reaches the cap.
      const bulge =
        (0.5 * Math.exp(-rb / 0.022) +
          0.24 * Math.exp(-rb / (0.09 * spread)) +
          0.13 * Math.exp(-rb / (0.26 * spread))) /
        (1 + 0.6 * A.puff);
      const edge = 1 - smooth(0.9, 1.45, r);
      // Shaken loose, its stars spread into a smooth lobe round the core.
      const rho = Math.hypot(a, b * 1.2) / L;
      const old =
        (0.28 * Math.exp(-((r / 0.55) ** 1.5)) + 0.12 * Math.exp(-r / 0.45)) * edge * (1 - A.puff) +
        A.puff *
          (1 - thin) *
          (0.34 * Math.exp(-rho / 0.25) +
            0.26 * Math.exp(-rho / 0.7) +
            0.09 * Math.exp(-rho / 1.6)) +
        // In the final merger its stars gather into a compact bright body in
        // a faint wide halo, as merging galaxies show.
        A.puff *
          thin *
          (0.6 * Math.exp(-rho / 0.06) +
            0.25 * Math.exp(-rho / 0.18) +
            0.05 * Math.exp(-rho / 0.9));
      const keep = 1 - A.puff;
      // After the pass its disc's wreck still shows for a while: two tidal
      // arms winding slowly round the puffed-up lobe, brighter star clouds
      // with dust along their inner edges, blue clusters and nebulae on them.
      const wreck = A.puff * (1 - thin) * smooth(4.2, 4.6, scene.time) * A.presence;
      if (wreck > 0.01 && rho > 0.04 && rho < 1.6) {
        const wind = Math.cos(2 * Math.atan2(b * 1.2, a) - 3 * Math.log(rho) - 0.6 * scene.time);
        const reach = smooth(0.15, 0.35, rho) * (1 - smooth(0.9, 1.5, rho));
        const arm =
          smooth(0.35, 0.9, wind) *
          reach *
          (0.55 + 0.45 * smooth(0.3, 0.7, tiled(clouds, a / 6 + 1.1, b / 6 + 3.3)));
        warmLight += wreck * arm * 0.08;
        youngLight += wreck * arm * 0.07;
        const inner = smooth(-0.25, 0.25, wind) * (1 - smooth(0.25, 0.55, wind)) * reach;
        dust = Math.max(
          dust,
          wreck * inner * 0.9 * smooth(0.35, 0.7, tiled(clouds, a / 5 + 7, b / 5 + 2)),
        );
        gasLight += wreck * arm * 1.1 * smooth(0.5, 0.8, tiled(clouds, a / 7 + 4.4, b / 7 + 0.6));
        sparkle = Math.max(sparkle, wreck * arm * 0.55);
      }
      // The disc's tables are empty past its edge: skip them there.
      const inside = r < 1.6;
      // The arms, softened across: seen nearly edge-on they would otherwise
      // be hairlines above and below the core, outlining the disc.
      const arms = inside
        ? ((sample(tables.arms, u, v - 0.05) +
            2 * sample(tables.arms, u, v) +
            sample(tables.arms, u, v + 0.05)) /
            4) *
          keep
        : 0;
      // Star clouds, mottled as seen on the sky: drawn across the projected
      // disc, only a little drawn out along it, rather than in its plane,
      // where foreshortening would stretch them into streaks. Big complexes,
      // and finer knots within them.
      let clumps = 0;
      if (arms > 0.02) {
        const pv = v * A.flat;
        const coarse = smooth(0.36, 0.64, tiled(clouds, u * 2.2 + 0.3, pv * 4.4 + 0.6));
        const fine = smooth(0.3, 0.7, tiled(grain, u * 1.6 + 0.1, pv * 3.2 + 0.4));
        clumps = coarse * (0.5 + 0.5 * fine);
      }
      // Blue light belongs to the outer disc; within the ring the arms are
      // dust and pink knots over the old stars' tan.
      const outer = smooth(0.45, 0.8, r);
      const young = arms * (0.08 + 1.5 * clumps * clumps) * 0.5 * outer;
      sparkle = Math.max(
        sparkle,
        arms * clumps * clumps * keep * A.presence * smooth(0.55, 0.8, r) * resolved,
      );
      // The outer disc thins out into a faint haze well past the arms.
      const haze = 0.1 * Math.exp(-((r / 1.25) ** 2.2)) * smooth(0.45, 0.95, r);
      // Dust on the near side lies in front of the bulge and the disc's
      // light; on the far side, behind most of it, it hardly shows.
      const near = smooth(0.25, -0.25, b / minor);
      const nearSide = smooth(0.3, -0.3, v);
      const lanes = inside ? sample(tables.dust, u, v) * keep * (0.3 + 0.9 * nearSide) : 0;
      // In front of the bulge it dims the light; elsewhere it shows only as
      // the step darker it is painted below.
      const veil = 1 - 0.35 * Math.min(1, lanes);
      bulgeLight = bulge * (near * veil + (1 - near));
      warmLight += bulgeLight + old;
      youngLight += young + haze * 0.5;
      dust = Math.max(dust, lanes);
      // Torn at the pass, it no longer lies in calm lanes.
      redden = lanes * (1 - A.shred);
      // Tails: arcs drawn out from the disc's two ends, young and old stars
      // with dust and gas along them.
      let tailYoung = 0;
      let tailWarm = 0;
      if (A.tails > 0.01) {
        for (const side of [1, -1]) {
          const along = side * a;
          if (along < L * 0.3) continue;
          // Growing out of the disc's end, not starting at a line.
          const start = smooth(0.3, 0.9, along / L);
          const t = (along - L * 0.5) / tailSpan;
          if (t > 1.1) continue;
          const bend = side * L * (0.25 + 1.6 * A.tails) * t * t;
          const across = b - bend;
          // Long, fairly thin streams, as the Antennae's and the Mice's are,
          // drawing out thinner still as the merger goes on, and fading
          // smoothly toward their ends.
          const swell = 0.75 + 0.5 * tiled(clouds, (along / L) * 0.6 + side * 4.4, 0.83);
          const width = L * (0.09 + 0.2 * t) * (1 - 0.45 * thin) * swell;
          const there =
            A.tails *
            start *
            (1 - smooth(0.6, 1.1, t)) *
            (1 - 0.45 * Math.max(0, t)) *
            (0.7 * gauss(across / width) + 0.3 * gauss(across / (3.5 * width)));
          if (there < 0.002) continue;
          // Star clouds strung along it: clumps drawn out along the stream,
          // swelling and thinning gently, never blobs across it. Young and
          // old light swell together, so its colour holds steady.
          // Two sizes of clump, so they never repeat like beads.
          const big = smooth(
            0.3,
            0.75,
            tiled(clouds, (along / L) * 0.9 + side * 2.7, across / (width * 8) + side * 0.2),
          );
          const small = smooth(
            0.35,
            0.7,
            tiled(grain, (along / L) * 2.3 + side * 1.1, across / (width * 5) + 0.6),
          );
          const strung = 0.6 + 0.45 * big + 0.25 * small;
          tailYoung += there * 0.55 * strung;
          tailWarm += there * 0.12 * strung;
          // Knots of young clusters along its crest, in a few bunches.
          const knots = smooth(
            0.62,
            0.8,
            tiled(grain, (along / L) * 3 + side, across / (width * 3)),
          );
          const crest = gauss(across / (width * 1.2));
          sparkle = Math.max(sparkle, there * knots * crest * 0.9);
          // Pink knots of new stars along it, bunched where its clumps are.
          const pinkKnots = smooth(
            0.6,
            0.8,
            tiled(clouds, (along / L) * 2.4 + side * 1.3, across / (width * 4) + 2.2),
          );
          gasLight += there * crest * pinkKnots * strung * (0.9 + 2.2 * scene.starburst);
          // Near its tip, a small new galaxy gathering out of it, as at the
          // end of the Antennae's tail: a clump of young blue stars and pink
          // nebulae.
          const tip = gauss((t - 0.78) / 0.07) * gauss(across / (width * 0.9));
          if (tip > 0.01) {
            tailYoung += there * tip * 0.9;
            gasLight +=
              A.tails * tip * 1.6 * smooth(0.45, 0.7, tiled(grain, X / 1.8 + side, Y / 1.8));
            sparkle = Math.max(sparkle, there * tip * 1.2);
          }
          // Dust near its base, in thin lanes drawn out along it.
          dust = Math.max(
            dust,
            there *
              0.6 *
              (1 - smooth(0.1, 0.45, t)) *
              smooth(
                0.82,
                0.92,
                tiled(ridges, (along / L) * 0.7 + side * 1.9, across / (width * 2.5) + 0.4),
              ),
          );
        }
      }
      youngLight *= A.presence;
      warmLight *= A.presence;
      bulgeLight *= A.presence;
      lobeLight += warmLight;
      youngLight += tailYoung;
      warmLight += tailWarm;
      // The companions: M32 compact and bright, M110 soft and drawn out,
      // until the pass strips them.
      // Both are ellipticals of old stars, so they glow cream like
      // Milkomeda will.
      const keepCompanions = A.presence * (1 - smooth(3.7, 4.0, 3.7 + A.tails * 0.6));
      if (keepCompanions > 0) {
        const r32 = Math.hypot(X - m32.x, Y - m32.y) / m32.r;
        ellipticalLight +=
          keepCompanions * (0.32 * Math.exp(-r32 * r32) + 0.12 * Math.exp(-r32 / 1.1));
        const e110x = X - m110.x;
        const e110y = Y - m110.y;
        const r110 =
          Math.hypot(e110x * 0.95 + e110y * 0.3, (e110y * 0.95 - e110x * 0.3) / 0.55) / m110.r;
        ellipticalLight +=
          keepCompanions * (0.13 * Math.exp(-r110 * r110 * 0.7) + 0.05 * Math.exp(-r110 / 1.3));
        // NGC 185 round, NGC 147 drawn out along the line to Andromeda;
        // both fainter, spread thin.
        const r185 = Math.hypot(X - n185.x, Y - n185.y) / n185.r;
        if (r185 < 6)
          ellipticalLight +=
            keepCompanions * (0.08 * Math.exp(-r185 * r185 * 0.8) + 0.04 * Math.exp(-r185 / 1.2));
        const e147x = X - n147.x;
        const e147y = Y - n147.y;
        const r147 =
          Math.hypot(e147x * 0.97 + e147y * 0.26, (e147y * 0.97 - e147x * 0.26) / 0.6) / n147.r;
        if (r147 < 6)
          ellipticalLight +=
            keepCompanions * (0.07 * Math.exp(-r147 * r147 * 0.8) + 0.035 * Math.exp(-r147 / 1.2));
      }
      // Star-forming sites along the arms: a few now, many at the pass.
      if (inside)
        gasLight +=
          sample(tables.knots, u, v) * A.presence * keep * (0.9 + 2.1 * scene.starburst) * resolved;
    }

    // The Milky Way's band: our own disc edge-on, star clouds with a dark
    // lane down its middle, bending into an arc as the pass pulls on it.
    if (band.presence > 0) {
      const along = X * bs * -1 + Y * bn;
      const across = X * bn + Y * bs - band.offset + band.warp * 0.012 * along * along;
      const half = band.halfWidth * (1 + band.warp);
      const t = across / half;
      if (t * t < 9) {
        // While Andromeda comes, only the band's faint edge reaches the
        // stage: a soft glow with a thin dark lane. From the pass, when the
        // view opens onto it, star clouds at two sizes, bright and patchy,
        // as our own band shows them, never a smooth wash.
        const open = smooth(3.7, 3.85, scene.time);
        const soft = 0.5 + 0.5 * tiled(clouds, X / 30, Y / 30);
        const big = tiled(clouds, along / 26 + 1.7, across / 14 + 0.4);
        const mid = tiled(clouds, along / 9 + 4.2, across / 6 + 2.2);
        const starClouds = 0.2 + 0.8 * smooth(0.3, 0.78, 0.6 * big + 0.4 * mid);
        const light =
          Math.exp(-1.3 * t * t) *
          (soft * 0.34 * (1 - open) + starClouds * 0.42 * open) *
          band.presence;
        bandLight += light;
        const shade = band.presence * smooth(0.03, 0.12, light);
        const lane =
          gauss((t - 0.12 * Math.sin(along / 11)) / 0.1) *
          smooth(0.25, 0.4, tiled(clouds, along / 60 + 5, 0.3));
        if (open < 1) dust = Math.max(dust, lane * 0.65 * shade * (1 - open));
        if (open > 0) {
          // Its dark rifts: a lane wandering down its middle, broken now and
          // then, and branches of dust off it, as the Great Rift's.
          const wander =
            t - 0.15 * Math.sin(along / 11) - 0.7 * (tiled(clouds, along / 40, 0.3) - 0.5);
          const rift = gauss(wander / 0.16) * smooth(0.2, 0.45, tiled(clouds, along / 50 + 5, 0.3));
          const branches =
            smooth(0.72, 0.9, tiled(ridges, along / 18 + 3.1, across / 5 + 1.3)) * Math.exp(-t * t);
          deepDust = Math.max(deepDust, rift * 0.75 * shade * open);
          dust = Math.max(dust, branches * 0.8 * shade * open);
          // Its brightest clouds resolve into stars.
          sparkle = Math.max(sparkle, light * 1.6 * smooth(0.55, 0.8, mid) * open);
        }
      }
    }

    // Andromeda's own lobe of old stars, to find where the two overlap.
    const andromedaLobe = lobeLight;
    // The Milky Way's core, a lobe of its own once it swings into view, and
    // its stream.
    if (core.glow > 0) {
      const rc = Math.hypot(X - core.x, Y - core.y) / core.radius;
      const lobe =
        core.glow *
        ((1 - thin) *
          (0.34 * Math.exp(-rc / 0.25) + 0.26 * Math.exp(-rc / 0.7) + 0.09 * Math.exp(-rc / 1.6)) +
          thin *
            (0.6 * Math.exp(-rc / 0.16) +
              0.25 * Math.exp(-rc / 0.45) +
              0.05 * Math.exp(-rc / 2.2)));
      warmLight += lobe;
      // Our own galaxy's heart, seen from inside its wrecked disc: a soft,
      // broken veil of its dust across the bulge, along the band's line,
      // dimming it a little and browning it, never a dark line.
      const [rx, ry] = [X - core.x, Y - core.y];
      const acrossCore = (rx * bn + ry * bs) / core.radius;
      const alongCore = (-rx * bs + ry * bn) / core.radius;
      const wanderCore = acrossCore - 0.3 * (tiled(clouds, alongCore / 3 + 4.1, 1.7) - 0.5);
      const veil =
        core.glow *
        (1 - 0.5 * thin) *
        (1 - smooth(0.6, 1.4, Math.abs(alongCore))) *
        smooth(0.35, 0.65, tiled(clouds, alongCore / 1.2 + 2.2, wanderCore * 0.8 + 6.6)) *
        gauss(wanderCore / 0.24);
      deepDust = Math.max(deepDust, veil * 0.6);
      lobeLight += lobe;
      // Where the two galaxies' gas meets between their cores, as they fall
      // together, a bridge of new stars blazes.
      const meeting = smooth(4.7, 5.0, scene.time) * (1 - smooth(5.8, 6.1, scene.time));
      if (meeting > 0) {
        const bridge = Math.min(andromedaLobe, lobe) * 16;
        gasLight +=
          meeting *
          Math.min(1.8, bridge) *
          (0.5 + 0.9 * smooth(0.4, 0.7, tiled(clouds, X / 7 + 2.2, Y / 7 + 8.1)));
        youngLight += meeting * Math.min(0.25, bridge * 0.1);
      }
    }
    // Once shaken loose, the two galaxies' old stars lie in mottled swarms,
    // brighter and fainter clouds, never a smooth haze.
    if (lobeLight > 0.02 && scene.time > 4.2) {
      const mottle =
        0.55 * (tiled(clouds, X / 9 + 3.7, Y / 9 + 1.9) - 0.5) +
        0.35 * (tiled(clouds, X / 3.5 + 8.2, Y / 3.5 + 4.4) - 0.5);
      const swirl = lobeLight * mottle * smooth(4.2, 4.6, scene.time) * 0.9;
      warmLight += swirl;
      sparkle = Math.max(sparkle, Math.min(0.5, lobeLight) * smooth(0.15, 0.4, mottle + 0.3) * 0.6);
      oldSparkle = Math.min(0.6, lobeLight * 1.5) * smooth(0.1, 0.35, mottle + 0.2);
    }
    // The final merger, as NGC 6240 and NGC 520 show it: the two cores in
    // one lumpy, lopsided body, plumes of stars thrown out of it, dust torn
    // into filaments tangled every which way across it, and knots of new
    // stars kindling along them.
    if (M.chaos > 0.01) {
      const bx = X - body.x;
      const by = Y - body.y;
      const reach = Math.hypot(bx, by);
      if (reach < 40) {
        // Lumpy: the bright body of both cores pushed about by large
        // clouds, its faint halo left smooth.
        const lump = tiled(clouds, X / 15 + 1.3, Y / 15 + 2.1) - 0.5;
        const swell = lobeLight * M.chaos * 1.1 * lump * smooth(0.08, 0.3, lobeLight);
        warmLight += swell;
        lobeLight += swell;
        // Plumes: three thrown out at their own angles, young stars and old.
        const turn = Math.atan2(by, bx);
        let plume = 0;
        for (const [angle, length, width] of PLUMES) {
          let off = turn - angle;
          off -= Math.round(off / (2 * Math.PI)) * 2 * Math.PI;
          const along = reach / length;
          plume +=
            Math.exp(-along) * gauss(off / (width * (1 + 0.6 * along))) * smooth(0, 0.35, along);
        }
        plume *= M.chaos * (0.75 + 0.5 * tiled(clouds, X / 7 + 4, Y / 7));
        youngLight += plume * 0.16;
        warmLight += plume * 0.08;
        // Dust: filaments, broad lanes and fine threads, curling every way,
        // most in one broad tangled band across the body, as NGC 520 wears
        // it, the band itself bent and frayed.
        const bodyMask = smooth(0.1, 0.45, lobeLight + plume * 0.24);
        if (bodyMask > 0) {
          const bend = 4 * (tiled(clouds, X / 30 + 6.6, 0.37) - 0.5);
          // Lying along the line the new galaxy's dust lane will settle on.
          const acrossBand =
            (-bx * LANE.sin + by * LANE.cos + bend) / (5 + 3 * tiled(clouds, X / 18 + 1.1, 2.2));
          const band = gauss(acrossBand);
          // Filaments: contour lines of warped clouds, long threads that
          // curl and cross, in two sizes.
          const wx = X + 7 * (tiled(clouds, X / 24 + 7.1, Y / 24 + 3.3) - 0.5);
          const wy = Y + 7 * (tiled(clouds, X / 24 + 2.4, Y / 24 + 8.8) - 0.5);
          const lanes = 1 - Math.abs(2 * tiled(clouds, wx / 13 + 0.3, wy / 13 + 0.7) - 1);
          const threads = 1 - Math.abs(2 * tiled(clouds, wx / 5 + 3.1, wy / 5 + 1.9) - 1);
          const broad = lanes;
          const filament = Math.max(smooth(0.9, 0.985, lanes), 0.75 * smooth(0.93, 0.99, threads));
          deepDust = Math.max(deepDust, M.chaos * bodyMask * filament * (0.25 + 0.75 * band));
          // New stars beside the dust, gathered in a few bright complexes.
          const beside = smooth(0.55, 0.78, broad) * (1 - smooth(0.88, 0.94, broad));
          const gathered = smooth(0.45, 0.72, tiled(clouds, X / 9 + 0.2, Y / 9 + 0.9));
          // The filaments' edges, lit from behind, orange-brown.
          redden = Math.max(redden, M.chaos * bodyMask * smooth(0.82, 0.9, lanes));
          gasLight +=
            M.chaos *
            bodyMask *
            (0.4 + 0.6 * band) *
            beside *
            gathered *
            (1.5 + 3 * scene.starburst);
          // Young clusters in a few swarms, out in the plumes.
          const swarm = smooth(0.7, 0.85, tiled(clouds, X / 8 + 5, Y / 8 + 1.7));
          sparkle = Math.max(sparkle, M.chaos * swarm * smooth(0.05, 0.2, plume) * 0.9);
        }
      }
    }

    if (scene.milkyWay.stream > 0) {
      const there = scene.milkyWay.stream * streamLight(X, Y, mwStream);
      if (there > 0.002) {
        // Where along the arc, and how far off it, in degrees: its clumps and
        // knots are strung along it, as the tails' are.
        let turn = Math.atan2(Y - mwStream.cy, X - mwStream.cx) - (mwStream.from + mwStream.to) / 2;
        turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
        const arc = turn * mwStream.radius;
        const off = Math.hypot(X - mwStream.cx, Y - mwStream.cy) - mwStream.radius;
        const strung =
          0.7 + 0.45 * smooth(0.3, 0.75, tiled(clouds, arc / 14 + 7.3, off / 30 + 0.6));
        youngLight += there * 0.34 * strung;
        warmLight += there * 0.08 * strung;
        const knots = smooth(0.62, 0.8, tiled(grain, arc / 6 + 2.2, off / 12));
        sparkle = Math.max(sparkle, there * knots * 0.8);
        dust = Math.max(
          dust,
          there * 0.6 * smooth(0.82, 0.92, tiled(ridges, arc / 25 + 4.1, off / 10)),
        );
        gasLight += there * scene.starburst * knots * 1.5;
      }
    }

    // The burst: where the two galaxies' gas collides, nebulae kindle in
    // clumps among dust, across the whole sky they fill.
    if (scene.starburst > 0.2) {
      const material = Math.min(1, (youngLight + warmLight + bandLight) * 2.5);
      const amount = smooth(0.2, 0.9, scene.starburst) * material;
      if (amount > 0.01) {
        // Sites of a few degrees, the nebulae crowding at their middles.
        // Sites strung along filaments of gas, not round blobs.
        const sites =
          smooth(0.32, 0.65, tiled(clouds, X / 9 + 11, Y / 9 + 4)) *
          (0.45 + 0.55 * smooth(0.55, 0.85, tiled(ridges, X / 14 + 11, Y / 14 + 4)));
        gasLight += amount * sites * 2.4 * (1 - thin);
        youngLight += amount * 0.3 * sites;
        // Dust filaments among them, thin and lit from behind, orange-brown.
        const filament = smooth(0.8, 0.93, tiled(ridges, X / 7 + 6, Y / 7 + 2));
        redden = Math.max(redden, amount * filament);
        dust = Math.max(dust, amount * 0.75 * filament);
        // Its dust lies in the young streams, not across the old stars'
        // smooth glow.
        const young = youngLight / (youngLight + warmLight + 1e-6);
        dust = Math.max(
          dust,
          amount *
            0.65 *
            smooth(0.25, 0.55, young) *
            smooth(0.76, 0.88, tiled(ridges, X / 16 + 2, Y / 16 + 6)),
        );
      }
    }

    // Milkomeda, seen from far out in its halo, where the Sun will most
    // likely be (Cox & Loeb 2008): a brilliant heart of old stars tens of
    // degrees across, falling off steadily with no edge into a dark sky where
    // its shells and loops show; dimming a little as its stars age. Its
    // contours turn a little from the heart outward, as a merger's do.
    if (E.glow > 0) {
      const Er = E.radius;
      const r0 = Math.hypot(X, Y) / Er;
      const twist = 0.4 * smooth(0, 1.4, r0);
      const [ct, st] = [Math.cos(twist), Math.sin(twist)];
      const rr = Math.hypot(X * ct + Y * st, (Y * ct - X * st) * 1.25);
      const re = rr / Er;
      const glow = E.glow * (1 - 0.3 * scene.age);
      ellipticalLight +=
        glow *
        (0.6 * Math.exp(-re / 0.018) +
          1.1 * Math.exp(-re / 0.12) +
          0.6 * Math.exp(-re / 0.35) +
          0.15 * Math.exp(-re / 1.0));
      // The dust lane: the two galaxies' last gas, settled into a warped disc
      // seen nearly edge-on across the heart, as Centaurus A wears one, dark
      // bands frayed into filaments, reddened at their edges, with nebulae
      // and blue clusters strung along them; it twists slowly as it settles
      // and thins away over three billion years.
      if (M.lane > 0.01 && re < 1.2) {
        const angle = LANE.angle + 0.05 * (scene.time - 6.3);
        const [ca2, sa2] = [Math.cos(angle), Math.sin(angle)];
        const sl = (X * ca2 + Y * sa2) / Er;
        const nl0 = (Y * ca2 - X * sa2) / Er;
        const warp = 0.9 + 0.25 * (scene.time - 6.3);
        const nl = nl0 - 0.55 * warp * sl * sl * sl - 0.04 * sl;
        const half = 0.56;
        const ends = 1 - smooth(half * 0.65, half, Math.abs(sl));
        if (ends > 0) {
          // Thinner as it ages, but staying dark.
          const wide = 0.075 * (1 + 2.2 * sl * sl) * (0.3 + 0.7 * M.lane);
          const deep = Math.min(1, 0.45 + M.lane);
          // Its edges ragged, wandering in and out along it.
          const n = nl / wide + 0.9 * (tiled(clouds, sl * 4.6 + 3.3, 2.7) - 0.5);
          // One broad dark band, thick in places and thin in others, with
          // brighter gaps where the disc's own stars show through.
          const gaps =
            0.6 * smooth(0.3, 0.7, tiled(clouds, sl * 3.1 + 1.4, n * 0.3 + 5.1)) +
            0.4 * smooth(0.35, 0.7, tiled(clouds, sl * 9.3 + 4.8, n * 0.6 + 2.2));
          const bands = gauss(n / 0.95) * (0.45 + 0.55 * gaps);
          const threads = smooth(
            0.62,
            0.86,
            tiled(ridges, sl * 3.4 + 2.3, nl * 8 + 0.7 + 0.5 * tiled(clouds, sl * 3, 1.3)),
          );
          // Fine threads fraying out from both edges, as Centaurus A's do.
          const frayed = gauss(n / 2.2) * threads * 0.85;
          const broken = 0.6 + 0.4 * smooth(0.3, 0.6, tiled(clouds, sl * 4.1 + 6.2, n * 0.3 + 1.7));
          const dark = deep * ends * Math.max(bands * broken, frayed * M.lane);
          lane = Math.max(lane, dark);
          // Nebulae and young clusters along both edges, in bunches.
          // Its gas used up as it ages, fewer nebulae along it.
          const edge = M.lane * (1 - 0.8 * scene.age) * ends * gauss((Math.abs(n) - 1.05) / 0.5);
          const bunched = smooth(0.55, 0.78, tiled(grain, sl * 9 + (n > 0 ? 3 : 7), n * 0.4));
          gasLight += edge * bunched * 1.1;
          youngLight += edge * 0.18;
          sparkle = Math.max(
            sparkle,
            edge * 0.5 * smooth(0.5, 0.75, tiled(grain, sl * 13 + 1.1, n * 0.6 + 4.2)),
          );
        }
      }
      // Loops: the tails falling back round it, patchy, blue clusters and
      // pink knots strung along them, as round NGC 7252.
      if (M.loops > 0.01) {
        const grow = 1 + 0.12 * (scene.time - 6);
        for (const loop of LOOPS) {
          const there =
            1.1 *
            M.loops *
            streamLight(X, Y, {
              cx: loop.cx,
              cy: loop.cy,
              radius: loop.reach * Er * grow,
              from: loop.from,
              to: loop.to,
              width: loop.width * 2.6,
            });
          if (there < 0.003) continue;
          const patchy =
            0.45 + 0.55 * smooth(0.25, 0.65, tiled(clouds, X / 13 + loop.cx, Y / 13 + loop.cy));
          youngLight += there * 0.13 * patchy;
          warmLight += there * 0.06 * patchy;
          gasLight +=
            there *
            patchy *
            (1 - scene.age) *
            1.6 *
            smooth(0.6, 0.8, tiled(grain, X / 3 + loop.cy, Y / 3));
          sparkle = Math.max(
            sparkle,
            there * patchy * 0.75 * smooth(0.55, 0.8, tiled(grain, X / 2.5, Y / 2.5 + 3)),
          );
        }
      }
      // Shells: the torn discs' stars, still swinging back and forth through
      // it, pile up in sharp-edged arcs, as round NGC 474: a new one every
      // half billion years after the merger, each at its own angle, creeping
      // outward and fading over ten billion years.
      if (scene.time > SHELL.first) {
        for (const sh of shells) {
          const sx = X - sh.ox;
          const sy = (Y - sh.oy) * 1.25;
          const sr = Math.hypot(sx, sy);
          const into = (sh.radius - sr) / (0.06 * Er);
          if (into < -2 || into > 6) continue;
          const turn = Math.atan2(sy, sx);
          const facing = Math.cos(turn - sh.side);
          if (facing < sh.open) continue;
          const arc = smooth(sh.open, sh.open + 0.25, facing);
          // A ribbon: sharp at its outer edge, thinning inward, its stars
          // drawn out along it in streaks.
          const shell = into < 0 ? gauss(into / 0.25) : Math.exp(-into * 0.65);
          const patchy =
            0.4 +
            0.6 *
              smooth(
                0.3,
                0.7,
                tiled(clouds, (turn * sh.radius) / 16 + sh.k * 0.37, sr / 2.5 + sh.k * 0.21),
              );
          sparkle = Math.max(
            sparkle,
            glow *
              sh.strength *
              arc *
              shell *
              patchy *
              0.45 *
              smooth(0.6, 0.85, tiled(grain, X / 2, Y / 2 + sh.k)),
          );
          // Made of the torn discs' stars, a little bluer than the heart.
          const light = glow * sh.strength * arc * shell * patchy;
          ellipticalLight += light * 0.4;
          youngLight += light * 0.6 * (1 - 0.4 * scene.age);
          shellLight += light;
        }
        // Plumes: broad curved fans of the torn discs' stars, sweeping out
        // round the heart, as below NGC 474.
        const out =
          smooth(SHELL.first, SHELL.first + 1.5, scene.time) *
          Math.exp(-(scene.time - SHELL.first) / 10);
        if (out > 0.02) {
          for (const plume of FANS) {
            const there =
              out *
              streamLight(X, Y, {
                cx: plume.cx * Er,
                cy: plume.cy * Er,
                radius: plume.reach * Er * (1 + 0.04 * (scene.time - SHELL.first)),
                from: plume.from,
                to: plume.to,
                width: plume.width * Er,
              });
            if (there < 0.003) continue;
            const patchy =
              0.5 + 0.5 * smooth(0.3, 0.7, tiled(clouds, X / 11 + plume.cx * 3, Y / 11));
            youngLight += there * 0.07 * patchy;
            ellipticalLight += there * 0.05 * patchy;
            shellLight += there * 0.12 * patchy;
          }
        }
      }
    }

    // Triangulum, M33: a small loose spiral that comes in once the merger is
    // done, falls into orbit round the new heart and is torn into a stream
    // of young stars that wraps round the sky, its great nebula, NGC 604,
    // glowing pink till the stream has thinned.
    if (T.presence > 0.01 && E.glow > 0) {
      const Er = E.radius;
      const [rx, ry] = [T.reach * Er * 0.95, T.reach * Er * 0.95 * 0.55];
      const [tx, ty] = [rx * Math.cos(T.phase), ry * Math.sin(T.phase)];
      // Its disc, while it holds together.
      const keepDisc = 1 - 0.9 * T.stretch;
      const dx = X - tx;
      const dy = Y - ty;
      if (keepDisc > 0.05 && Math.abs(dx) < T.radius * 3 && Math.abs(dy) < T.radius * 3) {
        const du = (dx * 0.8 + dy * 0.6) / T.radius;
        const dv = (dy * 0.8 - dx * 0.6) / (T.radius * 0.62);
        const tr = Math.hypot(du, dv);
        if (tr < 2.2 && tr > 0.001) {
          const winding = 2 * Math.atan2(dv, du) - 1.7 * Math.log(tr);
          const arms =
            smooth(0.1, 0.9, Math.cos(winding)) *
            smooth(0.25, 0.75, tiled(clouds, du * 0.9 + 3, dv * 0.9 + 1));
          const disc = Math.exp(-tr / 0.55) * (0.3 + 0.9 * arms);
          youngLight += T.presence * keepDisc * disc * 1.0;
          warmLight +=
            T.presence * keepDisc * (0.2 * Math.exp(-tr / 0.05) + 0.06 * Math.exp(-tr / 0.3));
          sparkle = Math.max(sparkle, T.presence * keepDisc * disc * arms * 0.9);
          // NGC 604, its great nebula, in one arm.
          const nebula = Math.hypot(du - 0.2, dv - 0.06);
          gasLight += T.presence * keepDisc * 1.6 * gauss(nebula / 0.07);
        }
      }
      // Its stream, along its orbit both ways, widening away from it.
      if (T.stretch > 0.01) {
        const ex = X / rx;
        const ey = Y / ry;
        let off = Math.atan2(ey, ex) - T.phase;
        off -= Math.round(off / (2 * Math.PI)) * 2 * Math.PI;
        // The leading arm runs on a smaller orbit than the galaxy, the
        // trailing one on a larger: an S through it, never a ring.
        const across = (Math.hypot(ex, ey) - 1 + 0.12 * off) * (rx + ry) * 0.5;
        if (Math.abs(across) < 10) {
          const extent = 0.15 + 1.3 * T.stretch;
          const fromIt = Math.abs(off) / extent;
          if (fromIt < 1.2) {
            const width = 0.8 + 2.6 * fromIt;
            const ends = 1 - smooth(0.55, 1.1, fromIt);
            const strung = 0.35 + smooth(0.35, 0.72, tiled(clouds, off * 2.6 + 4.4, 0.77));
            const there =
              T.presence *
              T.stretch *
              ends *
              (0.7 * gauss(across / width) + 0.3 * gauss(across / (3 * width)));
            youngLight += there * 0.85 * strung;
            // Triangulum is rich in gas: torn apart, it kindles new stars
            // along its stream, in pink knots.
            gasLight +=
              there * 1.5 * smooth(0.62, 0.8, tiled(grain, off * 3.1 + 1.7, across / 3 + 0.4));
            warmLight += there * 0.05;
            sparkle = Math.max(
              sparkle,
              there * strung * 0.55 * smooth(0.55, 0.8, tiled(grain, X / 2.5 + 1, Y / 2.5)),
            );
          }
        }
      }
    }

    // Young blue light fades as the merged galaxy ages.
    youngLight *= 1 - 0.85 * scene.age;
    bandLight *= 1 - 0.6 * scene.age;
    const coolLight =
      0.012 +
      (A.presence > 0
        ? 0.05 * Math.exp(-Math.hypot(X - A.x, Y - A.y) / (0.9 * L)) * A.presence
        : 0);

    warmLight += ellipticalLight;
    // The title row stays quiet, so the time and the mark read over it: the
    // light dims gently toward the stage's top edge.
    const quiet = 0.35 + 0.65 * smooth(0, 30, (i / geometry.width) | 0);
    warmLight *= quiet;
    youngLight *= quiet;
    bandLight *= quiet;
    gasLight *= quiet;
    const total = warmLight + youngLight + bandLight + coolLight;
    const tone = 1 - Math.exp(-total * 2.3);
    let level = softLevel(tone * (TOP + 1.5) - 1, d, cap);
    // From the pass on, nebulae gather in complexes, as the photographs of
    // colliding galaxies show them: a red-pink glow of lit gas a few pixels
    // across, a hot core or two in it, bunched where the gas is.
    const bold = scene.time > 3.7;
    let nebula = -1;
    if (bold && gasLight > 0.06) {
      // Complexes a few pixels across, each brighter than the light behind
      // it, so even over a galaxy's bright heart they show as glowing knots.
      // Warped, turned off the grid and at two sizes, so the knots never
      // fall into rows.
      const wx = X * 0.8 + Y * 0.6 + 4 * (tiled(clouds, X / 11 + 0.7, Y / 11 + 5.3) - 0.5);
      const wy = Y * 0.8 - X * 0.6 + 4 * (tiled(clouds, X / 11 + 6.1, Y / 11 + 2.9) - 0.5);
      const blob = Math.max(
        smooth(0.52, 0.84, tiled(clouds, wx / 2.9 + 3.3, wy / 2.9 + 1.1)),
        0.8 * smooth(0.6, 0.88, tiled(clouds, wx / 1.7 + 7.7, wy / 1.7 + 4.6)),
      );
      const neb = Math.min(2, gasLight) * blob;
      const hot = smooth(0.55, 0.85, tiled(grain, X / 12 + 2.1, Y / 12 + 0.4));
      if (neb > 0.8 && hot > 0.55) {
        places[i] = layout.hot.first + (neb > 1.3 && hot > 0.8 ? 1 : 0);
        continue;
      }
      if (neb > 0.15) {
        const faint = Math.floor(neb * 8 + d - 0.5);
        const over = neb > 0.45 ? level + 1 + Math.floor((neb - 0.45) * 4 + d - 0.5) : -1;
        nebula = Math.min(TOP - 2, cap, Math.max(faint, over));
      }
    }
    // Young stars from the pass on bunch into swarms, never spread like snow.
    if (bold && sparkle > 0)
      sparkle *= 0.3 + 1.1 * smooth(0.4, 0.75, tiled(clouds, X / 6 + 1.9, Y / 6 + 2.7));
    // Nebulae: knots a pixel or two across, one at most to each small cell
    // of the stage, crowding where the gas gathers: a white-pink heart in a
    // pink rim.
    if (!bold && gasLight > 0.3) {
      const px = i % geometry.width;
      const py = (i / geometry.width) | 0;
      const cx = Math.floor(px / 2.5);
      const cy = Math.floor(py / 2.5);
      let nearest = 9;
      let big = false;
      for (let oy = -1; oy <= 1; oy++)
        for (let ox = -1; ox <= 1; ox++) {
          const kx = cx + ox;
          const ky = cy + oy;
          if (scatter(kx, ky, SEEDS.knots) > Math.min(0.9, (gasLight - 0.3) * 1.4)) continue;
          const kxp = (kx + scatter(kx, ky, SEEDS.knots ^ 0x11)) * 2.5;
          const kyp = (ky + scatter(kx, ky, SEEDS.knots ^ 0x22)) * 2.5;
          const dist = Math.hypot(px + 0.5 - kxp, py + 0.5 - kyp);
          if (dist < nearest) {
            nearest = dist;
            big = scatter(kx, ky, SEEDS.knots ^ 0x33) < 0.5 * Math.min(1, gasLight - 0.3);
          }
        }
      if (nearest < 0.75) {
        places[i] = pink.first + (big ? 4 : 3);
        continue;
      }
      if (big && nearest < 1.45) {
        places[i] = pink.first + 2;
        continue;
      }
    }
    // Young stars: single bright points, crowding in the densest star
    // clouds, none in the quiet stretches between.
    if (sparkle > 0.12) {
      const px = i % geometry.width;
      const py = (i / geometry.width) | 0;
      const chance = scatter(px, py, SEEDS.clumps);
      if (chance < (sparkle - 0.12) * 0.55) {
        places[i] = layout.youngStars.first + (chance < (sparkle - 0.12) * 0.12 ? 2 : 1);
        continue;
      }
    }
    if (bold && oldSparkle > 0.15) {
      const px = i % geometry.width;
      const py = (i / geometry.width) | 0;
      const chance = scatter(px, py, SEEDS.clumps ^ 0x5151);
      if (chance < (oldSparkle - 0.15) * 0.22) {
        places[i] = layout.oldStars.first + (chance < (oldSparkle - 0.15) * 0.05 ? 3 : 2);
        continue;
      }
    }
    if (level < 0) {
      places[i] = 0;
      continue;
    }
    // Which hue: gold where a core leads, tan where old stars do, blue on the
    // arms and streams, the band's own blue-white, lavender in faint haze.
    // From the pass on, hues meet across a narrower band, so the edges
    // between them stay crisp instead of fuzzy.
    const spread = bold ? 0.14 : 0.3;
    const shareWarm = warmLight / total + hd * spread;
    const shareYoung = youngLight / total + hd * spread;
    let ramp: { first: number } =
      shellLight > total * (0.4 + hd * 0.7)
        ? layout.shell
        : ellipticalLight + lobeLight * smooth(0.4, 0.9, A.puff) > total * (0.55 + hd * 0.2)
          ? layout.pale
          : bulgeLight > (total - bulgeLight) * 0.9 || (shareWarm > 0.55 && A.presence > 0.5)
            ? gold
            : bandLight > total * (0.45 + hd * 0.15)
              ? bold
                ? layout.openBand
                : layout.band
              : shareYoung > 0.55 + hd * 0.45
                ? blue
                : shareYoung > 0.32 + hd * 0.2 && shareWarm > 0.25
                  ? layout.mauve
                  : shareWarm > 0.45
                    ? warm
                    : cool;
    // Dust: where it is thin, the warm light it crosses turns redder; where
    // it is thick, any light is a step or two darker, browner over the blue.
    const warmRamp = ramp === warm || ramp === gold;
    if (warmRamp && redden > 0.28 + hd * 0.2 && level > 2) ramp = rust;
    if (dust > 0.5 + hd * 0.25 && level > 2) {
      level -= dust > 0.72 && level > 5 ? 2 : 1;
      if (ramp === blue) ramp = layout.mauve;
    }
    // Across the merger's bright body and the new heart a step or two would
    // hardly show: there dust darkens by as much as the light is bright,
    // browner, never black.
    if (deepDust > 0.12 + hd * 0.1 && level > 3) {
      level -= Math.floor(0.32 * level * smooth(0.12, 0.8, deepDust) + d - 0.5);
      if (ramp === blue) ramp = layout.mauve;
      else if (ramp === warm || ramp === gold) ramp = rust;
    }
    if (lane > 0.12 && level > 2) {
      const darker = Math.floor(0.75 * level * smooth(0.1, 0.85, lane) + d - 0.5);
      level -= darker;
      // Deep in the dust the light left is red-brown; thinly veiled, only
      // dimmer.
      if (darker >= 2 && level < 8) {
        if (ramp === blue || ramp === layout.shell) ramp = layout.mauve;
        else if (ramp === warm || ramp === gold || ramp === layout.pale) ramp = rust;
      }
    }
    // A nebula's glow over the light behind it, where it is about as bright.
    if (nebula >= 0 && nebula > level && lane < 0.3) {
      ramp = layout.haze;
      level = Math.max(level, nebula);
    }
    // The merged galaxy's far halo is bluer than its gold heart, as round
    // real ellipticals: its faintest light turns violet, gradually.
    if (
      ramp === layout.pale &&
      ellipticalLight > lobeLight &&
      ellipticalLight < 0.09 * (1 + 1.6 * hd)
    )
      ramp = cool;
    places[i] = ramp.first + Math.max(0, level);
  }
}
