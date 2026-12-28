import { ROUND } from "./island-story.ts";
import type { Eye } from "./island-view.ts";

/** The trains of swell and wind waves: how long each is in kilometres, how it heads, in
 * degrees right of straight away from the eye, and how steep it is. The small ones run far
 * aslant: seen from so low, any others would draw level lines. */
export const TRAINS = (
  [
    [0.62, 24, 0.07],
    [0.285, 11, 0.2],
    [0.17, -27, 0.13],
    [0.094, 48, 0.09],
    [0.061, -56, 0.09],
    [0.037, 66, 0.08],
    [0.024, -38, 0.07],
  ] as const
).map(([long, heads, steep]) => {
  const turn = (heads * Math.PI) / 180;
  const by = (2 * Math.PI) / long;
  const round = (2 * Math.PI) / ROUND;
  const kz = Math.max(1, Math.round((by * Math.cos(turn)) / round)) * round;
  // In deep water long waves outrun short ones: this is how fast each turns, a second.
  const pace = Math.sqrt((9.81 * by) / 1000);
  return { kx: by * Math.sin(turn), kz, dx: Math.sin(turn), dz: Math.cos(turn), steep, by, pace };
});
/** The longest of them are seen to roll by; the rest only ride on them. */
export const ROLLING = 3;
const ROLLERS = TRAINS.slice(0, ROLLING);
type Roller = (typeof TRAINS)[number];

const WAVE = 1024;
const TURN = 2 * Math.PI;
/** A wave's height along it: crests are narrow and troughs wide. */
const [CREST, TROUGH] = [1.2, -0.8];
const HEIGHTS = Float32Array.from(
  { length: WAVE },
  (_, n) => (CREST - TROUGH) * ((1 + Math.sin((n / WAVE) * TURN)) / 2) ** 1.8 + TROUGH,
);
/** Its slope there, for a wave as steep as 1. */
const SLOPES = HEIGHTS.map(
  (_, n) =>
    (((HEIGHTS[(n + 1) % WAVE] as number) - (HEIGHTS[(n + WAVE - 1) % WAVE] as number)) * WAVE) /
    (2 * TURN),
);
export const slopeAt = (phase: number) => SLOPES[(phase * (WAVE / TURN)) & (WAVE - 1)] as number;
/** How far each rolling train has come at `seconds`, in parts of a `WAVE`. */
export const comeBy = (seconds: number) =>
  ROLLERS.map(({ pace }) => (((pace * seconds) / TURN) % 1) * WAVE);

/** How many looks it takes to find where the eye's way meets the swell. */
const LOOKS = 6;
/** Where the eye's way to a place on level water first meets the swell: how high over it, beside
 * the eye's own height. Each of the three trains is given by its turn there, how high it stands
 * beside the eye's height, and how fast it turns along that way: this runs for every pixel that
 * rolls, so they are numbers and not lists. */
function meets(
  turnA: number,
  turnB: number,
  turnC: number,
  riseA: number,
  riseB: number,
  riseC: number,
  rateA: number,
  rateB: number,
  rateC: number,
): number {
  const most = riseA + riseB + riseC;
  const step = (most * (CREST - TROUGH)) / LOOKS;
  let q = most * CREST;
  let over = 0;
  for (let look = 0; look <= LOOKS; look++) {
    const under =
      riseA * (HEIGHTS[(turnA - rateA * q) & (WAVE - 1)] as number) +
      riseB * (HEIGHTS[(turnB - rateB * q) & (WAVE - 1)] as number) +
      riseC * (HEIGHTS[(turnC - rateC * q) & (WAVE - 1)] as number) -
      q;
    // Between the last look and this one the water came up to the eye's way.
    if (under >= 0) return look > 0 ? q + (step * under) / (under - over) : q;
    over = under;
    q -= step;
  }
  return q;
}
/** How high the water is there on its swell, 0 in a trough and 1 on a crest. */
const highAt = (q: number, most: number) =>
  most > 0 ? (q / most - TROUGH) / (CREST - TROUGH) : 0.4;
type Three = [number, number, number];

/** How the swell stands at a place: how it tilts the water right and away, and how high the
 * water is on it, 0–1. */
