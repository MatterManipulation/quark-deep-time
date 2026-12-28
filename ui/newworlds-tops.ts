import { pixelArt } from "@matter/ui";
import { ruffled } from "./newworlds-disc.ts";
import type { Eye } from "./newworlds-view.ts";
import { smooth } from "./scene-noise.ts";
import { type Kept, keep, type Steps } from "./steps.ts";

/** The gas just beneath us: low cloud tops, rounded as they well up, and where they part,
 * the dust that has settled far below. They are a surface, for a map of how thick the disc
 * is has no round forms in it, and seen from close above only shows streaks. */

const TILE = 512;
const MASK = TILE - 1;
/** What the tile holds at a place: how high the cloud stands, how much of the star's light
 * gets there, how squarely that falls, and how open to the sky it is. */
const HOLDS = 4;
/** How far a tile reaches outward and round, in outer radii of the disc. */
const SPAN = { out: 0.46, round: 0.74 } as const;
/** How much finer the same forms are laid over themselves, and how strongly. */
const FINER = { by: 5, much: 0.2 } as const;
/** Between which heights the tops lie. */
const LOWEST = 0.05;
const HIGHEST = 0.125;
const STEPS = 15;
/** The most of its height at which the cloud parts. */
const PARTS = 0.55;
/** How steeply the star's light comes down on them, in heights of the tile for its width. */
const SLANTS = 3.6;
/** How far they drift round in a tick, in places of the tile. */
const DRIFTS = 9e-4;
/** What a sight finds: light, how warm, how much still shows, and how far these tops stand
 * in for the disc beyond them. */
export const FINDS = 4;

/** Heaps of rounded heads, smaller ones riding on larger. */
function* heaped(): Steps<Float32Array> {
  const next = pixelArt.seeded(2718);
  const high = new Float32Array(TILE * TILE);
  for (const [cells, much] of [
    [4, 1],
    [9, 0.4],
    [21, 0.16],
    [47, 0.07],
    [103, 0.03],
  ] as const) {
    const heads = Array.from({ length: cells * cells }, () => ({
      x: next(),
      y: next(),
      wide: 0.55 + 0.65 * next(),
      tall: 0.35 + 0.65 * next(),
    }));
    const each = TILE / cells;
    for (let y = 0; y < TILE; y++) {
      if (y % 8 === 0) yield;
      for (let x = 0; x < TILE; x++) {
        const at = y * TILE + x;
        const under = high[at] as number;
        // Each layer is pushed about by the one below, or its heads would all be round.
        const gx = x / each + under * 0.35;
        const gy = y / each - under * 0.25;
        const [xi, yi] = [Math.floor(gx), Math.floor(gy)];
        let [most, second] = [0, 0];
        for (let j = -1; j <= 1; j++)
          for (let i = -1; i <= 1; i++) {
            const cy = (((yi + j) % cells) + cells) % cells;
            const cx = (((xi + i) % cells) + cells) % cells;
            const { x: hx, y: hy, wide, tall } = heads[cy * cells + cx] as (typeof heads)[number];
            const far = ((xi + i + hx - gx) ** 2 + (yi + j + hy - gy) ** 2) / (wide * wide);
            if (far >= 1) continue;
            const own = tall * Math.sqrt(1 - far);
            if (own > most) [most, second] = [own, most];
            else if (own > second) second = own;
          }
        high[at] = under + much * (0.85 * most + 0.15 * second) * (cells === 4 ? 1 : 0.35 + under);
      }
    }
  }
  return high;
}

/** The same with its light worked out: the star's comes along the tile, from its first
 * column on. */
export const tops: Kept<Float32Array> = keep(function* () {
  const high = yield* heaped();
  let most = 0;
  for (const value of high) most = Math.max(most, value);
  const out = new Float32Array(TILE * TILE * HOLDS);
  yield;
  const lowers = SLANTS / TILE;
  const near = 14;
  for (let y = 0; y < TILE; y++) {
    if (y % 8 === 0) yield;
    let shadow = 0;
    // Twice along, so that what stands at the end throws its shadow over the start.
    for (let k = 0; k < TILE * 2; k++) {
      const x = k & MASK;
      const own = (high[y * TILE + x] as number) / most;
      shadow = Math.max(shadow - lowers, own);
      if (k < TILE) continue;
      const of = (dx: number, dy: number) =>
        (high[((y + dy) & MASK) * TILE + ((x + dx) & MASK)] as number) / most;
      const about =
        (of(near, 0) + of(-near, 0) + of(0, near) + of(0, -near) + of(5, 5) + of(-5, -5)) / 6;
      const at = (y * TILE + x) * HOLDS;
      out[at] = own;
      out[at + 1] = smooth(0.22, 0, shadow - own);
      out[at + 2] = (of(3, 0) - of(-3, 0)) * 11;
      out[at + 3] = Math.max(0, Math.min(1, 0.5 + (own - about) * 4.5));
    }
  }
  return out;
});

