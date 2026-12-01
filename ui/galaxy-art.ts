import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import { type Cover, createCovers, entry } from "./covers.ts";
import {
  ARMS,
  angularSpeed,
  armPresence,
  BAR,
  centreBeta,
  DISC_EDGE,
  galacticLabel,
  galacticTime,
  orbitAt,
  PATTERN_PERIOD,
  pitchAt,
  radiusAt,
  SUN_RADIUS,
} from "./galaxy-model.ts";
import {
  gasSite,
  geometryOf,
  inks,
  paintGalaxy,
  paintHalo,
  project,
  REPAINT,
  viewOf,
} from "./galaxy-paint.ts";
import { captionLines, paintText } from "./glyphs.ts";
import { compressed, fromCentre, SATELLITES } from "./satellites.ts";
import { stageOf } from "./stage.ts";

export { project, REPAINT, viewOf };

const { hash, pick, rgb, seeded, threshold, valueNoise } = pixelArt;
type Pixels = pixelArt.Pixels;

/** CSS pixels per art pixel: as fine as the solar system's, so a dust lane
 * is a pixel and a nebula is a pixel. */
export const PIXEL = 4;
/** Star-forming knots: how many places one may kindle, how long one lives,
 * and how long its nebula glows before only its blue cluster is left, in
 * millions of years. */
const KNOTS = { slots: 90, life: 30, nebula: 6 } as const;
/** Globular clusters on their tilted orbits round the halo. */
const GLOBULARS = 44;
/** Stars twinkling in the bar and bulge: how many, and how long each
 * twinkle lasts, in ticks, with its chance each time. */
const SPARKLES = { count: 120, ticks: 3, chance: 0.07 } as const;
/** Knots of new stars on the nuclear ring, flickering as they light. */
const RING_KNOTS = { count: 14, radius: 0.62, ticks: 5, chance: 0.18 } as const;
/** Ticks in one twinkle of the nucleus's spikes. */
const NUCLEUS_TWINKLE = 22;
/** Which of two things on one pixel shows: the higher. Stars, globular
 * clusters and the satellite galaxies show only where they stand out from
 * the glow behind them. */
const LAYER = {
  star: 2,
  globular: 3,
  satellite: 4,
  knot: 5,
  sparkle: 6,
  fore: 7,
  sun: 9,
  label: 10,
} as const;
const SEED = 0x6a1ac71c;
/** Round the Sun's cross, kept dark between it and its ring. */
const RIM = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
  [2, 0],
  [-2, 0],
  [0, 2],
  [0, -2],
  [2, 1],
  [1, 2],
  [-1, 2],
  [-2, 1],
  [-2, -1],
  [-1, -2],
  [1, -2],
  [2, -1],
] as const;
/** The ring round the Sun's mark: a circle three pixels out. */
const RING = [
  [3, 0],
  [3, 1],
  [2, 2],
  [1, 3],
  [0, 3],
  [-1, 3],
  [-2, 2],
  [-3, 1],
  [-3, 0],
  [-3, -1],
  [-2, -2],
  [-1, -3],
  [0, -3],
  [1, -3],
  [2, -2],
  [3, -1],
] as const;
/** How far the Galaxy's heart reaches, in kiloparsecs: the Sun's tag keeps clear of it. */
const HEART = 2;
/** What the Sun's mark says beside it. */
export const SUN_TAG = "SUN";

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Galaxy {
  pixels: Pixels;
  /** Paints the Galaxy at `tick` of the window's clock and answers the
   * rectangles that changed since the last call; the first answers all. */
  draw(tick: number): Rect[];
  /** Where the Sun's mark stands at `tick`, in art pixels. */
  sunAt(tick: number): [number, number];
}

/** A star of the disc: where it is at time 0 and how bright. */
interface Star {
  radius: number;
  beta: number;
  kind: number;
}

/** A globular cluster's orbit: its size, its plane, where it starts and how fast it goes round. */
interface Globular {
  radius: number;
  u: readonly [number, number, number];
  w: readonly [number, number, number];
  phase: number;
  speed: number;
}

/** A twinkling star of the bar and bulge, where it sits in the bar's frame. */
interface Sparkle {
  along: number;
  across: number;
  height: number;
  bright: boolean;
}

/** The disc's stars, the halo's globular clusters and the bar's twinkling
 * stars, the same for every theme and size. */
