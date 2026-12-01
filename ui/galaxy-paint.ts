import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import {
  ARMS,
  armAlong,
  armPresence,
  BAR,
  centreBeta,
  DISC_EDGE,
  PATTERN_PERIOD,
  pitchAt,
} from "./galaxy-model.ts";
import { fbm, noise, scatter, smooth, warped } from "./noise.ts";
import { middle } from "./stage.ts";

const { inkList, mix, rgb, threshold, tinter } = pixelArt;

const RADIANS = Math.PI / 180;
/** Where the Galaxy is seen from: straight down from its north, as the
 * maps draw it, with the Sun below the centre today. The Galaxy turns
 * clockwise seen from here, and the bar's near end points down and left. */
export const VIEW = {
  elevation: 90 * RADIANS,
  tilt: 0,
  sunAngle: -90 * RADIANS,
} as const;
/** The centre sits in the middle of the stage (`middle`), scaled so this many
 * kiloparsecs reach its nearer edge: the whole disc fits, and its faint
 * outskirts and halo fade out across the rest. */
const FIT = 15;
/** Art pixels between the Sun's orbit and the stage's edge: room for its mark. */
const MARGIN = 6;
/** How far the faint halo of old stars reaches, in kiloparsecs. */
const HALO_EDGE = 36;
/** The arms and the bar are repainted every this many ticks, 8 s, in which
 * their edges move a tenth of an art pixel: a different interleaved share of
 * the disc each tick, so no tick repaints it all. */
export const REPAINT = 64;
/** The shares of the glow's levels, faint to brightest. */
const LEVELS = [
  0.04, 0.055, 0.075, 0.1, 0.13, 0.17, 0.22, 0.28, 0.33, 0.39, 0.45, 0.52, 0.6, 0.68, 0.76, 0.84,
  0.91, 0.97,
] as const;
const TOP = LEVELS.length - 1;
/** The brightest level the painted glow reaches:
 * enough for the core to glow, little enough that a window's text still
 * reads over it through the glass. Stars, knots and the nucleus go brighter. */
const CAP = 12;
/** Seeds, one per field, so each is its own. */
const SEEDS = {
  mottle: 0x2f6b1a03,
  dust: 0x6c8e9cf5,
  breaks: 0x3a1f77b1,
  gas: 0x51ed270b,
  stars: 0x7feb352d,
  bright: 0x13a5f1c9,
  ring: 0x0c2d9e57,
  clouds: 0x4ab2c1e7,
  crowd: 0x2b7e1516,
  streaks: 0x1d872b41,
} as const;

/** The Galaxy's inks: the glow in four hues, each a ramp of levels; the gas,
 * dust and stars; and the marks. Every ramp mixes theme hues with each other,
 * never with grey, so no part goes brown or muddy. */
