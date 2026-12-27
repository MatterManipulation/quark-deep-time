import { growing, growth, stretching } from "./cosmicweb-growth.ts";
import type { Ripples } from "./cosmicweb-ripples.ts";
import { wavesOf } from "./cosmicweb-waves.ts";
import type { Kept, Steps } from "./steps.ts";

/** How many parcels of matter lie along each side of the cube, how many cells its gravity is
 * worked out on, and how wide it is, in millions of parsecs over h. */
export const GRID = 64;
const SHIFT = Math.log2(GRID);
const CELLS = 128;
export const SIZE = 80;
export const PARCELS = GRID ** 3;
/** The scale factors gravity steps through: from a tenth of today's size to a future in
 * which nothing more falls together. */
const AGES = [0.1, 0.17, 0.26, 0.38, 0.52, 0.68, 0.84, 1, 1.6] as const;
/** The furthest a parcel is kept from where it began, in units of `SIZE`. */
const REACH = 0.4;
/** How many parcels are done before it stops for breath. */
const BREATH = 8192;

/** Matter at one time, parcel by parcel, x fastest. */
export interface Moment {
  /** How far small ripples would have grown. */
  grown: number;
  /** How far each parcel is from where it began, x, y and z together, in `REACH`ths. */
  moved: Int16Array;
  /** How dense it is about each, `log2` of times the mean, 16 to a doubling from 96. */
  dense: Uint8Array;
  /** How deep in gravity's wells each lies. */
  deep: Uint8Array;
}
export const MOVED = (REACH * SIZE) / 32767;

/** The moments of a universe, worked out only as far as they are asked for. */
export interface History {
  /** Goes on until all that matter needs is there for when ripples had grown by `grown`. */
  until(grown: number): Steps<readonly Moment[]>;
}

/** Lets gravity draw a cube of matter together, from its first ripples to the far future: a
 * particle-mesh simulation, whose few long steps keep the growth of the largest ripples
 * exact (FastPM, Feng and others 2016). */
export function historyOf(ripples: Kept<Ripples>): History {
  const moments: Moment[] = [];
  const work = gravity(ripples, moments);
  return {
    *until(grown) {
      // Matter's way at a time bends with the moment after the next.
      while (moments.length < AGES.length && !((moments.at(-2)?.grown ?? 0) >= grown)) {
        work.next();
        yield;
      }
      return moments;
    },
  };
}