const read = (tile: Float32Array, x: number, y: number, what: number) => {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const x0 = (xi & MASK) * HOLDS + what;
  const x1 = ((xi + 1) & MASK) * HOLDS + what;
  const r0 = (yi & MASK) * TILE * HOLDS;
  const r1 = ((yi + 1) & MASK) * TILE * HOLDS;
  const a = tile[r0 + x0] as number;
  const b = tile[r1 + x0] as number;
  const top = a + ((tile[r0 + x1] as number) - a) * fx;
  return top + (b + ((tile[r1 + x1] as number) - b) * fx - top) * fy;
};
const plain = (tile: Float32Array, x: number, y: number) => {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const r0 = (yi & MASK) * TILE;
  const r1 = ((yi + 1) & MASK) * TILE;
  const a = tile[r0 + (xi & MASK)] as number;
  const b = tile[r1 + (xi & MASK)] as number;
  const top = a + ((tile[r0 + ((xi + 1) & MASK)] as number) - a) * fx;
  return top + (b + ((tile[r1 + ((xi + 1) & MASK)] as number) - b) * fx - top) * fy;
};

export interface Beneath {
  /** How far the tops have parted, 0 to 1. */
  parted: number;
  /** How much of the settled dust is still there, 0 to 1. */
  settles: number;
  /** How much of the cloud's light is taken in: on paper, its shade needs more to tell. */
  bright: number;
  tick: number;
}

/** Follows the sights of rows `from` to `to` that look down on the gas beneath us, and
 * leaves what they find in `into`: those that `due` has for this `pass`. */
