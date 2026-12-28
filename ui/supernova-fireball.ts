import { smooth } from "./scene-noise.ts";
import type { Steps } from "./steps.ts";
import { onPaper } from "./supernova-ball.ts";
import type { Moment } from "./supernova-day.ts";
import { slope, turned3, turnedValue3 } from "./supernova-noise.ts";
import {
  BLUE,
  EMBER,
  GOLD,
  KINDS,
  type Lens,
  type Level,
  type Light,
  SEA,
} from "./supernova-sheet.ts";

/** How far the blast may reach beyond its mean edge, in its radii: half the box. */
const REACH = 1.6;
/** Its clumps, large to small. */
const CLUMPS = 4;
/** How far a step goes along a line of sight through its gas, and the least outside it, in its
 * radii; and how far past the middle anything is still seen. */
const STEP = 0.05;
const LEAST = 0.045;
const BEHIND = -0.75;
/** How soon its gas can no longer be seen through, and how deep its skin is. */
const THICK = 24;
const SKIN = 0.16;
/** How gradually it begins. */
const SOFT = 0.17;
/** Where the light broke through first, seen from the eye, and so where it is brightest. */
const BRIGHT = [-0.52, -0.62, 0.59] as const;

/** How much farther than its mean edge the gas at each place reaches, and how deep the place
 * lies in a crease between clumps. */
export interface Fireball {
  /** They are known in a box of so many places a side. */
  side: number;
  bulges: Float32Array;
  creases: Float32Array;
}

export function* fireballInSteps(side: number): Steps<Fireball> {
  const layer = side * side;
  const bulges = new Float32Array(layer * side);
  const creases = new Float32Array(layer * side);
  const at = (k: number) => ((k + 0.5) / side) * 2 * REACH - REACH;
  for (let i = 0; i < side * side * side; i++) {
    if (i % (side * 4) === 0) yield;
    const [x, y, z] = [at(i % side), at(Math.floor(i / side) % side), at(Math.floor(i / layer))];
    const r = Math.sqrt(x * x + y * y + z * z);
    if (r > REACH) continue;
    const lobes = turnedValue3(x * 0.9, y * 0.9, z * 0.9, 3);
    turned3(x * 1.7, y * 1.7, z * 1.7, 5);
    // The blast has drawn its clumps out a little.
    const long = (r + 0.15) ** -0.35;
    const bx = (x + 0.3 * (slope[0] as number)) * long;
    const by = (y + 0.3 * (slope[1] as number)) * long;
    const bz = (z + 0.3 * (slope[2] as number)) * long;
    // Round clumps with creases between them, on every scale.
    let clumps = 0;
    let crease = 0;
    let size = 1;
    for (let k = 0; k < CLUMPS; k++) {
      const often = 1.9 * 2.1 ** k;
      const own = Math.abs(turnedValue3(bx * often, by * often, bz * often, 6 + k));
      clumps += size * (Math.min(0.4, own) - 0.16);
      crease += (0.4 + 0.6 * size) * smooth(0.11, 0.01, own);
      size *= 0.58;
    }
    bulges[i] = 0.75 * lobes + 0.95 * clumps;
    creases[i] = crease;
  }
  return { side, bulges, creases };
}

/** Looks up what is between eight places of the box: `i` is the first, and `fx`, `fy` and `fz`
 * how far it is on from there. */
function pick(
  from: Float32Array,
  side: number,
  i: number,
  fx: number,
  fy: number,
  fz: number,
): number {
  const j = i + side;
  const k = i + side * side;
  const l = k + side;
  const gx = 1 - fx;
  return (
    (((from[i] as number) * gx + (from[i + 1] as number) * fx) * (1 - fy) +
      ((from[j] as number) * gx + (from[j + 1] as number) * fx) * fy) *
      (1 - fz) +
    (((from[k] as number) * gx + (from[k + 1] as number) * fx) * (1 - fy) +
      ((from[l] as number) * gx + (from[l + 1] as number) * fx) * fy) *
      fz
  );
}

