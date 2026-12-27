import type { Eye } from "./cosmicweb-eye.ts";
import { GRID, PARCELS, SIZE } from "./cosmicweb-gravity.ts";
import { wavesOf } from "./cosmicweb-waves.ts";
import type { Steps } from "./steps.ts";

/** How far the patches that clear together reach, in cells, and how readily they do. */
const PATCHES = [
  [1.4, 0.86],
  [2.4, 0.96],
  [3.5, 1.03],
  [5.5, 1.2],
] as const;
/** What tears at their edges, between so fine and so coarse, in cells, and how much: bays
 * and tongues first, then shreds. */
const TEARS = [
  [2, 6, 0.6],
  [0.9, 2.2, 0.3],
] as const;
/** Where light gets out first is chance too, so the tears are those of a place so many slabs
 * away: the clearing's own matter would only give back its own outline. */
const ELSEWHERE = 50;

/** For each place of the cube, how much of space is clear of fog by the time it is, 0 to 1.
 * Where most matter gathers the first stars light first and clear the fog about them. */
export function* clearingsOf(dense: Float32Array): Steps<Float32Array> {
  const waves = wavesOf(GRID);
  const all = waves.empty();
  yield* waves.toWaves(dense, all);
  /** The field with each wave made `of` as strong, by its number a cell squared, in units of
   * its usual height. */
  function* smoothed(of: (kk: number) => number): Steps<Float32Array> {
    const some = waves.empty();
    const unit = (2 * Math.PI) / GRID;
    for (let z = 0, i = 0; z < GRID; z++) {
      for (let y = 0; y < GRID; y++)
        for (let x = 0; x < waves.half; x++, i++) {
          const far = (k: number) => (k > GRID / 2 ? k - GRID : k);
          const much = of((x * x + far(y) ** 2 + far(z) ** 2) * unit * unit);
          some.re[i] = (all.re[i] as number) * much;
          some.im[i] = (all.im[i] as number) * much;
        }
      if (z % 8 === 0) yield;
    }
    const field = new Float32Array(PARCELS);
    yield* waves.toField(some, field);
    let sum = 0;
    for (let i = 0; i < PARCELS; i++) sum += (field[i] as number) ** 2;
    const usual = Math.sqrt(sum / PARCELS);
    yield;
    return field.map((value) => value / usual);
  }
  const round = (reach: number) => (kk: number) => Math.exp((-kk * reach * reach) / 2);
  // A patch clears once it holds enough stars, whatever its size (Furlanetto, Zaldarriaga and
  // Hernquist 2004), so the first few are great and small at once.
  const height = new Float32Array(PARCELS).fill(Number.NEGATIVE_INFINITY);
  for (const [reach, weight] of PATCHES) {
    const field = yield* smoothed(round(reach));
    for (let i = 0; i < PARCELS; i++)
      height[i] = Math.max(height[i] as number, (field[i] as number) * weight);
    yield;
  }
  for (const [fine, coarse, much] of TEARS) {
    const field = yield* smoothed((kk) => round(fine)(kk) - round(coarse)(kk));
    for (let i = 0; i < PARCELS; i++)
      height[i] =
        (height[i] as number) + (field[(i + ELSEWHERE * GRID ** 2) % PARCELS] as number) * much;
    yield;
  }
  // Each place's rank among all, by counting.
  const [bins, span] = [4096, 8];
  const counts = new Uint32Array(bins + 1);
  const binOf = new Uint16Array(PARCELS);
  for (let i = 0; i < PARCELS; i++) {
    const past = Math.floor(((span - (height[i] as number)) / (2 * span)) * bins);
    const bin = Math.min(bins - 1, Math.max(0, past));
    binOf[i] = bin;
    counts[bin + 1] = (counts[bin + 1] as number) + 1;
    if (i % 65536 === 0) yield;
  }
  for (let k = 1; k <= bins; k++) counts[k] = (counts[k] as number) + (counts[k - 1] as number);
  yield;
  for (let i = 0; i < PARCELS; i++) {
    height[i] = (counts[binOf[i] as number] as number) / PARCELS;
    if (i % 65536 === 0) yield;
  }
  return height;
}

/** How wide the fog's edge is, and the light about it, in shares of space. */
const [SOFT, LIT] = [0.03, 0.045] as const;
/** The sum of how foggy it is, from clear, up to so far past the edge. */
const fogTo = (past: number) =>
  past <= -SOFT ? 0 : past >= SOFT ? past : (past + SOFT) ** 2 / (4 * SOFT);
/** The sum of how strongly the edge shines, where starlight eats into the fog. */
const edgeTo = (past: number) => {
  const t = Math.min(1, Math.max(0, (past + LIT) / (2 * LIT)));
  return t * t * (3 - 2 * t) * LIT;
};
/** Pixels to a side of what is worked out once for the fog. */
const COARSE = 3;
/** How far apart the fog is looked at along the eye's way, in a fine picture and a rough
 * one, from where and how far. */
const [FINE, ROUGH, FIRST, REACH] = [2.2, 4.4, 3, 88] as const;
/** The depths at which what the fog lets through is kept. */
const KNOTS = [8, 18, 38] as const;

export interface Fog {
  /** Works out the fog an eye sees when `cleared` of space is clear of it. */
  march(eye: Eye, cleared: number, rough: boolean): Steps<void>;
  /** Its own glow and that of the edges where starlight eats into it, at a pixel. */
  warm: Float32Array;
  /** The light of the clear gas between. */
  cool: Float32Array;
  /** How much light it lets by from a depth, at a pixel. */
  through(x: number, y: number, depth: number): number;
}