export interface Stand {
  x: number;
  z: number;
  high: number;
}
const stand: Stand = { x: 0, z: 0, high: 0 };
/** Looks at the swell from `eye` at level water `z` away and `across` it, as a slope: `turns`
 * and `steeps` are the rolling trains' there, and `come` how far they have come. It answers
 * with the one record. */
export function standing(
  { up }: Eye,
  z: number,
  across: number,
  turns: Float64Array,
  steeps: Float64Array,
  come: readonly number[],
): Stand {
  const [a, b, c] = ROLLERS as unknown as readonly [Roller, Roller, Roller];
  const [steepA, steepB, steepC] = [steeps[0] as number, steeps[1] as number, steeps[2] as number];
  const turnA = ((turns[0] as number) / TURN) * WAVE - (come[0] as number);
  const turnB = ((turns[1] as number) / TURN) * WAVE - (come[1] as number);
  const turnC = ((turns[2] as number) / TURN) * WAVE - (come[2] as number);
  const [riseA, riseB, riseC] = [steepA / a.by / up, steepB / b.by / up, steepC / c.by / up];
  const rateA = ((z * (a.kz + a.kx * across)) / TURN) * WAVE;
  const rateB = ((z * (b.kz + b.kx * across)) / TURN) * WAVE;
  const rateC = ((z * (c.kz + c.kx * across)) / TURN) * WAVE;
  const q = meets(turnA, turnB, turnC, riseA, riseB, riseC, rateA, rateB, rateC);
  const slopeA = steepA * (SLOPES[(turnA - rateA * q) & (WAVE - 1)] as number);
  const slopeB = steepB * (SLOPES[(turnB - rateB * q) & (WAVE - 1)] as number);
  const slopeC = steepC * (SLOPES[(turnC - rateC * q) & (WAVE - 1)] as number);
  stand.x = slopeA * a.dx + slopeB * b.dx + slopeC * c.dx;
  stand.z = slopeA * a.dz + slopeB * b.dz + slopeC * c.dz;
  stand.high = highAt(q, riseA + riseB + riseC);
  return stand;
}

/** The faces of the swell that have an ink of their own: how far each tilts to the eye, of
 * the most it does, and how high it lies. Light comes through a face near its crest. */
export const FACES = [
  [-1, 0.6],
  [-0.4, 0.6],
  [0, 0.4],
  [0.4, 0.15],
  [1, 0.3],
  [0.4, 0.8],
  [1, 0.85],
] as const;
/** The way they tilt: mostly along the way the eye looks. */
export const [LEAN_X, LEAN_Z] = [0.24, 0.97];
/** How much of each train's slope that is. */
const PARTS = ROLLERS.map(({ dx, dz }) => dx * LEAN_X + dz * LEAN_Z);

/** The part of the sea that is seen to roll. */
export interface Swell {
  count: number;
  at: Uint32Array;
  /** Each rolling train's turn there, 65536 to a wave, and how steep it is, of `STEEPEST`. */
  turns: Uint16Array;
  steeps: Uint8Array;
  /** The most it tilts there. */
  most: Float32Array;
  inks: Uint32Array;
  /** Whether each pixel of the stage is one of them. */
  mine: Uint8Array;
  eye: Eye | undefined;
}
const STEEPEST = 0.45;
export function makeSwell(pixels: number): Swell {
  // The horizon never stands so high that more than this is sea.
  const most = Math.ceil(pixels * 0.68);
  return {
    count: 0,
    at: new Uint32Array(most),
    turns: new Uint16Array(most * ROLLING),
    steeps: new Uint8Array(most * ROLLING),
    most: new Float32Array(most),
    inks: new Uint32Array(most * FACES.length),
    mine: new Uint8Array(pixels),
    eye: undefined,
  };
}

/** Takes the pixel `at` into the swell with its trains, and says which one of it that is. */
export function join(swell: Swell, at: number, turns: Float64Array, steeps: Float64Array) {
  const n = swell.count++;
  swell.at[n] = at;
  swell.mine[at] = 1;
  let most = 1e-4;
  for (let t = 0; t < ROLLING; t++) {
    const steep = steeps[t] as number;
    most += steep * (PARTS[t] as number) * 0.85;
    swell.turns[n * ROLLING + t] = ((turns[t] as number) / TURN) * 65536;
    swell.steeps[n * ROLLING + t] = Math.min(1, steep / STEEPEST) * 255;
  }
  swell.most[n] = most;
  return n;
}

