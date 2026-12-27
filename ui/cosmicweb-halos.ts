import type { Way } from "./cosmicweb-eye.ts";
import { PARCELS, SIZE } from "./cosmicweb-gravity.ts";
import { smooth } from "./scene-noise.ts";
import type { Steps } from "./steps.ts";

/** The cube is searched in cells so wide, so many to a side. */
const CELLS = 80;
const WIDE = SIZE / CELLS;
/** How many parcels a clump has at least. */
const FEWEST = 12;
/** How many it has when its gas begins to be a cluster's, and when it is. */
const HOT = [130, 800] as const;
/** How many parcels a ball of radius 1 holds in matter that has settled, which is two
 * hundred times as dense as the mean. */
const SETTLED = ((4 / 3) * Math.PI * 200 * PARCELS) / SIZE ** 3;

/** A clump of matter that has fallen together. */
export interface Halo {
  at: Way;
  /** How many parcels it holds. */
  mass: number;
  /** How far out it is drawn together. */
  reach: number;
  /** How far it has come to be one, 0 to 1. */
  firm: number;
}
export interface Halos {
  all: readonly Halo[];
  /** Which of them holds a parcel, or -1. */
  of: Int16Array;
  /** How hot its gas is from falling into a cluster, 0 to 1. */
  hot: Float32Array;
}

/** A distance along one axis, the shorter way round the cube. */
export const nearer = (away: number) => away - SIZE * Math.round(away / SIZE);