export function fogOf(width: number, height: number, clears: Float32Array): Fog {
  const across = Math.ceil(width / COARSE) + 2;
  const down = Math.ceil(height / COARSE) + 2;
  const glows = new Float32Array(across * down);
  const clear = new Float32Array(across * down);
  const thick = new Float32Array(across * down * KNOTS.length);
  const warm = new Float32Array(width * height);
  const cool = new Float32Array(width * height);
  const mask = GRID - 1;
  const at = (x: number, y: number, z: number) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const z0 = Math.floor(z);
    const fx = x - x0;
    const fy = y - y0;
    const fz = z - z0;
    const a = x0 & mask;
    const b = (x0 + 1) & mask;
    const c = (y0 & mask) * GRID;
    const d = ((y0 + 1) & mask) * GRID;
    const e = (z0 & mask) * GRID * GRID;
    const f = ((z0 + 1) & mask) * GRID * GRID;
    const near =
      ((clears[e + c + a] as number) * (1 - fx) + (clears[e + c + b] as number) * fx) * (1 - fy) +
      ((clears[e + d + a] as number) * (1 - fx) + (clears[e + d + b] as number) * fx) * fy;
    const back =
      ((clears[f + c + a] as number) * (1 - fx) + (clears[f + c + b] as number) * fx) * (1 - fy) +
      ((clears[f + d + a] as number) * (1 - fx) + (clears[f + d + b] as number) * fx) * fy;
    return near * (1 - fz) + back * fz;
  };
  return {
    warm,
    cool,
    *march(eye, cleared, rough) {
      const step = rough ? ROUGH : FINE;
      const steps = REACH / step;
      const { place, right, up, ahead, focal, middle } = eye;
      const cell = GRID / SIZE;
      for (let j = 0; j < down; j++) {
        for (let i = 0; i < across; i++) {
          const sx = ((i - 0.5) * COARSE - middle[0]) / focal;
          const sy = -((j - 0.5) * COARSE - middle[1]) / focal;
          const [wx, wy, wz] = [0, 1, 2].map(
            (k) =>
              ((ahead[k] as number) + (right[k] as number) * sx + (up[k] as number) * sy) * cell,
          ) as [number, number, number];
          const o = j * across + i;
          let lets = 1;
          let own = 0;
          let blue = 0;
          let knot = 0;
          let tau = 0;
          let past = 0;
          for (let s = 0; s <= steps; s++) {
            const far = FIRST + s * step;
            while (knot < KNOTS.length - 1 && far > (KNOTS[knot] as number)) {
              thick[o * KNOTS.length + knot] = tau;
              knot++;
            }
            const when = at(
              (place[0] as number) * cell - 0.5 + wx * far,
              (place[1] as number) * cell - 0.5 + wy * far,
              (place[2] as number) * cell - 0.5 + wz * far,
            );
            const before = past;
            past = when - cleared;
            if (s === 0) continue;
            // Between two places the fog's edge is met exactly, or it would show as rings.
            const over = Math.abs(past - before) < 1e-4 ? before + 1e-4 : past;
            const run = over - before;
            const foggy = (fogTo(over) - fogTo(before)) / run;
            const edge = (edgeTo(over) - edgeTo(before)) / run;
            const crowd = (1 - when) ** 3;
            const lost = 1 - Math.exp(-step * foggy * (0.012 + 0.06 * crowd));
            own +=
              lets * (lost * (0.07 + 0.2 * crowd) + step * edge * (0.012 + 0.018 * crowd * crowd));
            blue += lets * step * (1 - foggy) * 0.012 * Math.exp(-when / 0.035);
            tau -= Math.log(1 - lost);
            lets *= 1 - lost;
          }
          thick[o * KNOTS.length + KNOTS.length - 1] = tau;
          glows[o] = own;
          clear[o] = blue;
        }
        yield;
      }
      for (let y = 0; y < height; y++) {
        const fy = (y + 0.5) / COARSE + 0.5;
        const j = Math.floor(fy);
        const v = fy - j;
        for (let x = 0; x < width; x++) {
          const fx = (x + 0.5) / COARSE + 0.5;
          const i = Math.floor(fx);
          const u = fx - i;
          const o = j * across + i;
          const mixed = (of: Float32Array) =>
            ((of[o] as number) * (1 - u) + (of[o + 1] as number) * u) * (1 - v) +
            ((of[o + across] as number) * (1 - u) + (of[o + across + 1] as number) * u) * v;
          warm[y * width + x] = mixed(glows);
          cool[y * width + x] = mixed(clear);
        }
        if (y % 32 === 0) yield;
      }
    },
    through(x, y, depth) {
      const o =
        (Math.floor(y / COARSE + 0.5) * across + Math.floor(x / COARSE + 0.5)) * KNOTS.length;
      const [a, b, c] = [thick[o] as number, thick[o + 1] as number, thick[o + 2] as number];
      const tau =
        depth < KNOTS[0]
          ? (a * depth) / KNOTS[0]
          : depth < KNOTS[1]
            ? a + ((b - a) * (depth - KNOTS[0])) / (KNOTS[1] - KNOTS[0])
            : b + (c - b) * Math.min(1, (depth - KNOTS[1]) / 60);
      return Math.exp(-tau);
    },
  };
}