export function inks(palette: ThemePalette) {
  const { foreground, yellow, blue, magenta, red, accent } = palette;
  const tint = tinter(palette);
  const dark = palette.mode === "dark";
  // White-hot is the strongest ink: starlight on a dark theme; on a light
  // one the hue itself, as the foreground's slate would stain it.
  const white = (color: string) => (dark ? mix(color, foreground, 0.6) : color);
  // On a light ground the glow keeps to paler shares: a soft wash of colour.
  const soft = dark ? 1 : 0.6;
  // Each ramp shifts its hue as it brightens, the way pixel artists keep
  // shadows clear: cool in the faint levels, its own hue in the middle,
  // pale in the brightest.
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
  const rose = mix(magenta, yellow, 0.35);
  return inkList({
    // The bulge and bar: rose in their faint glow, gold, then cream at the heart.
    gold: ramp(mix(blue, magenta, 0.55), mix(rose, yellow, 0.6), white(yellow)),
    // Dust lanes across the bar: the bar's glow a step redder.
    rust: ramp(mix(magenta, red, 0.5), mix(red, yellow, 0.45), mix(yellow, red, 0.3)),
    // The old stars round the bar: lavender in their faint glow, pale cream
    // where they crowd.
    warm: ramp(mix(magenta, blue, 0.4), mix(yellow, magenta, 0.25), white(yellow)),
    // The old stars out among the arms: lavender.
    cool: ramp(mix(blue, magenta, 0.6), mix(blue, magenta, 0.4), white(blue)),
    // The arms: violet at their faint edges, blue, near white at their crests.
    blue: ramp(mix(blue, magenta, 0.45), blue, white(blue)),
    // Star-forming gas: pink, white-pink at its hottest.
    gas: [
      tint(magenta, 0.3),
      tint(magenta, 0.46),
      tint(magenta, 0.68),
      tint(mix(magenta, white(magenta), 0.3), 0.8),
      tint(white(magenta), 0.9),
    ],
    warmStars: [tint(white(yellow), 0.34), tint(white(yellow), 0.52), tint(white(yellow), 0.78)],
    // Star points: blue-white, the brightest near white.
    blueStars: [
      tint(white(blue), 0.5 * soft),
      tint(mix(white(blue), foreground, dark ? 0.5 : 0), 0.82 * soft),
      tint(dark ? palette.bright_foreground : blue, soft),
    ],
    ring: [tint(accent, 0.85)],
    nebula: [tint(magenta, 0.5), tint(magenta, 0.68), tint(white(magenta), 0.8)],
    cluster: [tint(white(blue), 0.5), tint(white(blue), 0.65), tint(white(blue), 0.8)],
    globular: [tint(yellow, 0.2), tint(white(yellow), 0.45)],
    sun: [tint(yellow, 0.85), tint(white(yellow), 1)],
    sparkle: [
      tint(white(yellow), 0.5 * soft + 0.1),
      tint(white(yellow), 0.7),
      tint(magenta, 0.55),
      tint(white(magenta), 0.7),
    ],
    // The nucleus: a white-hot point whose spikes twinkle.
    nucleus: [
      tint(white(yellow), 0.66 * soft),
      tint(white(yellow), 0.72 * soft),
      tint(white(yellow), 0.8 * soft),
      tint(white(yellow), 0.86 * soft),
    ],
    foreground: [tint(foreground, 0.3), tint(foreground, 0.55), tint(foreground, 0.9)],
    rim: [rgb(palette.darker_background)],
    tag: [tint(foreground, 0.92)],
    label: [tint(foreground, 0.5)],
  });
}
export type Inks = ReturnType<typeof inks>;
export type Layout = Inks["layout"];

/** How the disc lies on a `width` × `height` stage: its centre, and art
 * pixels per kiloparsec, as large as keeps the Sun's orbit on the stage. */
export function viewOf(width: number, height: number) {
  const sin = Math.sin(VIEW.elevation);
  const cos = Math.cos(VIEW.elevation);
  const tc = Math.cos(VIEW.tilt);
  const ts = Math.sin(VIEW.tilt);
  const cx = Math.floor(width / 2) + 0.5;
  const cy = Math.floor(middle(width, height)) + 0.5;
  // The bright disc fills the stage, and the Sun's orbit always stays on it.
  const scale = Math.max(1, (Math.min(cx, cy) - MARGIN) / FIT);
  return { cx, cy, sin, cos, tc, ts, scale };
}
export type View = ReturnType<typeof viewOf>;

/** Where a point `z` above the disc at `radius` and azimuth `beta` lands on
 * the stage, in art pixels. */
export function project(view: View, radius: number, beta: number, z = 0): [number, number] {
  const angle = VIEW.sunAngle - beta;
  const x = radius * Math.cos(angle);
  const y = radius * Math.sin(angle) * view.sin + z * view.cos;
  return [
    view.cx + view.scale * (x * view.tc - y * view.ts),
    view.cy - view.scale * (x * view.ts + y * view.tc),
  ];
}

/** exp(−x²) by x², from a table: the arms ask it millions of times. */
const GAUSS = Float32Array.from({ length: 1025 }, (_, i) => Math.exp(-i / 64));
export const gauss = (x: number) => {
  const at = x * x * 64;
  return at >= 1024 ? 0 : (GAUSS[at | 0] as number);
};