function* gravity(first: Kept<Ripples>, moments: Moment[]): Steps<void> {
  const ripples = yield* first.steps();
  const waves = wavesOf(CELLS);
  const waved = waves.empty();
  const mesh = new Float32Array(CELLS ** 3);
  const well = new Float32Array(CELLS ** 3);
  const at = new Float32Array(PARCELS * 3);
  const pace = new Float32Array(PARCELS * 3);
  const pull = new Float32Array(PARCELS * 3);
  /** Where a parcel began along an axis, in cells. */
  const began = (i: number, axis: number) =>
    (((i >> (axis * SHIFT)) & (GRID - 1)) + 0.5) * (CELLS / GRID);
  const unit = CELLS / SIZE;
  const momentum = (a: number) => a ** 3 * stretching(a) * growing(a);
  const wrap = CELLS - 1;
  const row = CELLS;
  const slab = CELLS * CELLS;

  const start = growth(AGES[0]);
  const set = momentum(AGES[0]);
  yield* parcels((from, to) => {
    for (let axis = 0; axis < 3; axis++) {
      const way = ripples.drawn[axis] as Float32Array;
      for (let i = from; i < to; i++) {
        const drawn = (way[i] as number) * unit;
        at[i * 3 + axis] = began(i, axis) + drawn * start;
        pace[i * 3 + axis] = drawn * set;
        // While ripples are small, what pulls a parcel is what has moved it.
        pull[i * 3 + axis] = drawn * start;
      }
    }
  });

  /** Spreads parcels over the cells. */
  const spread = (from: number, to: number) => {
    const mass = (CELLS / GRID) ** 3;
    for (let i = from; i < to; i++) {
      const x = at[i * 3] as number;
      const y = at[i * 3 + 1] as number;
      const z = at[i * 3 + 2] as number;
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      const z0 = Math.floor(z);
      const fx = x - x0;
      const fy = y - y0;
      const fz = z - z0;
      const a = x0 & wrap;
      const b = (x0 + 1) & wrap;
      const near = (z0 & wrap) * slab;
      const far = ((z0 + 1) & wrap) * slab;
      const up = (y0 & wrap) * row;
      const down = ((y0 + 1) & wrap) * row;
      const nu = mass * (1 - fz) * (1 - fy);
      const nd = mass * (1 - fz) * fy;
      const fu = mass * fz * (1 - fy);
      const fd = mass * fz * fy;
      mesh[near + up + a] = (mesh[near + up + a] as number) + nu * (1 - fx);
      mesh[near + up + b] = (mesh[near + up + b] as number) + nu * fx;
      mesh[near + down + a] = (mesh[near + down + a] as number) + nd * (1 - fx);
      mesh[near + down + b] = (mesh[near + down + b] as number) + nd * fx;
      mesh[far + up + a] = (mesh[far + up + a] as number) + fu * (1 - fx);
      mesh[far + up + b] = (mesh[far + up + b] as number) + fu * fx;
      mesh[far + down + a] = (mesh[far + down + a] as number) + fd * (1 - fx);
      mesh[far + down + b] = (mesh[far + down + b] as number) + fd * fx;
    }
  };
  /** Turns the waves of matter into those of the well it makes, at one place down. */
  const sink = (y: number) => {
    const { re, im } = waved;
    const k1 = (2 * Math.PI) / CELLS;
    const ky = (y > CELLS / 2 ? y - CELLS : y) * k1;
    for (let z = 0; z < CELLS; z++) {
      const kz = (z > CELLS / 2 ? z - CELLS : z) * k1;
      for (let x = 0, i = (z * CELLS + y) * waves.half; x < waves.half; x++, i++) {
        const kk = (x * k1) ** 2 + ky * ky + kz * kz;
        const much = kk === 0 ? 0 : -1 / (kk * CELLS ** 3);
        re[i] = (re[i] as number) * much;
        im[i] = (im[i] as number) * much;
      }
    }
  };
  /** The slope of the well at parcels, from the cells about each. */
  const feel = (from: number, to: number) => {
    for (let i = from; i < to; i++) {
      const x = at[i * 3] as number;
      const y = at[i * 3 + 1] as number;
      const z = at[i * 3 + 2] as number;
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      const z0 = Math.floor(z);
      let gx = 0;
      let gy = 0;
      let gz = 0;
      for (let c = 0; c < 2; c++) {
        const sz = c === 0 ? 1 - z + z0 : z - z0;
        const here = ((z0 + c) & wrap) * slab;
        const back = ((z0 + c - 1) & wrap) * slab;
        const front = ((z0 + c + 1) & wrap) * slab;
        for (let b = 0; b < 2; b++) {
          const sy = sz * (b === 0 ? 1 - y + y0 : y - y0);
          const level = ((y0 + b) & wrap) * row;
          const above = ((y0 + b - 1) & wrap) * row;
          const below = ((y0 + b + 1) & wrap) * row;
          for (let a = 0; a < 2; a++) {
            const share = sy * (a === 0 ? 1 - x + x0 : x - x0);
            const k = (x0 + a) & wrap;
            const line = here + level;
            gx +=
              share *
              ((well[line + ((k + 1) & wrap)] as number) -
                (well[line + ((k - 1) & wrap)] as number));
            gy += share * ((well[here + below + k] as number) - (well[here + above + k] as number));
            gz +=
              share * ((well[front + level + k] as number) - (well[back + level + k] as number));
          }
        }
      }
      pull[i * 3] = -gx / 2;
      pull[i * 3 + 1] = -gy / 2;
      pull[i * 3 + 2] = -gz / 2;
    }
  };
  /** Quickens parcels by how they are pulled, and lets them drift. */
  const kick = (from: number, to: number, much: number, drift: number) => {
    for (let j = from * 3; j < to * 3; j++) {
      pace[j] = (pace[j] as number) + (pull[j] as number) * much;
      if (drift !== 0) at[j] = (at[j] as number) + (pace[j] as number) * drift;
    }
  };
  /** A density of so many times the mean as `Moment` keeps it, by its square root. */
  const kept = Uint8Array.from({ length: 4096 }, (_, k) =>
    Math.min(255, Math.max(0, 96 + 16 * Math.log2((k / 100) ** 2 + 0.01))),
  );
  const keptAs = (dense: number) =>
    kept[Math.min(4095, Math.sqrt(Math.max(0, dense)) * 100) | 0] as number;
  /** Keeps where all is at a scale factor `a`, `felt` once the cells have been filled. */
  function* remember(a: number, felt: boolean): Steps<Moment> {
    const moved = new Int16Array(PARCELS * 3);
    const dense = new Uint8Array(PARCELS);
    const deep = new Uint8Array(PARCELS);
    const grown = growth(a);
    const scale = 1 / unit / MOVED;
    yield* parcels((from, to) => {
      for (let i = from; i < to; i++) {
        const x = at[i * 3] as number;
        const y = at[i * 3 + 1] as number;
        const z = at[i * 3 + 2] as number;
        moved[i * 3] = (x - began(i, 0)) * scale;
        moved[i * 3 + 1] = (y - began(i, 1)) * scale;
        moved[i * 3 + 2] = (z - began(i, 2)) * scale;
        if (felt) {
          const cell =
            (Math.floor(z + 0.5) & wrap) * slab +
            (Math.floor(y + 0.5) & wrap) * row +
            (Math.floor(x + 0.5) & wrap);
          dense[i] = keptAs(mesh[cell] as number);
          deep[i] = Math.min(255, Math.max(0, -(well[cell] as number) * 0.6));
        } else dense[i] = keptAs(1 + grown * (ripples.dense[i] as number));
      }
    });
    return { grown, moved, dense, deep };
  }

  moments.push(yield* remember(AGES[0], false));
  for (let k = 1; k < AGES.length; k++) {
    const from = AGES[k - 1] as number;
    const to = AGES[k] as number;
    const middle = Math.sqrt(from * to);
    const much = (a: number, b: number, when: number) => (momentum(b) - momentum(a)) / growth(when);
    const early = much(from, middle, from);
    const drift = (growth(to) - growth(from)) / momentum(middle);
    yield* parcels((a, b) => kick(a, b, early, drift));
    mesh.fill(0);
    yield* parcels(spread);
    yield* waves.through(mesh, waved, sink, well);
    yield* parcels(feel);
    const late = much(middle, to, to);
    yield* parcels((a, b) => kick(a, b, late, 0));
    moments.push(yield* remember(to, true));
  }
}

/** Does something to all parcels, some at a time. */
function* parcels(some: (from: number, to: number) => void): Steps<void> {
  for (let from = 0; from < PARCELS; from += BREATH) {
    some(from, from + BREATH);
    yield;
  }
}