const population = (() => {
  let made: { stars: Star[]; globulars: Globular[]; sparkles: Sparkle[] } | undefined;
  return () => {
    if (made) return made;
    const next = seeded(SEED);
    const stars: Star[] = [];
    while (stars.length < 500) {
      // A disc thinning outward: the radius of an exponential disc.
      const radius = -3.4 * Math.log(next() * next() + 1e-9);
      const beta = next() * Math.PI * 2;
      const kind = next();
      if (radius < 2.4 || radius > DISC_EDGE - 1) continue;
      stars.push({ radius, beta, kind });
    }
    const globulars: Globular[] = [];
    const cross = (a: readonly number[], b: readonly number[]) =>
      [
        (a[1] as number) * (b[2] as number) - (a[2] as number) * (b[1] as number),
        (a[2] as number) * (b[0] as number) - (a[0] as number) * (b[2] as number),
        (a[0] as number) * (b[1] as number) - (a[1] as number) * (b[0] as number),
      ] as const;
    for (let count = 0; count < GLOBULARS; count++) {
      // Most close in, a few far out through the halo, to the stage's sides.
      const radius = 3 + 30 * next() ** 1.6;
      // A random plane: its normal, and two directions in it.
      const z = next() * 2 - 1;
      const around = next() * Math.PI * 2;
      const ring = Math.sqrt(1 - z * z);
      const normal = [ring * Math.cos(around), ring * Math.sin(around), z] as const;
      const helper = Math.abs(normal[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
      const u0 = cross(normal, helper);
      const length = Math.hypot(...u0);
      const u = [u0[0] / length, u0[1] / length, u0[2] / length] as const;
      const w = cross(normal, u);
      globulars.push({
        radius,
        u,
        w,
        phase: next() * Math.PI * 2,
        speed: angularSpeed(radius) * (next() < 0.5 ? -1 : 1),
      });
    }
    // Twinkling stars crowd the bar toward its middle and the bulge round it.
    const sparkles: Sparkle[] = [];
    while (sparkles.length < SPARKLES.count) {
      const along = (next() * 2 - 1) * BAR.length * 1.05;
      const across = (next() * 2 - 1) * 1.6;
      const height = (next() * 2 - 1) * 0.6;
      const inBar =
        Math.exp(-((Math.abs(along) / BAR.length) ** 2.6) * 1.6) * Math.exp(-((across / 0.8) ** 2));
      const inBulge = Math.exp(-Math.hypot(along / 1.4, across / 1.4));
      if (next() > Math.max(inBar, inBulge)) continue;
      sparkles.push({ along, across, height, bright: next() < 0.3 });
    }
    made = { stars, globulars, sparkles };
    return made;
  };
})();

/** The Milky Way on a `width` × `height` art-pixel canvas, transparent past
 * its halo, with foreground stars, the Sun's mark and the time it stands in.
 * The painting (`paintGalaxy`) is repainted every `REPAINT` ticks, a share a
 * tick; each tick moves only the stars, nebulae, clusters and Sun that
 * crossed a pixel, and the bar's stars that twinkle, a galactic year a day
 * since Matter `started` (`galacticTime`). */
export function createGalaxy(scene: {
  palette: ThemePalette;
  width: number;
  height: number;
  started: number;
  /** Where the title row's room ends, in CSS pixels from the stage's left. */
  titleRowEnd: number;
  /** Matter's page is compact: its one row holds the window's head, and the
   * caption is left out. Not, unless said. */
  compact?: boolean;
  /** How long one of the clock's steps is, in milliseconds. */
  tickMs: number;
}): Galaxy {
  const { palette, width, height, started, titleRowEnd, compact, tickMs } = scene;
  const { layout, words: inkWords, color } = inks(palette);
  const geometry = geometryOf(width, height);
  const { view } = geometry;
  // Softer on a small stage, where a window's words lie over it.
  const tagInk = (stageOf(width, height).small ? layout.label : layout.tag).first;
  const data = new Uint8ClampedArray(width * height * 4);
  const words = new Uint32Array(data.buffer);
  const covers = createCovers(width, height);
  const { at, sprite } = covers;

  // How strongly each ink stands out from the ground, so a star shows only
  // where it outshines the glow behind it, on a dark theme or a light one.
  const ground = rgb(palette.darker_background);
  const strength = Float32Array.from({ length: inkWords.length }, (_, place) => {
    if (place === 0) return 0;
    const ink = color(place);
    return Math.hypot(ink[0] - ground[0], ink[1] - ground[1], ink[2] - ground[2]);
  });

  const base = new Uint8Array(width * height);
  const painting = new Uint8Array(geometry.pixels.length);
  // The halo is painted once; the disc, which turns, share by share.
  paintHalo(geometry, layout, painting);
  for (let i = geometry.discPixels; i < geometry.pixels.length; i++)
    base[geometry.pixels[i] as number] = painting[i] as number;

  // The foreground stars never move, scattered over the stage in front of
  // it all: their cover is laid once.
  {
    const next = seeded(SEED ^ 0xf0e1);
    const { foreground: ink } = layout;
    for (let count = Math.round((width * height) / 2400); count > 0; count--) {
      const [x, y, kind] = [next() * width, next() * height, next()];
      covers.add(
        kind > 0.8
          ? sprite(x, y, entry(LAYER.fore, ink.first + 2), entry(LAYER.fore, ink.first))
          : sprite(x, y, entry(LAYER.fore, ink.first + (kind > 0.4 ? 1 : 0))),
      );
    }
  }

  // The satellite galaxies, faint, in the band between the disc and the
  // stage's edge, each in its true direction: laid once, as they hardly move.
  {
    const inner = 16;
    const lumps = valueNoise(seeded(SEED ^ 0x5a7e));
    const tone = (light: number, cap: number) => (d: number) =>
      Math.min(cap, Math.floor((1 - Math.exp(-light * 2.3)) * 19.5 + d - 0.5) - 1);
    for (const satellite of SATELLITES) {
      const { distance, beta } = fromCentre(satellite, SUN_RADIUS);
      // Sized to read at any stage, however small the disc is drawn.
      const radius =
        satellite.kind === "cloud"
          ? satellite.size * Math.max(view.scale, 9)
          : Math.max(2.6, satellite.size * 15);
      // How far out this direction stays on the stage, clear of its edge.
      const [ox, oy] = project(view, 0, 0);
      const [px, py] = project(view, 1, beta);
      const [dx, dy] = [px - ox, py - oy];
      const room = radius * 1.6 + 3;
      const reach = Math.min(
        dx > 0 ? (width - room - ox) / dx : dx < 0 ? (room - ox) / dx : Infinity,
        dy > 0 ? (height - room - oy) / dy : dy < 0 ? (room - oy) / dy : Infinity,
      );
      if (reach < inner + 0.5) continue;
      const out = compressed(distance, inner, reach);
      const [fx, fy] = project(view, out, beta);
      const [c, s] = [Math.cos(satellite.angle), Math.sin(satellite.angle)];
      const cover: Cover = [];
      const span = Math.ceil(radius * 1.7) + 1;
      for (let y = -span; y <= span; y++)
        for (let x = -span; x <= span; x++) {
          const pixel = at(fx + x, fy + y);
          if (pixel < 0) continue;
          const d = threshold(Math.floor(fx + x), Math.floor(fy + y));
          const along = (x * c + y * s) / radius;
          const across = (y * c - x * s) / (radius * satellite.flat);
          const e = Math.hypot(along, across);
          const rough = lumps(fx + x * 0.6, fy + y * 0.6);
          let place = 0;
          if (satellite.kind === "cloud") {
            // An irregular, mottled glow of young stars round an off-centre
            // bar, a few of them resolved.
            const fine = lumps(fx * 0.7 + x * 1.3 + 40, fy * 0.7 + y * 1.3);
            const glow = Math.exp(-e * e * 1.8) * (0.45 + 0.6 * rough) * (0.7 + 0.6 * fine);
            const bar =
              radius > 5
                ? 0.5 *
                  Math.exp(-(((along + 0.12) / 0.5) ** 2) - ((across * satellite.flat) / 0.17) ** 2)
                : 0;
            const level = tone(glow * 0.62 + bar, 10)(d);
            if (level >= 0) place = layout.blue.first + level;
            if (e < 1.1 && hash(Math.floor(fx + x) * 17, Math.floor(fy + y) + 5) < 0.06)
              place = layout.blueStars.first + 1;
            // The Tarantula, a glowing pink knot of new stars, on the larger
            // Cloud; a smaller one on the Small Cloud.
            const knot = Math.hypot(along - 0.42, across + 0.35) * radius;
            const big = radius > 5;
            if (knot < 0.7) place = layout.gas.first + (big ? 4 : 3);
            else if (big && knot < 1.6) place = layout.gas.first + 2;
            else if (big && knot < 2.6 && d < 0.55) place = layout.gas.first;
          } else {
            // A soft ball of old stars: a brighter middle, a fainter round,
            // one or two of its stars resolved.
            const level = tone(0.5 * Math.exp(-e * e * 1.4) * (0.85 + 0.3 * rough), 7)(d);
            if (level >= 0) place = layout.cool.first + level;
            if (e < 1.5 && hash(Math.floor(fx + x) * 31, Math.floor(fy + y)) < 0.12)
              place = layout.warmStars.first;
          }
          if (place) cover.push(pixel, entry(LAYER.satellite, place));
        }
      covers.add(cover);
    }
  }

  const { stars: starOrbits, globulars, sparkles } = population();
  // As many stars as suit the disc's size on this stage.
  const stars = starOrbits.slice(
    0,
    Math.round((Math.PI * DISC_EDGE ** 2 * view.scale ** 2 * view.sin) / 2600),
  );
  const starPlaces = stars.map((star) =>
    pick(star.kind > 0.5 ? layout.blueStars : layout.warmStars, star.kind ** 2, 0.5),
  );
  const starSpeeds = stars.map((star) => angularSpeed(star.radius));
  const starCovers: Cover[] = [];
  const knotCovers: Cover[] = [];
  const globularCovers: Cover[] = [];
  const sparkleCovers: Cover[] = [];
  const sunCover: Cover[] = [];
  const nucleusCover: Cover[] = [];
  const ringCovers: Cover[] = [];
  const labelCover: Cover[] = [];
  const armWeights = [1, 1, 0.8, 0.85, 0.5];
  const totalWeight = armWeights.reduce((sum, weight) => sum + weight, 0);

  /** A knot's place at `time`, or nothing while its slot lies dormant: born
   * on an arm's crest just past its dust, then carried round at the speed of
   * the disc where it is, so its cluster drifts ahead of the arm as it fades. */
  const knotAt = (slot: number, time: number) => {
    const offset = hash(slot, 0x4b1) * KNOTS.life;
    const generation = Math.floor((time + offset) / KNOTS.life);
    const born = generation * KNOTS.life - offset;
    const age = time - born;
    const random = (n: number) => hash(slot * 8 + n, generation);
    let chosen = random(0) * totalWeight;
    let k = -1;
    for (let j = 0; j < armWeights.length; j++) {
      chosen -= armWeights[j] as number;
      if (chosen < 0) {
        k = j;
        break;
      }
    }
    const arm = ARMS[Math.max(k, 0)];
    if (!arm) return undefined;
    const along = random(1) * (arm.from - arm.to);
    const radius = radiusAt(arm, arm.from - along);
    if (radius < 2 || armPresence(arm, radius) * 2 < random(2)) return undefined;
    const width = arm.width * 1.5 * (0.8 + radius / 36);
    const across = (random(3) * 0.6 - 0.35) * width;
    const centre = centreBeta(arm, radius);
    // Nebulae kindle only where the gas gathers.
    const birthplace = centre + across / (radius * Math.sin(pitchAt(arm, radius)));
    if (
      gasSite(radius * Math.cos(birthplace), radius * Math.sin(birthplace)) <
      0.3 + random(5) * 0.5
    )
      return undefined;
    const beta =
      centre +
      across / (radius * Math.sin(pitchAt(arm, radius))) +
      (born / PATTERN_PERIOD) * Math.PI * 2 +
      angularSpeed(radius) * age;
    return { radius, beta, age, complex: random(4) < 0.3 };
  };
  const knotCover = (slot: number, time: number): Cover => {
    const knot = knotAt(slot, time);
    if (!knot) return [];
    const [fx, fy] = project(view, knot.radius, knot.beta);
    const { age } = knot;
    const { nebula, cluster } = layout;
    const mark = (place: number, rays?: number) =>
      sprite(
        fx,
        fy,
        entry(LAYER.knot, place),
        rays === undefined ? undefined : entry(LAYER.knot, rays),
      );
    if (age < 1.5) return mark(nebula.first);
    if (age < KNOTS.nebula - 2)
      return knot.complex ? mark(nebula.first + 2, nebula.first) : mark(nebula.first + 1);
    if (age < KNOTS.nebula) return mark(nebula.first);
    if (age < 18)
      return knot.complex ? mark(cluster.first + 2, cluster.first) : mark(cluster.first + 2);
    if (age < 26) return mark(cluster.first + 1);
    return mark(cluster.first);
  };
  const globularCover = (globular: Globular, time: number): Cover => {
    const angle = globular.phase + globular.speed * time;
    const [c, s] = [Math.cos(angle) * globular.radius, Math.sin(angle) * globular.radius];
    const p = [0, 1, 2].map(
      (axis) => c * (globular.u[axis] as number) + s * (globular.w[axis] as number),
    ) as [number, number, number];
    const [fx, fy] = project(view, Math.hypot(p[0], p[1]), Math.atan2(p[1], p[0]), p[2]);
    return sprite(
      fx,
      fy,
      entry(LAYER.globular, layout.globular.first + 1),
      entry(LAYER.globular, layout.globular.first),
    );
  };
  /** A star of the bar twinkling at `tick`, turning with the bar at `time`. */
  const sparkleCover = (sparkle: Sparkle, index: number, tick: number, time: number): Cover => {
    const window = Math.floor((tick + index * 7) / SPARKLES.ticks);
    if (hash(index + 0x51ab, window) >= SPARKLES.chance) return [];
    const bar = BAR.angle + (time / PATTERN_PERIOD) * Math.PI * 2;
    const [c, s] = [Math.cos(bar), Math.sin(bar)];
    const px = sparkle.along * c - sparkle.across * s;
    const py = sparkle.along * s + sparkle.across * c;
    const [fx, fy] = project(view, Math.hypot(px, py), Math.atan2(py, px), sparkle.height);
    const { sparkle: ink } = layout;
    return sparkle.bright
      ? sprite(fx, fy, entry(LAYER.sparkle, ink.first + 1), entry(LAYER.sparkle, ink.first))
      : sprite(fx, fy, entry(LAYER.sparkle, ink.first + 1));
  };
  /** The nucleus at the bar's heart, its spikes reaching out two pixels or
   * four and back, as the quasar's do in Sky. */
  const nucleusAt = (tick: number): Cover => {
    const [fx, fy] = project(view, 0, 0);
    const { nucleus: ink } = layout;
    const cover = sprite(
      fx,
      fy,
      entry(LAYER.fore + 1, ink.first + 3),
      entry(LAYER.fore + 1, ink.first + 2),
    );
    const reach = Math.sin((tick / NUCLEUS_TWINKLE) * Math.PI * 2) > 0.2 ? 3 : 2;
    for (let step = 2; step <= reach; step++)
      for (const [dx, dy] of [
        [step, 0],
        [-step, 0],
        [0, step],
        [0, -step],
      ] as const) {
        const pixel = at(fx + dx, fy + dy);
        if (pixel >= 0) cover.push(pixel, entry(LAYER.fore + 1, ink.first + (step === 2 ? 1 : 0)));
      }
    return cover;
  };
  /** A knot of the nuclear ring at `tick`, lit or not, turning with the bar. */
  const ringKnotAt = (index: number, tick: number, time: number): Cover => {
    const window = Math.floor((tick + index * 11) / RING_KNOTS.ticks);
    const lit = hash(index + 0x77e1, window);
    if (lit >= RING_KNOTS.chance) return [];
    const angle = (index / RING_KNOTS.count) * Math.PI * 2 + (time / PATTERN_PERIOD) * Math.PI * 2;
    const [fx, fy] = project(view, RING_KNOTS.radius, angle);
    const { sparkle: ink } = layout;
    return sprite(fx, fy, entry(LAYER.sparkle, ink.first + (lit < RING_KNOTS.chance / 3 ? 3 : 2)));
  };
  /** Text as a cover, with a dark outline so it reads over the arms. */
  const textCover = (text: string, x: number, y: number, place: number, outline: boolean) => {
    const glyphs = paintText(text, 1, x, y);
    const cover: Cover = [];
    const lit = (gx: number, gy: number) =>
      gx >= 0 && gy >= 0 && gx < glyphs.width && gy < glyphs.height
        ? glyphs.words[gy * glyphs.width + gx] !== 0
        : false;
    for (let gy = -1; gy <= glyphs.height; gy++)
      for (let gx = -1; gx <= glyphs.width; gx++) {
        const pixel = at(x + gx, y + gy);
        if (pixel < 0) continue;
        if (lit(gx, gy)) cover.push(pixel, entry(LAYER.label, place));
        else if (outline && [-1, 0, 1].some((dy) => [-1, 0, 1].some((dx) => lit(gx + dx, gy + dy))))
          cover.push(pixel, entry(LAYER.label, layout.rim.first));
      }
    return cover;
  };
  const sunAt = (time: number) => project(view, SUN_RADIUS, orbitAt(SUN_RADIUS, 0, time));
  const sunCoverAt = (time: number): Cover => {
    const [fx, fy] = sunAt(time);
    const [sx, sy] = [Math.floor(fx), Math.floor(fy)];
    const cover = sprite(
      sx,
      sy,
      entry(LAYER.sun, layout.sun.first + 1),
      entry(LAYER.sun, layout.sun.first),
    );
    for (const [dx, dy] of RIM) {
      const pixel = at(sx + dx, sy + dy);
      if (pixel >= 0) cover.push(pixel, entry(LAYER.sun, layout.rim.first));
    }
    for (const [dx, dy] of RING) {
      const pixel = at(sx + dx, sy + dy);
      if (pixel >= 0) cover.push(pixel, entry(LAYER.sun, layout.ring.first));
    }
    // Its tag to the right, unless that would leave the stage or cover the
    // Galaxy's heart, as it would where the disc is drawn small.
    const tagWidth = paintText(SUN_TAG, 1).width;
    const [right, left] = [sx + 6, sx - 6 - tagWidth];
    const overHeart = (x: number) =>
      Math.hypot(Math.max(x - 1 - view.cx, view.cx - x - tagWidth - 1, 0), sy - view.cy) <
      HEART * view.scale + 4;
    const fits = right + tagWidth < width;
    const tagX = !fits || (overHeart(right) && left > 0) ? left : right;
    return cover.concat(textCover(SUN_TAG, tagX, sy - 2, tagInk, true));
  };

  const compose = (pixel: number) => {
    const under = base[pixel] as number;
    const best = covers.top(pixel, (value) => {
      const layer = value >> 8;
      if (layer > LAYER.satellite) return true;
      return (strength[value & 255] as number) > (strength[under] as number);
    });
    const place = best ? best & 255 : under;
    words[pixel] = place ? (inkWords[place] as number) : 0;
  };

  /** The tick each share of the painting was last painted for. */
  const painted = new Float64Array(REPAINT).fill(Number.NaN);
  let first = true;
  return {
    pixels: { width, height, data },
    sunAt: (tick) => sunAt(galacticTime(tick * tickMs, started)),
    draw(tick) {
      const time = galacticTime(tick * tickMs, started);
      // The painting: each share as of its last repaint, one share a tick as
      // the clock runs, all of them after a jump.
      const { pixels } = geometry;
      for (let share = 0; share < REPAINT; share++) {
        const repaint = tick - ((((tick - share) % REPAINT) + REPAINT) % REPAINT);
        if (repaint === painted[share]) continue;
        painted[share] = repaint;
        paintGalaxy(geometry, layout, galacticTime(repaint * tickMs, started), painting, share);
        for (let i = share; i < geometry.discPixels; i += REPAINT) {
          const pixel = pixels[i] as number;
          if (base[pixel] !== painting[i]) {
            base[pixel] = painting[i] as number;
            covers.dirty.add(pixel);
          }
        }
      }
      stars.forEach((star, index) => {
        const beta = star.beta + (starSpeeds[index] as number) * time;
        const [fx, fy] = project(view, star.radius, beta);
        covers.move(
          starCovers,
          index,
          sprite(fx, fy, entry(LAYER.star, starPlaces[index] as number)),
        );
      });
      for (let slot = 0; slot < KNOTS.slots; slot++)
        covers.move(knotCovers, slot, knotCover(slot, time));
      globulars.forEach((globular, index) => {
        covers.move(globularCovers, index, globularCover(globular, time));
      });
      sparkles.forEach((sparkle, index) => {
        covers.move(sparkleCovers, index, sparkleCover(sparkle, index, tick, time));
      });
      covers.move(nucleusCover, 0, nucleusAt(tick));
      for (let index = 0; index < RING_KNOTS.count; index++)
        covers.move(ringCovers, index, ringKnotAt(index, tick, time));
      covers.move(sunCover, 0, sunCoverAt(time));
      const lines = compact
        ? []
        : captionLines(
            galacticLabel(time),
            Math.min(width, Math.floor(titleRowEnd / PIXEL)),
            width,
          );
      covers.move(
        labelCover,
        0,
        lines.flatMap((line) => textCover(line.text, line.x, line.y, layout.label.first, false)),
      );

      if (first) {
        first = false;
        covers.dirty.clear();
        for (let pixel = 0; pixel < width * height; pixel++) compose(pixel);
        return [{ x: 0, y: 0, width, height }];
      }
      return covers.flush(compose);
    },
  };
}