/** What each pixel of the Galaxy keeps, the same for every theme: where on
 * the disc it is, the light there that turns without changing, and where it
 * sits across each arm at time 0. */
export interface Geometry {
  view: View;
  /** The stage index of each pixel the Galaxy reaches: the disc's first,
   * which turn and are repainted, then the halo's, which never change. */
  pixels: Int32Array;
  /** How many of `pixels` are the disc's. */
  discPixels: number;
  radius: Float32Array;
  cos: Float32Array;
  sin: Float32Array;
  /** Seen from the stage, tilted but not turned, in kiloparsecs: the bulge
   * and halo stand up out of the disc, so they are drawn as seen. */
  seenX: Float32Array;
  seenY: Float32Array;
  /** The bulge's light, the halo's, and the disc's before its mottling. */
  bulge: Float32Array;
  halo: Float32Array;
  disc: Float32Array;
  /** Two dithers, so a pixel's level and its hue don't step together. */
  dither: Float32Array;
  hueDither: Float32Array;
  /** Per arm: the azimuth past its centre line at time 0, how much arm there
   * is, in clumps along it, and how wide it is there: widest and brightest
   * where it leaves the bar, thinning and fading toward its end. */
  offsets: Float32Array[];
  presence: Float32Array[];
  breadth: Float32Array[];
}

export function measure(width: number, height: number): Geometry {
  const view = viewOf(width, height);
  const { cx, cy, scale, sin, tc, ts } = view;
  const reach = Math.ceil(HALO_EDGE * scale) + 1;
  // The disc's pixels first, then the halo's beyond it.
  const inner: number[] = [];
  const outer: number[] = [];
  for (let y = Math.max(0, Math.floor(cy - reach)); y < Math.min(height, cy + reach); y++)
    for (let x = Math.max(0, Math.floor(cx - reach)); x < Math.min(width, cx + reach); x++) {
      const sx = (x + 0.5 - cx) / scale;
      const sy = -(y + 0.5 - cy) / scale;
      const tx = sx * tc + sy * ts;
      const ty = -sx * ts + sy * tc;
      if (Math.hypot(tx, ty / 0.8) > HALO_EDGE) continue;
      (Math.hypot(tx, ty / sin) <= DISC_EDGE ? inner : outer).push(y * width + x);
    }
  const found = inner.concat(outer);
  const discPixels = inner.length;
  const count = found.length;
  const make = () => new Float32Array(count);
  const [radius, cos, sinB, seenX, seenY, bulge, halo, disc, dither, hueDither] = Array.from(
    { length: 10 },
    make,
  ) as [
    Float32Array,
    Float32Array,
    Float32Array,
    Float32Array,
    Float32Array,
    Float32Array,
    Float32Array,
    Float32Array,
    Float32Array,
    Float32Array,
  ];
  const offsets = ARMS.map(() => new Float32Array(discPixels));
  const presence = ARMS.map(() => new Float32Array(discPixels));
  const breadth = ARMS.map(() => new Float32Array(discPixels));
  for (let i = 0; i < count; i++) {
    const pixel = found[i] as number;
    const [x, y] = [pixel % width, Math.floor(pixel / width)];
    // Back from the stage to the tilted disc, then onto its plane.
    const sx = (x + 0.5 - cx) / scale;
    const sy = -(y + 0.5 - cy) / scale;
    const tx = sx * tc + sy * ts;
    const ty = -sx * ts + sy * tc;
    const r = Math.max(Math.hypot(tx, ty / sin), 0.02);
    const beta = VIEW.sunAngle - Math.atan2(ty / sin, tx);
    radius[i] = r;
    cos[i] = Math.cos(beta);
    sinB[i] = Math.sin(beta);
    seenX[i] = tx;
    seenY[i] = ty;
    dither[i] = threshold(x, y);
    hueDither[i] = threshold(x + 2, y + 1);
    // The bulge: a bright heart in a warm glow that fades over kiloparsecs.
    const q = Math.hypot(tx, ty) / 1.1;
    bulge[i] =
      0.06 * Math.exp(-q / 0.4) +
      0.03 * Math.exp(-q / 1.4) +
      0.06 * Math.exp(-((q / 0.45) ** 2)) +
      0.35 * Math.exp(-((q / 0.2) ** 2));
    // The halo, and the faint outer disc fading out well past the arms.
    const far = Math.hypot(tx, ty);
    halo[i] =
      0.05 * Math.exp(-far / 9) +
      0.06 * Math.exp(-Math.max(0, far - 13) / 4.5) * smooth(10, 14, far);
    if (i >= discPixels) continue;
    const edge = 1 - smooth(DISC_EDGE - 4, DISC_EDGE, r);
    // Eased toward the centre, where the bulge and bar take over.
    disc[i] = (0.85 * Math.exp(-r / 3.6) * (0.35 + 0.65 * smooth(1, 4, r)) + 0.07) * edge;
    ARMS.forEach((arm, k) => {
      (offsets[k] as Float32Array)[i] = beta - centreBeta(arm, r);
      const there = armPresence(arm, r);
      if (there === 0) return;
      // Clumps along the arm: brighter star clouds and thinner stretches.
      const along = armAlong(arm, r);
      const clump = 0.55 + 0.75 * fbm(along * 1.3 + k * 7.1, k * 3.3, SEEDS.mottle ^ k, 3);
      // How far along its whole length, 0 at the bar's end, 1 at its tip.
      const span = Math.min(1, along / (arm.from - arm.to));
      (presence[k] as Float32Array)[i] = there * arm.weight * clump * (1.3 - 0.55 * span);
      (breadth[k] as Float32Array)[i] =
        (1.15 - 0.4 * span) *
        (0.8 + 0.4 * fbm(along * 0.8 + k * 3.7, k * 9.1, SEEDS.clouds ^ k, 2));
    });
  }
  return {
    view,
    pixels: Int32Array.from(found),
    discPixels,
    radius,
    cos,
    sin: sinB,
    seenX,
    seenY,
    bulge,
    halo,
    disc,
    dither,
    hueDither,
    offsets,
    presence,
    breadth,
  };
}