/** Lays the blast on rows `from` to `to`: gas thrown out unevenly, seen from outside. */
export function shineFireball(
  { side, bulges, creases }: Fireball,
  from: number,
  to: number,
  { torn, solid, hour }: Moment,
  lens: Lens,
  radius: number,
  isPaper: boolean,
  { width, levels }: Light,
) {
  const { wide, light } = levels[0] as Level;
  const reach = radius * REACH;
  const top = Math.max(from, Math.floor(lens.y - reach));
  const foot = Math.min(to, Math.ceil(lens.y + reach));
  const left = Math.max(0, Math.floor(lens.x - reach));
  const right = Math.min(width, Math.ceil(lens.x + reach));
  const [ct, st] = [Math.cos(lens.turn), Math.sin(lens.turn)];
  const [cl, sl] = [Math.cos(lens.tilt), Math.sin(lens.tilt)];
  const uneven = 0.25 + 0.75 * torn;
  // It cools from outside, and comes apart along its creases.
  const cools = smooth(9.4, 11.3, hour);
  const thick = THICK * torn * Math.min(1, solid * 2);
  // As it thins, we see ever deeper into it.
  const sinks = 0.85 * (1 - solid);
  const layer = side * side;
  const scale = side / (2 * REACH);
  const inmost = side - 1.001;
  const glow = torn * solid * (0.75 - 0.4 * cools);
  for (let y = top; y < foot; y++)
    for (let x = left; x < right; x++) {
      const px = (x + 0.5 - lens.x) / radius;
      const py = (y + 0.5 - lens.y) / radius;
      const flat = px * px + py * py;
      if (flat >= REACH * REACH) continue;
      let z = Math.sqrt(REACH * REACH - flat);
      let clear = 1;
      let haze = 0;
      let red = 0;
      let gold = 0;
      while (z > BEHIND && clear > 0.03) {
        const r = Math.sqrt(flat + z * z);
        const deep = z * cl - py * sl;
        const bx = Math.min(inmost, Math.max(0, (px * ct - deep * st + REACH) * scale - 0.5));
        const by = Math.min(inmost, Math.max(0, (py * cl + z * sl + REACH) * scale - 0.5));
        const bz = Math.min(inmost, Math.max(0, (deep * ct + px * st + REACH) * scale - 0.5));
        const [xi, yi, zi] = [bx | 0, by | 0, bz | 0];
        const i = zi * layer + yi * side + xi;
        const [fx, fy, fz] = [bx - xi, by - yi, bz - zi];
        const depth = 1 + uneven * pick(bulges, side, i, fx, fy, fz) - r - sinks;
        if (depth <= 0) {
          const step = Math.max(LEAST, -0.5 * depth);
          haze += step * Math.exp(11 * depth);
          z -= step;
          continue;
        }
        const clot = Math.min(1, 0.9 * pick(creases, side, i, fx, fy, fz));
        const lit = (px * BRIGHT[0] + py * BRIGHT[1] + z * BRIGHT[2]) / r;
        const faces = 0.22 + 0.78 * smooth(-0.5, 0.8, lit);
        // Its skin has cooled and its depths have not, but for the clots in them.
        const heat = faces * (1 - 0.95 * clot) * (0.35 + 0.8 * smooth(0, SKIN, depth));
        const hides = clear * (1 - Math.exp(-thick * STEP * Math.min(1, depth / SOFT)));
        red += hides * (0.07 + 1.25 * heat);
        gold += hides * (6 - 3.4 * cools) * Math.max(0, heat - 0.4 - 0.08 * cools) ** 1.3;
        clear -= hides;
        z -= STEP;
      }
      const o = (y * wide + x) * KINDS;
      if (isPaper) [red, gold] = onPaper(1 - clear, red, gold);
      const near = Math.min(0.5, glow * 1.6 * haze) * clear;
      light[o + EMBER] = (light[o + EMBER] as number) * clear + red + near;
      light[o + GOLD] = (light[o + GOLD] as number) * clear + gold + near * near;
      light[o + SEA] = (light[o + SEA] as number) * clear;
      light[o + BLUE] = (light[o + BLUE] as number) * clear;
    }
}
