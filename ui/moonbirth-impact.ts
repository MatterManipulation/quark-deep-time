import { pixelArt } from "@matter/ui";
import { noise3 } from "./moonbirth-maps.ts";
import { GLOW, HOT, PATHS, REACH, type Table, THEIAS, TIMES } from "./moonbirth-table.ts";
import { dot, unit, type Vector } from "./moonbirth-view.ts";
import { smooth } from "./scene-noise.ts";
import { keep } from "./steps.ts";

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const WORTH = new Uint8Array(128);
for (let k = 0; k < 64; k++) WORTH[LETTERS.charCodeAt(k)] = k;

/** A table read: its patterns over time, the first one everybody's, and each row's weights. */
function unpacked({ rows, columns, fine, scale, basis, weights }: Table) {
  const patterns = scale.length;
  const over = new Float32Array(patterns * columns);
  let at = 0;
  const number = (text: string, letters: number) => {
    let value = 0;
    for (let k = 0; k < letters; k++) value = value * 64 + (WORTH[text.charCodeAt(at++)] as number);
    return (value / (64 ** letters - 1)) * 2 - 1;
  };
  for (let p = 0; p < patterns; p++)
    for (let c = 0; c < columns; c++)
      over[p * columns + c] = number(basis, 3) * (scale[p] as number);
  const own = new Float32Array(rows * patterns);
  at = 0;
  for (let p = 0; p < patterns; p++)
    for (let r = 0; r < rows; r++)
      own[r * patterns + p] = p ? number(weights, p <= fine ? 2 : 1) : 1;
  return { rows, columns, patterns, over, own };
}
type Read = ReturnType<typeof unpacked>;

const FRAMES = TIMES.length;
export const FIRST = TIMES[0] as number;
export const LAST = TIMES[FRAMES - 1] as number;

/** The patterns of a table at a time between its moments, `wide` numbers a moment. */
function patternsAt(
  { patterns, columns, over }: Read,
  time: number,
  wide: number,
  to: Float64Array,
) {
  let k = 0;
  while (k < FRAMES - 2 && time > (TIMES[k + 1] as number)) k++;
  const when = (n: number) => TIMES[Math.max(0, Math.min(FRAMES - 1, n))] as number;
  const [t0, t1, t2, t3] = [when(k - 1), when(k), when(k + 1), when(k + 2)];
  const long = t2 - t1;
  const t = Math.max(0, Math.min(1, (time - t1) / long));
  const [s2, s3] = [t * t, t * t * t];
  const [a, b] = [2 * s3 - 3 * s2 + 1, 3 * s2 - 2 * s3];
  const c = ((s3 - 2 * s2 + t) * long) / Math.max(1e-6, t2 - t0);
  const d = ((s3 - s2) * long) / Math.max(1e-6, t3 - t1);
  for (let p = 0; p < patterns; p++)
    for (let w = 0; w < wide; w++) {
      const at = (n: number) =>
        over[p * columns + Math.max(0, Math.min(FRAMES - 1, n)) * wide + w] as number;
      const [y0, y1, y2, y3] = [at(k - 1), at(k), at(k + 1), at(k + 2)];
      to[p * wide + w] = a * y1 + b * y2 + c * (y2 - y0) + d * (y3 - y1);
    }
}

/** How many bodies are made between each one and its neighbours. */
const BETWEEN = 3;
/** How many of those that lay nearest a body in its world are kept, and how many of them others
 * are made between. */
export const BESIDE = 9;
const NEAREST = 6;
/** How far toward its far side a body of the other world lies to be of its back, in Earth radii. */
const BACK = 0.2;
/** Places round and down of the tables of the Earth's shape. */
const [ROUND, DOWN] = [48, 24];
/** Places a side of the same, unfolded as the maps are. */
const SHAPE = 48;

/** The run, read once: every body's weights, and those of others made between neighbours, which
 * the flow then draws out into sheets and threads as it does the rock between. */