/** Measured stages by size, the most recent last: a screen or two's worth. */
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

/** Where star-forming gas gathers, 0–1, at a point in the turning pattern
 * (kpc): a few sites, with long quiet stretches between. */
export function gasSite(ux: number, uy: number): number {
  return smooth(0.64, 0.78, warped(ux * 0.5, uy * 0.5, SEEDS.gas, 0.6, 2));
}

/** Ridged noise along log spirals of `pitch`, wrapping round the centre
 * without a seam: thin filaments that wind out as the arms do. */
function spiralStrands(r: number, angle: number, pitch: number, seed: number): number {
  const v = Math.log(r) * 4;
  const u = angle + Math.log(r) / Math.tan(pitch);
  const at = (phase: number) => {
    const n = fbm(phase * 1.3, v + 0.8 * noise(phase * 0.9, v * 0.5, seed ^ 0x2c), seed, 3);
    return (1 - Math.abs(2 * n - 1)) ** 7;
  };
  // The phase wraps every turn: fade from it into the same phase a turn
  // back, so the two meet where it wraps.
  const phase = u - Math.floor(u / (2 * Math.PI)) * 2 * Math.PI;
  const t = phase / (2 * Math.PI);
  return (1 - t) * at(phase) + t * at(phase - 2 * Math.PI);
}

/** The Galaxy at `time`, as places in its inks, into `places` (one per
 * pixel it reaches), every `REPAINT`th pixel of the disc from `share`. Layer
 * on layer, as a painter would: a glow of old stars through the whole disc,
 * warm and bright round the bar; the arms, clumpy clouds of stars, blue and
 * bright along their leading edges, carried right in to the bar's ends;
 * fine broken lanes of dust along their inner edges, made as Sky's dust is;
 * a few dense clusters of bright knots of new stars along them, with long
 * quiet stretches between; and the small bright core, the bar a cream glow
 * through it, fine dust crossing it, a ring of new stars round the nucleus.
 * All but the bulge turn with the pattern. */