/** Finds where matter has fallen together, the heaviest first. */
export function* halosOf(at: Float32Array): Steps<Halos> {
  const cellOf = new Uint32Array(PARCELS);
  const starts = new Uint32Array(CELLS ** 3 + 1);
  const place = (value: number) => {
    const cell = Math.floor(value / WIDE) % CELLS;
    return cell < 0 ? cell + CELLS : cell;
  };
  for (let i = 0; i < PARCELS; i++) {
    const cell =
      (place(at[i * 3 + 2] as number) * CELLS + place(at[i * 3 + 1] as number)) * CELLS +
      place(at[i * 3] as number);
    cellOf[i] = cell;
    starts[cell + 1] = (starts[cell + 1] as number) + 1;
    if (i % 32768 === 0) yield;
  }
  let field = new Float32Array(CELLS ** 3);
  for (let k = 0; k < field.length; k++) field[k] = starts[k + 1] as number;
  yield;
  for (let k = 0; k < CELLS ** 3; k++)
    starts[k + 1] = (starts[k + 1] as number) + (starts[k] as number);
  yield;
  const filled = starts.slice(0, CELLS ** 3);
  const members = new Uint32Array(PARCELS);
  for (let i = 0; i < PARCELS; i++) {
    const cell = cellOf[i] as number;
    members[filled[cell] as number] = i;
    filled[cell] = (filled[cell] as number) + 1;
    if (i % 32768 === 0) yield;
  }
  yield;
  for (const stride of [1, CELLS, CELLS * CELLS]) {
    const to = new Float32Array(field.length);
    for (let k = 0; k < field.length; k++) {
      const along = Math.floor(k / stride) % CELLS;
      const before = along === 0 ? k + (CELLS - 1) * stride : k - stride;
      const after = along === CELLS - 1 ? k - (CELLS - 1) * stride : k + stride;
      to[k] =
        (field[k] as number) * 0.5 + ((field[before] as number) + (field[after] as number)) * 0.25;
      if (k % 131072 === 0) yield;
    }
    field = to;
  }
  /** Calls `take` with each parcel in the cells within `reach` of a place, and its way there. */
  const about = (
    [x, y, z]: Way,
    reach: number,
    take: (i: number, dx: number, dy: number, dz: number, rr: number) => void,
  ) => {
    const span = (value: number) =>
      [Math.floor((value - reach) / WIDE), Math.floor((value + reach) / WIDE)] as const;
    const [x0, x1] = span(x);
    const [y0, y1] = span(y);
    const [z0, z1] = span(z);
    for (let c = z0; c <= z1; c++)
      for (let b = y0; b <= y1; b++)
        for (let a = x0; a <= x1; a++) {
          const cell =
            (((c + CELLS) % CELLS) * CELLS + ((b + CELLS) % CELLS)) * CELLS + ((a + CELLS) % CELLS);
          for (let k = starts[cell] as number; k < (starts[cell + 1] as number); k++) {
            const i = members[k] as number;
            const dx = nearer((at[i * 3] as number) - x);
            const dy = nearer((at[i * 3 + 1] as number) - y);
            const dz = nearer((at[i * 3 + 2] as number) - z);
            const rr = dx * dx + dy * dy + dz * dz;
            if (rr < reach * reach) take(i, dx, dy, dz, rr);
          }
        }
  };
  const found: Halo[] = [];
  for (let z = 0, k = 0; z < CELLS; z++) {
    for (let y = 0; y < CELLS; y++)
      for (let x = 0; x < CELLS; x++, k++) {
        const here = field[k] as number;
        if (here < 2.4 || !highest(field, x, y, z, here)) continue;
        let [cx, cy, cz] = [(x + 0.5) * WIDE, (y + 0.5) * WIDE, (z + 0.5) * WIDE];
        // It climbs to where most of them are.
        for (const reach of [1.3, 0.9, 0.7, 0.7]) {
          let [n, sx, sy, sz] = [0, 0, 0, 0];
          about([cx, cy, cz], reach, (_i, dx, dy, dz) => {
            n++;
            sx += dx;
            sy += dy;
            sz += dz;
          });
          if (n === 0) break;
          [cx, cy, cz] = [cx + sx / n, cy + sy / n, cz + sz / n];
        }
        let mass = 0;
        about([cx, cy, cz], 1.25, () => mass++);
        if (mass < FEWEST) continue;
        const radius = (mass / SETTLED) ** (1 / 3);
        found.push({
          at: [cx, cy, cz],
          mass,
          reach: 0.75 + 0.95 * radius,
          firm: smooth(FEWEST, FEWEST * 4, mass),
        });
      }
    if (z % 4 === 0) yield;
  }
  found.sort((a, b) => b.mass - a.mass);
  const of = new Int16Array(PARCELS).fill(-1);
  const hot = new Float32Array(PARCELS);
  const all: Halo[] = [];
  for (const halo of found) {
    // Two that have all but merged are one.
    let near = -1;
    let least = 1;
    about(halo.at, 0.8, (i, _dx, _dy, _dz, rr) => {
      if (rr < least) [least, near] = [rr, of[i] as number];
    });
    const held = all[near];
    if (held && Math.hypot(...held.at.map((c, k) => nearer(c - (halo.at[k] as number)))) < 0.8)
      continue;
    const which = all.length;
    all.push(halo);
    about(halo.at, halo.reach, (i) => {
      if (of[i] === -1) of[i] = which;
    });
    const heat = smooth(...HOT, halo.mass);
    if (heat > 0)
      about(halo.at, halo.reach * 2.1, (i, _dx, _dy, _dz, rr) => {
        const here = heat * (1 - smooth(0.7, 2.1, Math.sqrt(rr) / halo.reach));
        if (here > (hot[i] as number)) hot[i] = here;
      });
    if (which % 64 === 0) yield;
  }
  return { all, of, hot };
}

/** Whether no cell about one holds more. */
function highest(field: Float32Array, x: number, y: number, z: number, here: number): boolean {
  for (let c = -1; c <= 1; c++)
    for (let b = -1; b <= 1; b++)
      for (let a = -1; a <= 1; a++) {
        if (a === 0 && b === 0 && c === 0) continue;
        const k =
          (((z + c + CELLS) % CELLS) * CELLS + ((y + b + CELLS) % CELLS)) * CELLS +
          ((x + a + CELLS) % CELLS);
        if ((field[k] as number) > here) return false;
      }
  return true;
}