/** The ink `share` sixteenths of the way from one to another. */
function between(a: number, b: number, share: number): number {
  const rest = 16 - share;
  const redBlue = (((a & 0xff00ff) * rest + (b & 0xff00ff) * share) >>> 4) & 0xff00ff;
  const green = (((a & 0xff00) * rest + (b & 0xff00) * share) >>> 4) & 0xff00;
  return (0xff000000 | redBlue | green) >>> 0;
}

/** Rolls the swell on to `seconds`: every `step`th of its pixels, from `first`. */
export function roll(
  words: Uint32Array,
  { count, at, turns, steeps, most, inks, eye }: Swell,
  seconds: number,
  first: number,
  step: number,
) {
  if (!eye) return;
  const { width, horizon, focal, up, ahead } = eye;
  const [comeA, comeB, comeC] = comeBy(seconds) as Three;
  const [riseA, riseB, riseC] = ROLLERS.map(({ by }) => STEEPEST / 255 / by / up) as Three;
  const [alongA, alongB, alongC] = ROLLERS.map(({ kz }) => (kz / TURN) * WAVE) as Three;
  const [sideA, sideB, sideC] = ROLLERS.map(({ kx }) => (kx / TURN) * WAVE) as Three;
  const [partA, partB, partC] = PARTS.map((part) => (part * STEEPEST) / 255) as Three;
  // They lie row after row, so what holds along a row is worked out as it is come to.
  let [start, end] = [0, 0];
  let [z, wide] = [0, 0];
  for (let n = first; n < count; n += step) {
    const to = at[n] as number;
    if (to >= end) {
      const y = (to / width) | 0;
      start = y * width;
      end = start + width;
      z = (focal * up) / (y + 0.5 - horizon);
      wide = z / focal;
    }
    const wx = (to - start + 0.5 - ahead) * wide;
    const i = n * ROLLING;
    const [a, b, c] = [steeps[i] as number, steeps[i + 1] as number, steeps[i + 2] as number];
    const turnA = (turns[i] as number) / 64 - comeA;
    const turnB = (turns[i + 1] as number) / 64 - comeB;
    const turnC = (turns[i + 2] as number) / 64 - comeC;
    const rateA = z * alongA + wx * sideA;
    const rateB = z * alongB + wx * sideB;
    const rateC = z * alongC + wx * sideC;
    const [highA, highB, highC] = [a * riseA, b * riseB, c * riseC];
    const q = meets(turnA, turnB, turnC, highA, highB, highC, rateA, rateB, rateC);
    const tilt =
      a * partA * (SLOPES[(turnA - rateA * q) & (WAVE - 1)] as number) +
      b * partB * (SLOPES[(turnB - rateB * q) & (WAVE - 1)] as number) +
      c * partC * (SLOPES[(turnC - rateC * q) & (WAVE - 1)] as number);
    const by = Math.min(1, Math.max(-1, tilt / (most[n] as number)));
    // Where between two of the five tilts it lies; they are closer where water is nearly level.
    const part = by > 0.4 ? 3 + (by - 0.4) / 0.6 : by < -0.4 ? 1 + (by + 0.4) / 0.6 : 2 + by / 0.4;
    const face = Math.min(3, part | 0);
    const share = ((part - face) * 16 + 0.5) | 0;
    const own = n * FACES.length;
    const low = between(inks[own + face] as number, inks[own + face + 1] as number, share);
    if (face < 2) {
      words[to] = low;
      continue;
    }
    // A face that leans to the eye has an ink near the crest too.
    const lit = between(
      inks[own + (face > 2 ? face + 2 : face)] as number,
      inks[own + face + 3] as number,
      share,
    );
    const high = (highAt(q, highA + highB + highC) - 0.25) / 0.58;
    words[to] = between(low, lit, (Math.min(1, Math.max(0, high)) * 16) | 0);
  }
}