export function paintGalaxy(
  geometry: Geometry,
  layout: Layout,
  time: number,
  places: Uint8Array,
  share: number,
) {
  const { radius, cos, sin, bulge, halo, disc, dither, hueDither, offsets, presence, breadth } =
    geometry;
  const { scale } = geometry.view;
  const turn = (time / PATTERN_PERIOD) * Math.PI * 2;
  const [turnCos, turnSin] = [Math.cos(turn), Math.sin(turn)];
  const bar = BAR.angle + turn;
  const [barCos, barSin] = [Math.cos(bar), Math.sin(bar)];
  const two = Math.PI * 2;
  // Each arm's pitch inside and outside its kink, if it has one.
  const steep = ARMS.map((arm) => Math.sin(arm.pitch));
  const gentle = ARMS.map((arm) => Math.sin(pitchAt(arm, 99)));
  const bends = ARMS.map((arm) => arm.kink?.radius ?? 99);
  const widths = ARMS.map((arm) => arm.width * 1.6);
  const { gold, warm, cool, blue, gas: pink } = layout;
  const pitches = new Float64Array(ARMS.length);
  for (let i = share; i < geometry.discPixels; i += REPAINT) {
    const r = radius[i] as number;
    for (let k = 0; k < ARMS.length; k++)
      pitches[k] = r > (bends[k] as number) ? (gentle[k] as number) : (steep[k] as number);
    const c = cos[i] as number;
    const s = sin[i] as number;
    // Where this pixel lies in the turning pattern, in kiloparsecs, and in
    // art pixels of it, for scattering stars and knots.
    const ux = r * (c * turnCos + s * turnSin);
    const uy = r * (s * turnCos - c * turnSin);
    const _sx = Math.floor(ux * scale + 4096);
    const _sy = Math.floor(uy * scale + 4096);
    const d = dither[i] as number;

    // The arms: a broad cloud of stars, and a brighter, bluer crest along the
    // leading edge, ahead of the dust; and the nearest arm's own across, in
    // kiloparsecs, for its dust and knots.
    let field = 0;
    let crest = 0;
    let near = -1;
    let nearAmount = 0;
    let nearX = 0;
    let nearWidth = 1;
    for (let k = 0; k < ARMS.length; k++) {
      const amount = (presence[k] as Float32Array)[i] as number;
      if (amount === 0) continue;
      let offset = ((offsets[k] as Float32Array)[i] as number) - turn;
      offset -= Math.floor((offset + Math.PI) / two) * two;
      const width =
        (widths[k] as number) * (0.8 + r / 36) * ((breadth[k] as Float32Array)[i] as number);
      const x = (r * offset * (pitches[k] as number)) / width;
      if (x * x > 25) continue;
      // The trailing, outer side thins out gradually into the disc.
      const envelope = amount * (x < 0 ? gauss(x / 1.3) : gauss(x / 1.8));
      field += envelope;
      crest += amount * gauss((x - 0.35) / 0.55);
      if (envelope > nearAmount * gauss(nearX / 1.3)) {
        near = k;
        nearAmount = amount;
        nearX = x;
        nearWidth = width;
      }
    }
    // Star clouds: the arms gather in clumps drawn out along them, mottled
    // light and dark within.
    let clumps = 0;
    if (near >= 0 && field > 0.02) {
      const _along = r / (pitches[near] as number);
      const _across = nearX * nearWidth;
      // Round clouds, warped so they are not ovals.
      clumps = smooth(0.32, 0.7, warped(ux * 1.6, uy * 1.6, SEEDS.clouds, 0.8, 3));
    }
    const mottle = field > 0.02 ? 0.82 + 0.36 * fbm(ux * 4, uy * 4, SEEDS.mottle ^ 0x3f, 2) : 1;

    // Dust, as Sky's is: thin lanes that waver, broken where a patch of
    // noise thins them, two or three along each arm's inner edge, in to the
    // bar's ends; and knots of new stars, gathered at a few sites along it.
    let dust = 0;
    let knots = 0;
    if (near >= 0) {
      const amount = Math.min(1, nearAmount * 2);
      const across = nearX * nearWidth;
      const along = r / (pitches[near] as number);
      const lanes = amount * smooth(3.2, 4.6, r);
      for (let j = 0; lanes > 0.02 && j < 2; j++) {
        const middle =
          (-0.35 - 0.3 * j) * nearWidth +
          0.12 * nearWidth * Math.sin(along / 1.1 + j * 2.3 + near) +
          0.2 * nearWidth * (noise(along * 0.7, j * 3.1 + near * 7, SEEDS.dust) - 0.5);
        // A pixel or so wide, so a lane is a line, never a speck.
        const thin = (0.7 + 0.5 * noise(along * 1.3, j * 5.7 + near, SEEDS.breaks)) / scale;
        const lane = gauss((across - middle) / thin);
        if (lane < 0.02) continue;
        // Broken only over long stretches of the arm.
        const patch = smooth(
          0.4,
          0.52,
          noise(along * 0.45 + j * 9, near * 3.7 + j, SEEDS.dust ^ j),
        );
        dust = Math.max(dust, lanes * lane * patch * (0.9 - 0.2 * j));
      }
      // A few sites along the arm, a kiloparsec or two long, with long quiet
      // stretches between; the knots crowd at their middles.
      const site = gasSite(ux, uy);
      // Where an arm leaves the bar's end, new stars crowd thickest.
      const arm = ARMS[near] as (typeof ARMS)[number];
      const fromStart = armAlong(arm, r);
      const start = arm.weight > 0.9 ? gauss((fromStart - 0.35) / 0.18) : 0;
      knots = Math.max(amount * site, 0.85 * start) * gauss((across / nearWidth + 0.05) / 0.6);
    }

    // The bar, in its own frame: a broad soft glow about half as wide as it
    // is long, fading into the disc at its edges, with a fine broken lane of
    // dust along each leading side, curving in toward the nuclear ring.
    const a = r * (c * barCos + s * barSin);
    const b = r * (s * barCos - c * barSin);
    const reachA = Math.abs(a) / BAR.length;
    let barLight = 0;
    let barLane = 0;
    if (reachA < 1.5 && Math.abs(b) < 4) {
      // A glow drawn out along the bar, about a third as wide as it is long.
      barLight = 0.36 * Math.exp(-(reachA * reachA) * 1.1 - (b / (BAR.length * 0.22)) ** 2);
      // A lane of dust along each leading side, ahead of the bar as it
      // turns: bowing out from near the axis at the ring to the bar's end,
      // where it turns into the arm's inner lane; widest midway, fading at
      // both ends, broken in places.
      const leading =
        Math.sign(a) * (0.2 + 0.45 * reachA + 0.9 * reachA ** 3) +
        0.08 * (noise(a * 1.4, 7.7, SEEDS.dust ^ 0x56) - 0.5);
      const t = Math.min(1, Math.max(0, (reachA - 0.08) / 0.95));
      const swell = Math.sin(Math.PI * t);
      if (swell > 0) {
        const thin =
          ((0.5 + 1.1 * swell) * (0.8 + 0.4 * noise(a * 2.5, 3.3, SEEDS.breaks ^ 0x55))) / scale;
        const patch = smooth(0.28, 0.44, noise(a * 1.7, 5.5, SEEDS.dust ^ 0x55));
        barLane = swell * gauss((b - leading) / thin) * patch;
      }
    }
    // The nuclear ring: a few bright knots of new stars round the nucleus.
    const ring = gauss((r - 0.62) / 0.1);
    let knot = 0;
    if (ring > 0.2) knot = ring * smooth(0.78, 0.92, noise(ux * 9, uy * 9, SEEDS.ring));

    // The glow: the small bright core; old stars, warm and bright round the
    // bar, fainter out through the disc; the arms' young stars.
    const glow = 0.8 + 0.4 * fbm(ux * 0.6, uy * 0.6, SEEDS.mottle, 2);
    const core = (bulge[i] as number) + barLight;
    // The old stars round the bar, clumped like the arms' clouds and crossed
    // by short broken filaments of dust that wind as the arms do.
    let inner = 0;
    if (r < 6.5) {
      const grain = warped(ux * 3, uy * 3, SEEDS.clouds ^ 0x21, 0.9, 3);
      inner = 0.14 * Math.exp(-r / 2.4) * (0.65 + 0.6 * grain) * (1 - smooth(4.5, 6.5, r));
      const reach = smooth(1, 1.8, r) * (1 - smooth(4.2, 6, r));
      if (reach > 0) {
        const strands = spiralStrands(r, Math.atan2(uy, ux), 26 * RADIANS, SEEDS.dust ^ 0x5a);
        // Broken only over long stretches, so the filaments stay lines.
        const patch = smooth(0.32, 0.5, noise(ux * 0.45, uy * 0.45, SEEDS.breaks ^ 0x5a));
        dust = Math.max(dust, 0.5 * reach * strands * patch);
      }
    }
    // Old stars, mottled, so even the glow between the arms has grain.
    const old =
      (disc[i] as number) * glow * (0.75 + 0.5 * fbm(ux * 2.6, uy * 2.6, SEEDS.mottle ^ 0x71, 2));
    // Fine scale: short bright streaks running along the arm.
    let streak = 0;
    if (near >= 0 && field > 0.05) {
      const along = r / (pitches[near] as number);
      const across = nearX * nearWidth;
      const n = fbm(along * 2.6, across * 14 + near * 17, SEEDS.streaks, 2);
      streak = (1 - Math.abs(2 * n - 1)) ** 5;
    }
    const armLight = (field * 0.42 + crest * 0.5) * (0.35 + 1.15 * clumps) * mottle;
    const total = core + inner + old + armLight + (halo[i] as number);
    // Dust dims what it crosses; the bar's lanes a step or two.
    // Over the arms dust is drawn below as a step or two darker; elsewhere it
    // dims the glow it crosses.
    const dims = r > 3.6 ? 0.15 : 0.7;
    const light = total * (1 - dims * Math.min(1, dust)) * (1 - 0.3 * Math.min(1, barLane));
    const tone = 1 - Math.exp(-light * 2.3);
    // The glow stops at `CAP`; the nucleus and the stars go brighter.
    const level = Math.min(CAP, Math.floor(tone * (TOP + 1.5) + d - 0.5) - 1);

    // Stars, picked by screen pixel so no turned grid hatches them: few
    // between the arms, crowding the arms' clouds, sparkling up close.
    // Young stars bunch into knots along the crest, most near the gas.
    const bunch =
      crest > 0.05
        ? smooth(0.36, 0.66, noise(ux * 2.6, uy * 2.6, SEEDS.bright ^ 0x5b)) *
          (0.6 + 0.8 * gasSite(ux, uy) + 0.4 * clumps)
        : 0;
    const density = 0.0008 + 0.03 * field + 0.25 * crest * bunch;
    if (dust < 0.3 && scatter(geometry.pixels[i] as number, 3, SEEDS.stars) < density) {
      const brightness = scatter(geometry.pixels[i] as number, 5, SEEDS.bright);
      const ramp = armLight > core + inner ? layout.blueStars : layout.warmStars;
      const step = brightness > 0.93 ? 2 : brightness > 0.6 ? 1 : 0;
      // A star shows only where it outshines the glow behind it.
      const glowShare = level >= 0 ? (LEVELS[level] as number) : 0;
      if (([0.36, 0.56, 0.84][step] as number) > glowShare + 0.05) {
        places[i] = ramp.first + step;
        continue;
      }
    }
    if (knot > 0.3) {
      places[i] = pink.first + (knot > 0.6 ? 4 : 3);
      continue;
    }
    // Knots: dense at a site's middle, white-pink at their hearts, a pink
    // glow between them.
    if (knots > 0.15) {
      // Many tiny knots of new stars, a pixel or two each, one at most to
      // each two-pixel cell of the turning pattern, more where the cluster
      // is thickest: a white-pink centre with a pink rim.
      const cell = 2.3 / scale;
      const [cx, cy] = [Math.floor(ux / cell), Math.floor(uy / cell)];
      let nearest = 9;
      let big = false;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const [kx, ky] = [cx + dx, cy + dy];
          if (scatter(kx, ky, SEEDS.gas) > knots * 1.5) continue;
          const ox = (kx + scatter(kx, ky, SEEDS.gas ^ 0x11)) * cell;
          const oy = (ky + scatter(kx, ky, SEEDS.gas ^ 0x22)) * cell;
          const distance = Math.hypot(ux - ox, uy - oy) * scale;
          if (distance < nearest) {
            nearest = distance;
            big = scatter(kx, ky, SEEDS.gas ^ 0x33) < 0.7 * knots;
          }
        }
      // A white-pink centre; round the larger knots a saturated pink rim.
      if (nearest < 0.72) {
        places[i] = pink.first + (big ? 4 : 3);
        continue;
      }
      if (big && nearest < 1.45) {
        places[i] = pink.first + 2;
        continue;
      }
    }
    if (level < 0) {
      places[i] = 0;
      continue;
    }
    // Dust that veils the arms' bright light darkens it to wine; in the core
    // it only dims the glow.
    if (r > 3.6 && dust > 0.5 + (d - 0.5) * 0.5 && armLight > 0.08) {
      // A step or two darker than the arm it crosses, in the arm's own hue.
      const darker = dust > 0.75 ? 3 : 2;
      places[i] = layout.blue.first + Math.max(0, Math.min(CAP, level) - darker);
      continue;
    }
    // Which hue: gold where the core outshines the rest; warm peach where
    // the old stars round the bar do; blue on the arms; lavender between.
    const hd = (hueDither[i] as number) - 0.5;
    const ramp =
      barLane > 0.3 + hd * 0.5
        ? layout.rust
        : core > (inner + old + armLight) * (0.6 + hd * 0.3) || (r < 1.2 && core > 0.05)
          ? gold
          : armLight > (old + inner) * (0.7 + hd * 0.4)
            ? blue
            : r < 3.8 + hd * 1.6
              ? warm
              : cool;
    // Fine scale, a pixel a few levels above the glow in its own hue: faint
    // stars too many to count where the glow is bright, star points crowding
    // the arms, and short streaks running along them.
    const crowd = scatter(geometry.pixels[i] as number, 9, SEEDS.crowd);
    const sparkle = ramp === blue ? 0.012 * field + 0.12 * crest * bunch : 0;
    if (crowd < sparkle) {
      places[i] =
        layout.blueStars.first + (crowd < sparkle * 0.25 ? 2 : crowd < sparkle * 0.6 ? 1 : 0);
      continue;
    }
    const lift =
      ramp === blue && streak > 0.45 + d * 0.3 ? 2 : crowd < light * light * 0.14 ? 1 : 0;
    // The arms' broad crests stop a step lower, so a window's text still
    // reads over them; their sparkle and the bulge keep the full range.
    const top = ramp === blue ? (clumps > 0.75 ? CAP + 1 : CAP - 1) : CAP;
    places[i] = ramp.first + Math.min(lift > 0 ? Math.max(CAP, top) : top, level + lift);
  }
}

/** The halo beyond the disc, which never changes, into `places`: painted
 * once, as faint dithered glow. */
export function paintHalo(geometry: Geometry, layout: Layout, places: Uint8Array) {
  const { halo, dither } = geometry;
  for (let i = geometry.discPixels; i < places.length; i++) {
    const tone = 1 - Math.exp(-(halo[i] as number) * 2.3);
    const level = Math.floor(tone * (TOP + 1.5) + (dither[i] as number) - 0.5) - 1;
    places[i] = level >= 0 ? layout.cool.first + level : 0;
  }
}