export function topsRows(
  eye: Eye,
  { parted, settles, bright, tick }: Beneath,
  due: Uint8Array,
  pass: number,
  cell: number,
  across: number,
  from: number,
  to: number,
  into: Float32Array,
) {
  const tile = tops.get();
  const grains = ruffled.get();
  const { on, right, up, lens } = eye;
  const [ex, ez] = [eye.from.x, eye.from.z];
  const drift = (tick * DRIFTS) % TILE;
  /** The dust streams by many times faster, its finest lanes the most. */
  const streams = [0.75, 2.5, 5, 10].map((by) => (tick * DRIFTS * by) % TILE) as [
    number,
    number,
    number,
    number,
  ];
  const perOut = TILE / SPAN.out;
  const perRound = TILE / SPAN.round;
  // Below this the cloud has gone. Past `PARTS` it only thins, its broadest heads last: were
  // it cut any higher, narrow crests would be left, and glitter.
  const gone = 0.28 + 0.36 * parted + 0.4 * (1 - settles);
  const level = Math.min(PARTS, gone);
  const thins = gone - level;
  // As it thins we stand lower, and see the finer forms so aslant that they would be crumbs.
  const calm = Math.max(0, 1 - 9 * thins);
  const tall = (HIGHEST - LOWEST) / (1 - level * 0.6);
  for (let row = from; row < to; row++)
    for (let column = 0; column < across; column++) {
      if (due[row * across + column] !== pass) continue;
      const put = (row * across + column) * FINDS;
      into[put + 3] = 0;
      const px = (column + 0.5) * cell - eye.star.x;
      const py = eye.star.y - (row + 0.5) * cell;
      const x0 = on[0] * lens + right[0] * px + up[0] * py;
      const y0 = on[1] * lens + right[1] * px + up[1] * py;
      const z0 = on[2] * lens + right[2] * px + up[2] * py;
      const by = 1 / Math.sqrt(x0 * x0 + y0 * y0 + z0 * z0);
      const dz = z0 * by;
      if (dz > -0.05) continue;
      const [dx, dy] = [x0 * by, y0 * by];
      const meets = (ez - 0.1) / -dz;
      if (meets > 0.46) continue;
      // Where the sight is among the tops, in places of the tile: straight enough from the
      // highest to the lowest.
      const place = (z: number): readonly [number, number, number] => {
        const s = (ez - z) / -dz;
        const [x, y] = [ex + dx * s, dy * s];
        return [Math.sqrt(x * x + y * y), Math.atan2(y, x), s];
      };
      const [outA, turnA] = place(HIGHEST + 0.012);
      const [outB, turnB] = place(LOWEST);
      const [uA, uB] = [outA * perOut, outB * perOut];
      const [vA, vB] = [turnA * perRound * 0.75 - drift, turnB * perRound * 0.75 - drift];
      const [zA, deep] = [HIGHEST + 0.012, HIGHEST + 0.012 - LOWEST];
      // Far off the finer forms would only be crinkles.
      const finely = smooth(0.4, 0.22, meets) * calm;
      const heightAt = (t: number) => {
        const [u, v] = [uA + (uB - uA) * t, vA + (vB - vA) * t];
        const broad = read(tile, u, v, 0);
        const fine = read(tile, u * FINER.by + 40, v * FINER.by + 90, 0);
        return broad + FINER.much * finely * (fine - 0.4) * (0.4 + broad);
      };
      const above = (t: number, high: number) =>
        zA - deep * t - LOWEST - tall * Math.max(0, high - level);
      let t = 0;
      let high = heightAt(0);
      let off = above(0, high);
      let met = off <= 0;
      for (let step = 1; step <= STEPS && !met; step++) {
        const t2 = step / STEPS;
        const high2 = heightAt(t2);
        const off2 = above(t2, high2);
        if (off2 <= 0) {
          // It meets the cloud within this step: where, by how fast it was nearing it.
          t += (t2 - t) * (off / (off - off2));
          high = heightAt(t);
          met = true;
        } else [t, high, off] = [t2, high2, off2];
      }
      const ragged = 0.34 + 0.09 * (read(tile, uB, vB, 0) - 0.4);
      const stands = smooth(ragged + 0.05, ragged - 0.05, meets);
      if (stands <= 0) continue;
      let light = 0;
      let warm = 0;
      let left = 1;
      const thick = Math.max(0, high - level);
      let covers = met ? smooth(0, 0.13, thick) : 0;
      if (thins > 0 && covers > 0) {
        const broad = read(tile, uA + (uB - uA) * t, vA + (vB - vA) * t, 0);
        covers *= smooth(PARTS + 1.7 * thins - 0.3, PARTS + 1.7 * thins, broad + 0.15);
      }
      if (covers > 0) {
        const [u, v] = [uA + (uB - uA) * t, vA + (vB - vA) * t];
        const [u2, v2] = [u * FINER.by + 40, v * FINER.by + 90];
        const part = 0.3 + 0.7 * finely;
        const lit = read(tile, u, v, 1) * (1 - 0.65 * part * (1 - read(tile, u2, v2, 1)));
        // The side that rises away from the star faces it.
        const slope = read(tile, u, v, 2) + 0.6 * part * read(tile, u2, v2, 2);
        const open = read(tile, u, v, 3) * (0.95 + 1.1 * part * (read(tile, u2, v2, 3) - 0.5));
        // And the grain of the cloud itself.
        const grain = 1 + 0.9 * finely * (read(tile, u * 19 + 9, v * 19 + 50, 3) - 0.5);
        const sun = 1.75 * lit * smooth(-0.5, 1.25, slope) ** 1.7;
        // Thin edges let light through.
        const glows = 0.1 * smooth(0.3, 0.04, thick);
        const sky = 0.04 + 0.6 * open * grain * smooth(-1.5, 1, slope) + glows;
        light = covers * bright * (sun + sky);
        warm = covers * bright * (sun * 0.57 + sky * 0.2);
        left = 1 - covers;
      }
      if (left > 0.01 && settles > 0) {
        const [out, turn, far] = place(0);
        const [u, v] = [out * TILE, turn * TILE];
        // Lanes drawn out by the turning, fine as grain, each going at its own pace.
        const lanes =
          0.3 * plain(grains, u * 2.1 + v * 0.1, v * 0.22 - streams[0]) +
          0.55 * plain(grains, u * 6.5 + v * 0.35, v * 0.6 - streams[1] + 80) +
          0.6 * plain(grains, u * 15 + v * 0.9, v * 1.7 - streams[2] + 200) +
          0.5 * plain(grains, u * 31 + v * 1.9, v * 5 - streams[3] + 300);
        const own =
          settles * (0.025 + 0.24 * smooth(-1, 2.1, lanes) ** 1.7) * smooth(0.1, 0.4, far + 0.2);
        light += left * own;
        warm += left * own * (0.2 + 0.1 * smooth(0.2, 1.6, lanes));
        left *= 1 - settles;
      }
      into[put] = light;
      into[put + 1] = warm;
      into[put + 2] = left;
      into[put + 3] = stands;
    }
}