export const impact = keep(function* () {
  const paths = unpacked(PATHS);
  yield;
  const glow = unpacked(GLOW);
  const [reach, hot] = [unpacked(REACH), unpacked(HOT)];
  yield;
  const count = paths.rows * (1 + BETWEEN);
  const { patterns, rows } = paths;
  const start = new Float64Array(patterns * 3);
  patternsAt(paths, FIRST, 3, start);
  const place = (own: Float32Array, row: number, wide: number, by: Float64Array, w: number) => {
    let sum = 0;
    for (let p = 0; p < patterns; p++)
      sum += (own[row * patterns + p] as number) * (by[p * wide + w] as number);
    return sum;
  };
  const from = new Float32Array(rows * 3);
  const middle = [0, 0, 0] as [number, number, number];
  for (let r = 0; r < rows; r++)
    for (let w = 0; w < 3; w++) {
      from[r * 3 + w] = place(paths.own, r, 3, start, w);
      if (r < THEIAS) middle[w as 0] += (from[r * 3 + w] as number) / THEIAS;
    }
  const weights = new Float32Array(count * patterns);
  const glows = new Float32Array(count * glow.patterns);
  const body = new Float32Array(count * 3);
  const beside = new Uint16Array(rows * BESIDE);
  const fars = new Float64Array(BESIDE);
  const next = pixelArt.seeded(0x7e1a);
  for (let r = 0; r < rows; r++) {
    if (r % 10 === 0) yield;
    // Those that lay nearest it, the nearest first.
    const near = beside.subarray(r * BESIDE, r * BESIDE + BESIDE);
    fars.fill(Number.POSITIVE_INFINITY);
    const [x, y, z] = [from[r * 3], from[r * 3 + 1], from[r * 3 + 2]] as [number, number, number];
    const [lo, hi] = r < THEIAS ? [0, THEIAS] : [THEIAS, rows];
    for (let n = lo; n < hi; n++) {
      const dx = (from[n * 3] as number) - x;
      const dy = (from[n * 3 + 1] as number) - y;
      const dz = (from[n * 3 + 2] as number) - z;
      const far = dx * dx + dy * dy + dz * dz;
      if (far >= (fars[BESIDE - 1] as number) || n === r) continue;
      let k = BESIDE - 1;
      for (; k > 0 && (fars[k - 1] as number) > far; k--) {
        fars[k] = fars[k - 1] as number;
        near[k] = near[k - 1] as number;
      }
      fars[k] = far;
      near[k] = n;
    }
    for (let k = 0; k <= BETWEEN; k++) {
      const to = r + k * rows;
      const one = near[Math.floor(next() * NEAREST)] as number;
      const two = near[Math.floor(next() * NEAREST)] as number;
      let [a, b] = [k ? next() : 0, k ? next() : 0];
      if (a + b > 1) [a, b] = [1 - a, 1 - b];
      const blend = (all: Float32Array, wide: number, w: number) =>
        (all[r * wide + w] as number) * (1 - a - b) +
        (all[one * wide + w] as number) * a +
        (all[two * wide + w] as number) * b;
      for (let w = 0; w < patterns; w++) weights[to * patterns + w] = blend(paths.own, patterns, w);
      for (let w = 0; w < glow.patterns; w++)
        glows[to * glow.patterns + w] = blend(glow.own, glow.patterns, w);
      for (let w = 0; w < 3; w++)
        body[to * 3 + w] = blend(from, 3, w) - (r < THEIAS ? (middle[w as 0] as number) : 0);
    }
  }
  yield;
  // Where each place of the unfolded shape reads the tables of directions.
  const [cells, shares] = [new Uint16Array(SHAPE * SHAPE * 4), new Float32Array(SHAPE * SHAPE * 4)];
  const lumps = new Float32Array(SHAPE * SHAPE);
  for (let j = 0; j < SHAPE; j++)
    for (let i = 0; i < SHAPE; i++) {
      let [x, y] = [(i / (SHAPE - 1)) * 2 - 1, (j / (SHAPE - 1)) * 2 - 1];
      const z = 1 - Math.abs(x) - Math.abs(y);
      if (z < 0)
        [x, y] = [(1 - Math.abs(y)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (y < 0 ? -1 : 1)];
      const long = Math.hypot(x, y, z);
      lumps[j * SHAPE + i] = noise3((x / long) * 5 + 60, (y / long) * 5, (z / long) * 5);
      const u = (((Math.atan2(y, x) / (2 * Math.PI) + 1) % 1) * ROUND) % ROUND;
      const v = Math.max(
        0,
        Math.min(DOWN - 1.001, (Math.acos(z / Math.hypot(x, y, z)) / Math.PI) * DOWN - 0.5),
      );
      const [a, b] = [u - Math.floor(u), v - Math.floor(v)];
      const at = (j * SHAPE + i) * 4;
      const [u0, u1] = [Math.floor(u) % ROUND, (Math.floor(u) + 1) % ROUND];
      const row = Math.floor(v) * ROUND;
      cells.set([row + u0, row + u1, row + ROUND + u0, row + ROUND + u1], at);
      shares.set([(1 - a) * (1 - b), a * (1 - b), (1 - a) * b, a * b], at);
    }
  return { paths, glow, reach, hot, count, weights, glows, body, beside, cells, shares, lumps };
});

export interface Bodies {
  count: number;
  /** Where each is, three numbers a body, the Earth's middle at 0 and its radius 1. */
  places: Float32Array;
  /** How hot each is, as a tone. */
  tones: Float32Array;
  /** Where each was within its own world before, three numbers a body. */
  body: Float32Array;
}

/** What the run holds at any time. */
export function createImpact() {
  const { paths, glow, reach, hot, count, weights, glows, body, beside, cells, shares, lumps } =
    impact.get();
  const places = new Float32Array(count * 3);
  const tones = new Float32Array(count);
  const by = new Float64Array(paths.patterns * 3);
  const warm = new Float64Array(glow.patterns);
  const shape = new Float32Array(SHAPE * SHAPE);
  const heat = new Float32Array(SHAPE * SHAPE);
  const spread = (table: Read, time: number, to: Float32Array) => {
    const now = new Float64Array(table.patterns);
    patternsAt(table, time, 1, now);
    const round = new Float32Array(table.rows);
    for (let r = 0; r < table.rows; r++) {
      let sum = 0;
      for (let p = 0; p < table.patterns; p++)
        sum += (table.own[r * table.patterns + p] as number) * (now[p] as number);
      round[r] = sum;
    }
    for (let i = 0; i < to.length; i++) {
      let sum = 0;
      for (let k = i * 4; k < i * 4 + 4; k++)
        sum += (round[cells[k] as number] as number) * (shares[k] as number);
      to[i] = sum;
    }
  };
  // How the middle of the smaller world weighs the patterns.
  const theirs = new Float64Array(paths.patterns);
  for (let r = 0; r < THEIAS; r++)
    for (let p = 0; p < paths.patterns; p++)
      theirs[p] = (theirs[p] as number) + (weights[r * paths.patterns + p] as number) / THEIAS;
  const middle = (whose: Float64Array, time: number): Vector => {
    const at = [0, 0, 0] as [number, number, number];
    patternsAt(paths, time, 3, by);
    for (let p = 0; p < paths.patterns; p++)
      for (let w = 0; w < 3; w++) at[w as 0] += (whose[p] as number) * (by[p * 3 + w] as number);
    return at;
  };
  const theia = (time: number) => middle(theirs, time);
  // The same of its back, the side away from the blow, which flies on as it was.
  const backs = new Float64Array(paths.patterns);
  const hit = unit(theia(0.4));
  let many = 0;
  for (let r = 0; r < THEIAS; r++) {
    if (dot([0, 1, 2].map((w) => body[r * 3 + w]) as unknown as Vector, hit) < BACK) continue;
    many++;
    for (let p = 0; p < paths.patterns; p++)
      backs[p] = (backs[p] as number) + (weights[r * paths.patterns + p] as number);
  }
  for (let p = 0; p < paths.patterns; p++) backs[p] = (backs[p] as number) / many;
  const [touched, stood] = [theia(0), middle(backs, 0)];
  return {
    /** The direction from the Earth in which the other world strikes it. */
    hit,
    /** Where the middle of the smaller world is at a time. */
    theia,
    /** Where it would be, once they have touched, had it gone on as its back does. */
    carried(time: number): Vector {
      const now = middle(backs, time);
      return [0, 1, 2].map(
        (w) => (touched[w] as number) + (now[w] as number) - (stood[w] as number),
      ) as unknown as Vector;
    },
    /** How many bodies the run itself had, which come first, and those that lay beside each. */
    rows: paths.rows,
    beside,
    body,
    /** Where all the bodies are at a time, or only the run's own. */
    bodies(time: number, made = true): Bodies {
      patternsAt(paths, time, 3, by);
      patternsAt(glow, time, 1, warm);
      const { patterns } = paths;
      const many = made ? count : paths.rows;
      for (let r = 0; r < many; r++) {
        let [x, y, z, t] = [0, 0, 0, 0];
        for (let p = 0; p < patterns; p++) {
          const w = weights[r * patterns + p] as number;
          x += w * (by[p * 3] as number);
          y += w * (by[p * 3 + 1] as number);
          z += w * (by[p * 3 + 2] as number);
        }
        for (let p = 0; p < glow.patterns; p++)
          t += (glows[r * glow.patterns + p] as number) * (warm[p] as number);
        places[r * 3] = x;
        places[r * 3 + 1] = y;
        places[r * 3 + 2] = z;
        tones[r] = t;
      }
      return { count: many, places, tones, body };
    },
    /** How far out the Earth reaches in every direction, and how hot it is there. */
    earth(time: number) {
      spread(reach, time, shape);
      spread(hot, time, heat);
      // The ground sinks back to a ball, and its last lumps with it.
      const calm = smooth(5.5, 8.6, time);
      const steps = Math.round(1 + 5 * smooth(3, 7, time));
      for (const map of [shape, heat])
        for (let pass = 0; pass < steps; pass++)
          for (let j = 1; j < SHAPE - 1; j++)
            for (let i = 1; i < SHAPE - 1; i++) {
              const at = j * SHAPE + i;
              const beside =
                (map[at - 1] as number) +
                (map[at + 1] as number) +
                (map[at - SHAPE] as number) +
                (map[at + SHAPE] as number);
              map[at] = 0.4 * (map[at] as number) + 0.15 * beside;
            }
      const uneven = 0.12 * smooth(1.8, 2.6, time) * smooth(4.4, 3, time);
      for (let at = 0; at < shape.length; at++) {
        const own = shape[at] as number;
        // What swells out does so in lumps finer than the tables tell.
        const lumpy = own + uneven * smooth(1.03, 1.12, own) * (lumps[at] as number);
        shape[at] = lumpy + (1 - lumpy) * calm;
      }
      return { shape, heat };
    },
  };
}

/** How much of the other world has melted a way in from where it touched, as the shock goes
 * through it. */
export const melted = (within: number, time: number) =>
  smooth(within - 0.14, within + 0.2, 1.05 * time - 0.08);

/** Reads one of the Earth's shapes in a direction, which needn't be of any length. */
export function shapeToward(map: Float32Array, x: number, y: number, z: number): number {
  const all = Math.abs(x) + Math.abs(y) + Math.abs(z);
  let a = x / all;
  let b = y / all;
  if (z < 0) {
    const c = (1 - Math.abs(b)) * (a < 0 ? -1 : 1);
    b = (1 - Math.abs(a)) * (b < 0 ? -1 : 1);
    a = c;
  }
  const u = Math.min(SHAPE - 1.001, (a + 1) * ((SHAPE - 1) / 2));
  const v = Math.min(SHAPE - 1.001, (b + 1) * ((SHAPE - 1) / 2));
  const i = u | 0;
  const j = v | 0;
  const at = j * SHAPE + i;
  const top = (map[at] as number) + ((map[at + 1] as number) - (map[at] as number)) * (u - i);
  const low =
    (map[at + SHAPE] as number) +
    ((map[at + SHAPE + 1] as number) - (map[at + SHAPE] as number)) * (u - i);
  return top + (low - top) * (v - j);
}
