import { growing, growth, stretching } from "./cosmicweb-growth.ts";
import type { Ripples } from "./cosmicweb-ripples.ts";
import { wavesOf } from "./cosmicweb-waves.ts";
import type { Kept, Steps } from "./steps.ts";

/** How many parcels of matter lie along each side of the cube, how many cells it is measured
 * in, and how wide it is, in millions of parsecs over h. */
export const GRID = 64;
const SHIFT = Math.log2(GRID);
const CELLS = 128;
/** How many cells to a side gravity is worked out on until today: a small stage doesn't show
 * what the coarse ones lose, and they take an eighth of the work. After today all has fallen
 * together, and they do for any. */
export const GRAVITY = { fine: CELLS, coarse: CELLS / 2 } as const;
/** Coarse cells blur what pulls, so its smallest waves are made stronger again, by so many
 * times at most, as if slopes were taken over so much of a cell. */
const SHARPENS = { most: 8, over: 0.8 } as const;
export const SIZE = 80;
export const PARCELS = GRID ** 3;
/** The scale factors gravity steps through: from a tenth of today's size to a future in
 * which nothing more falls together. Clusters that meet after today would fly apart without
 * the steps on the way there. */
const AGES = [0.1, 0.17, 0.26, 0.38, 0.52, 0.68, 0.84, 1, 1.2, 1.4, 1.7] as const;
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
export function historyOf(ripples: Kept<Ripples>, cells: number): History {
  const moments: Moment[] = [];
  const work = gravity(ripples, moments, cells);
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

/** A cube of `cells`³ cells that parcels are spread over: how dense it is in each. */
interface Mesh {
  cells: number;
  dense: Float32Array;
  /** Fills it from where parcels are now. */
  fill(): Steps<void>;
}
function meshOf(cells: number, at: Float32Array): Mesh {
  const mesh = new Float32Array(cells ** 3);
  const wrap = cells - 1;
  const row = cells;
  const slab = cells * cells;
  const finer = cells / CELLS;
  const mass = (cells / GRID) ** 3;
  const spread = (from: number, to: number) => {
    for (let i = from; i < to; i++) {
      const x = (at[i * 3] as number) * finer;
      const y = (at[i * 3 + 1] as number) * finer;
      const z = (at[i * 3 + 2] as number) * finer;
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
  return {
    cells,
    dense: mesh,
    *fill() {
      mesh.fill(0);
      yield* parcels(spread);
    },
  };
}

/** How matter pulls itself together. */
interface Pull {
  /** How deep in gravity's well each cell lies. */
  well: Float32Array;
  /** Works it out from a filled mesh, and `pull` for each parcel from it. */
  work(): Steps<void>;
}
function pullOf({ cells, dense }: Mesh, at: Float32Array, pull: Float32Array): Pull {
  const waves = wavesOf(cells);
  const waved = waves.empty();
  const well = new Float32Array(cells ** 3);
  const wrap = cells - 1;
  const row = cells;
  const slab = cells * cells;
  const finer = cells / CELLS;
  /** How much less the finest cells blur a wave along an axis than these do. */
  const clearer = Float64Array.from({ length: cells }, (_, k) => {
    const turn = (Math.min(k, cells - k) * Math.PI) / cells;
    const blur = (v: number) => (v === 0 ? 1 : Math.sin(v) / v);
    return (blur(turn * finer) / blur(turn)) ** 4;
  });
  const sharpened = (x: number, y: number, z: number, k: number) => {
    if (cells === CELLS) return 1;
    const blurred = (clearer[x] as number) * (clearer[y] as number) * (clearer[z] as number);
    const slope = Math.cos(Math.min(1.4, (k * SHARPENS.over) / 2));
    return Math.min(SHARPENS.most, blurred / Math.max(0.2, slope));
  };
  /** Turns the waves of matter into those of the well it makes, at one place down. */
  const sink = (y: number) => {
    const { re, im } = waved;
    const k1 = (2 * Math.PI) / cells;
    const ky = (y > cells / 2 ? y - cells : y) * k1;
    for (let z = 0; z < cells; z++) {
      const kz = (z > cells / 2 ? z - cells : z) * k1;
      for (let x = 0, i = (z * cells + y) * waves.half; x < waves.half; x++, i++) {
        const kk = (x * k1) ** 2 + ky * ky + kz * kz;
        const much = kk === 0 ? 0 : -sharpened(x, y, z, Math.sqrt(kk)) / (kk * cells ** 3);
        re[i] = (re[i] as number) * much;
        im[i] = (im[i] as number) * much;
      }
    }
  };
  /** The slope of the well at parcels, from the cells about each. */
  const feel = (from: number, to: number) => {
    const slope = 0.5 / finer;
    for (let i = from; i < to; i++) {
      const x = (at[i * 3] as number) * finer;
      const y = (at[i * 3 + 1] as number) * finer;
      const z = (at[i * 3 + 2] as number) * finer;
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      const z0 = Math.floor(z);
      const fx = x - x0;
      const fy = y - y0;
      const fz = z - z0;
      const ex = 1 - fx;
      const ey = 1 - fy;
      const ez = 1 - fz;
      // Four cells along each axis, of which it lies between the middle two.
      const xa = (x0 - 1) & wrap;
      const xb = x0 & wrap;
      const xc = (x0 + 1) & wrap;
      const xd = (x0 + 2) & wrap;
      const ya = ((y0 - 1) & wrap) * row;
      const yb = (y0 & wrap) * row;
      const yc = ((y0 + 1) & wrap) * row;
      const yd = ((y0 + 2) & wrap) * row;
      const za = ((z0 - 1) & wrap) * slab;
      const zb = (z0 & wrap) * slab;
      const zc = ((z0 + 1) & wrap) * slab;
      const zd = ((z0 + 2) & wrap) * slab;
      /** How deep it is in a row of cells, between the middle two. */
      const bb = (well[zb + yb + xb] as number) * ex + (well[zb + yb + xc] as number) * fx;
      const bc = (well[zb + yc + xb] as number) * ex + (well[zb + yc + xc] as number) * fx;
      const cb = (well[zc + yb + xb] as number) * ex + (well[zc + yb + xc] as number) * fx;
      const cc = (well[zc + yc + xb] as number) * ex + (well[zc + yc + xc] as number) * fx;
      const ba = (well[zb + ya + xb] as number) * ex + (well[zb + ya + xc] as number) * fx;
      const bd = (well[zb + yd + xb] as number) * ex + (well[zb + yd + xc] as number) * fx;
      const ca = (well[zc + ya + xb] as number) * ex + (well[zc + ya + xc] as number) * fx;
      const cd = (well[zc + yd + xb] as number) * ex + (well[zc + yd + xc] as number) * fx;
      const ab = (well[za + yb + xb] as number) * ex + (well[za + yb + xc] as number) * fx;
      const ac = (well[za + yc + xb] as number) * ex + (well[za + yc + xc] as number) * fx;
      const db = (well[zd + yb + xb] as number) * ex + (well[zd + yb + xc] as number) * fx;
      const dc = (well[zd + yc + xb] as number) * ex + (well[zd + yc + xc] as number) * fx;
      // The same a cell on, less a cell back, in the four rows about it.
      const near =
        ey * ((well[zb + yb + xd] as number) * fx - (well[zb + yb + xa] as number) * ex) +
        fy * ((well[zb + yc + xd] as number) * fx - (well[zb + yc + xa] as number) * ex) +
        ey * ((well[zb + yb + xc] as number) * ex - (well[zb + yb + xb] as number) * fx) +
        fy * ((well[zb + yc + xc] as number) * ex - (well[zb + yc + xb] as number) * fx);
      const next =
        ey * ((well[zc + yb + xd] as number) * fx - (well[zc + yb + xa] as number) * ex) +
        fy * ((well[zc + yc + xd] as number) * fx - (well[zc + yc + xa] as number) * ex) +
        ey * ((well[zc + yb + xc] as number) * ex - (well[zc + yb + xb] as number) * fx) +
        fy * ((well[zc + yc + xc] as number) * ex - (well[zc + yc + xb] as number) * fx);
      const gx = ez * near + fz * next;
      const gy = ez * (ey * (bc - ba) + fy * (bd - bb)) + fz * (ey * (cc - ca) + fy * (cd - cb));
      const gz = ey * (ez * (cb - ab) + fz * (db - bb)) + fy * (ez * (cc - ac) + fz * (dc - bc));
      pull[i * 3] = -gx * slope;
      pull[i * 3 + 1] = -gy * slope;
      pull[i * 3 + 2] = -gz * slope;
    }
  };
  return {
    well,
    *work() {
      yield* waves.through(dense, waved, sink, well);
      yield* parcels(feel);
    },
  };
}

function* gravity(first: Kept<Ripples>, moments: Moment[], cells: number): Steps<void> {
  const ripples = yield* first.steps();
  const at = new Float32Array(PARCELS * 3);
  const pace = new Float32Array(PARCELS * 3);
  const pull = new Float32Array(PARCELS * 3);
  /** How dense all is shows on the finest cells, whichever gravity is worked out on. */
  const mesh = meshOf(CELLS, at);
  /** Gravity on so many cells to a side. */
  const pulledOn = (cells: number) => {
    const from = cells === CELLS ? mesh : meshOf(cells, at);
    const deepens = 0.6 * (CELLS / cells) ** 2;
    return { cells, from, deepens, finer: cells / CELLS, ...pullOf(from, at, pull) };
  };
  let pulls = pulledOn(cells);
  const [wrap, past] = [CELLS - 1, 8 * CELLS + 0.5];
  /** Where a parcel began along an axis, in cells. */
  const began = (i: number, axis: number) =>
    (((i >> (axis * SHIFT)) & (GRID - 1)) + 0.5) * (CELLS / GRID);
  const unit = CELLS / SIZE;
  const momentum = (a: number) => a ** 3 * stretching(a) * growing(a);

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
    const { well, cells, finer, deepens } = pulls;
    const most = cells - 1;
    yield* parcels((from, to) => {
      for (let i = from; i < to; i++) {
        const x = at[i * 3] as number;
        const y = at[i * 3 + 1] as number;
        const z = at[i * 3 + 2] as number;
        moved[i * 3] = (x - began(i, 0)) * scale;
        moved[i * 3 + 1] = (y - began(i, 1)) * scale;
        moved[i * 3 + 2] = (z - began(i, 2)) * scale;
        if (felt) {
          // The nearest cell of each, half a cell on, and past all that is below nothing.
          const cell =
            (((z + past) & wrap) * CELLS + ((y + past) & wrap)) * CELLS + ((x + past) & wrap);
          dense[i] = keptAs(mesh.dense[cell] as number);
          const pulled =
            (((z * finer + past) & most) * cells + ((y * finer + past) & most)) * cells +
            ((x * finer + past) & most);
          const depth = -(well[pulled] as number) * deepens;
          deep[i] = Math.min(255, Math.max(0, depth));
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
    if (from >= 1 && pulls.cells !== GRAVITY.coarse) pulls = pulledOn(GRAVITY.coarse);
    yield* pulls.from.fill();
    yield* pulls.work();
    if (mesh !== pulls.from) yield* mesh.fill();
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
