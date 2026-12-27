import type { Way } from "./cosmicweb-eye.ts";
import { PARCELS, SIZE } from "./cosmicweb-gravity.ts";
import { smooth } from "./scene-noise.ts";
import type { Steps } from "./steps.ts";

/** How many parcels are done before it stops for breath. */
const BREATH = 8192;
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

/** Finds where matter has fallen together, the heaviest first. The `known` hearts of clumps
 * are looked at too, wherever they are: one that lies on the slope of another is no peak. */
export function* halosOf(at: Float32Array, known: readonly Way[] = []): Steps<Halos> {
  const cellOf = new Uint32Array(PARCELS);
  const starts = new Uint32Array(CELLS ** 3 + 1);
  /** A place within the cube: no parcel strays further than into the next one. */
  const within = (value: number) =>
    value < 0 ? value + SIZE : value >= SIZE ? value - SIZE : value;
  const place = (value: number) => Math.min(CELLS - 1, (within(value) / WIDE) | 0);
  for (let i = 0; i < PARCELS; i++) {
    const cell =
      (place(at[i * 3 + 2] as number) * CELLS + place(at[i * 3 + 1] as number)) * CELLS +
      place(at[i * 3] as number);
    cellOf[i] = cell;
    starts[cell + 1] = (starts[cell + 1] as number) + 1;
    if (i % BREATH === 0) yield;
  }
  let field = new Float32Array(CELLS ** 3);
  for (let k = 0; k < field.length; k++) {
    field[k] = starts[k + 1] as number;
    starts[k + 1] = (starts[k + 1] as number) + (starts[k] as number);
  }
  yield;
  const filled = starts.slice(0, CELLS ** 3);
  /** The parcels cell by cell, and where they are: what is looked at together lies together. */
  const members = new Uint32Array(PARCELS);
  const places = new Float32Array(PARCELS * 3);
  for (let i = 0; i < PARCELS; i++) {
    const cell = cellOf[i] as number;
    const k = filled[cell] as number;
    filled[cell] = k + 1;
    members[k] = i;
    places[k * 3] = within(at[i * 3] as number);
    places[k * 3 + 1] = within(at[i * 3 + 1] as number);
    places[k * 3 + 2] = within(at[i * 3 + 2] as number);
    if (i % BREATH === 0) yield;
  }
  yield;
  for (const stride of [1, CELLS, CELLS * CELLS]) {
    const to = new Float32Array(field.length);
    for (let line = 0; line < field.length; line += stride * CELLS) {
      for (let along = 0; along < CELLS; along++) {
        const start = line + along * stride;
        const before = along === 0 ? (CELLS - 1) * stride : -stride;
        const after = along === CELLS - 1 ? (1 - CELLS) * stride : stride;
        for (let k = start; k < start + stride; k++)
          to[k] =
            (field[k] as number) * 0.5 +
            ((field[k + before] as number) + (field[k + after] as number)) * 0.25;
        if (stride > CELLS && along % 8 === 0) yield;
      }
      if (line % (CELLS ** 2 * 8) === 0) yield;
    }
    field = to;
  }
  /** The parcels last found about a place, how far off each is, squared, and the sum of their
   * ways there. */
  const near = new Uint32Array(PARCELS);
  const off = new Float32Array(PARCELS);
  const ways = new Float64Array(3);
  /** Finds the parcels within `reach` of a place, and says how many there are. */
  const about = (x: number, y: number, z: number, reach: number): number => {
    const [x0, x1] = [Math.floor((x - reach) / WIDE), Math.floor((x + reach) / WIDE)];
    const [y0, y1] = [Math.floor((y - reach) / WIDE), Math.floor((y + reach) / WIDE)];
    const [z0, z1] = [Math.floor((z - reach) / WIDE), Math.floor((z + reach) / WIDE)];
    let [n, sx, sy, sz] = [0, 0, 0, 0];
    for (let c = z0; c <= z1; c++) {
      const cz = Math.floor(c / CELLS) * CELLS;
      const oz = cz * WIDE - z;
      for (let b = y0; b <= y1; b++) {
        const cy = Math.floor(b / CELLS) * CELLS;
        const oy = cy * WIDE - y;
        const row = ((c - cz) * CELLS + b - cy) * CELLS;
        for (let a = x0; a <= x1; a++) {
          const cx = Math.floor(a / CELLS) * CELLS;
          const ox = cx * WIDE - x;
          const end = starts[row + a - cx + 1] as number;
          for (let k = starts[row + a - cx] as number; k < end; k++) {
            const dx = (places[k * 3] as number) + ox;
            const dy = (places[k * 3 + 1] as number) + oy;
            const dz = (places[k * 3 + 2] as number) + oz;
            const rr = dx * dx + dy * dy + dz * dz;
            if (rr >= reach * reach) continue;
            near[n] = members[k] as number;
            off[n++] = rr;
            sx += dx;
            sy += dy;
            sz += dz;
          }
        }
      }
    }
    ways[0] = sx;
    ways[1] = sy;
    ways[2] = sz;
    return n;
  };
  const found: Halo[] = [];
  /** Climbs from a place to where most parcels are, and keeps the clump there. */
  const climb = (x: number, y: number, z: number, reaches: readonly number[]) => {
    let [cx, cy, cz] = [x, y, z];
    for (const reach of reaches) {
      const n = about(cx, cy, cz, reach);
      if (n === 0) break;
      cx += (ways[0] as number) / n;
      cy += (ways[1] as number) / n;
      cz += (ways[2] as number) / n;
    }
    const mass = about(cx, cy, cz, 1.25);
    if (mass < FEWEST) return;
    const radius = (mass / SETTLED) ** (1 / 3);
    found.push({
      at: [cx, cy, cz],
      mass,
      reach: 0.75 + 0.95 * radius,
      firm: smooth(FEWEST, FEWEST * 4, mass),
    });
  };
  for (const [x, y, z] of known) climb(within(x), within(y), within(z), [0.7, 0.7]);
  for (let z = 0, k = 0; z < CELLS; z++) {
    for (let y = 0; y < CELLS; y++)
      for (let x = 0; x < CELLS; x++, k++) {
        const here = field[k] as number;
        if (here < 2.4 || !highest(field, x, y, z, here)) continue;
        climb((x + 0.5) * WIDE, (y + 0.5) * WIDE, (z + 0.5) * WIDE, [1.3, 0.9, 0.7, 0.7]);
      }
    yield;
  }
  found.sort((a, b) => b.mass - a.mass);
  const of = new Int16Array(PARCELS).fill(-1);
  const hot = new Float32Array(PARCELS);
  const all: Halo[] = [];
  for (const halo of found) {
    // Two that have all but merged are one.
    let other = -1;
    let least = 1;
    for (let k = about(...halo.at, 0.8) - 1; k >= 0; k--)
      if ((off[k] as number) <= least) {
        least = off[k] as number;
        other = of[near[k] as number] as number;
      }
    const held = all[other];
    if (held && Math.hypot(...held.at.map((c, k) => nearer(c - (halo.at[k] as number)))) < 0.8)
      continue;
    const which = all.length;
    all.push(halo);
    for (let k = about(...halo.at, halo.reach) - 1; k >= 0; k--)
      if (of[near[k] as number] === -1) of[near[k] as number] = which;
    const heat = smooth(...HOT, halo.mass);
    if (heat > 0)
      for (let k = about(...halo.at, halo.reach * 2.1) - 1; k >= 0; k--) {
        const here = heat * (1 - smooth(0.7, 2.1, Math.sqrt(off[k] as number) / halo.reach));
        const i = near[k] as number;
        if (here > (hot[i] as number)) hot[i] = here;
      }
    if (heat > 0 || which % 16 === 0) yield;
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
