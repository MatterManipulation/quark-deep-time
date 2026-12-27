import { CELL, CELLS, FINE, MIDDLE } from "./island-land.ts";
import type { Light } from "./island-light.ts";
import { layered, once, smooth } from "./scene-noise.ts";

const lerp = (from: number, to: number, by: number) => from + (to - from) * by;

/** Noise at many sizes, 0–1, baked once and tiled: the sea asks for it a million times. */
const BAKED = 256;
const baked = once(() => {
  const table = new Float32Array(BAKED * BAKED);
  for (let y = 0, i = 0; y < BAKED; y++)
    for (let x = 0; x < BAKED; x++, i++) table[i] = layered(x / 8, y / 8, 32, 4, 5);
  return table;
});
/** Baked noise at a place in its own cells, eased between them. */
export function grain(x: number, y: number): number {
  const table = baked();
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const x0 = xi & 255;
  const x1 = (xi + 1) & 255;
  const r0 = (yi & 255) << 8;
  const r1 = ((yi + 1) & 255) << 8;
  const a = table[r0 + x0] as number;
  const b = table[r1 + x0] as number;
  const top = a + ((table[r0 + x1] as number) - a) * fx;
  return top + (b + ((table[r1 + x1] as number) - b) * fx - top) * fy;
}

/** Where the eye is and how it sees: lengths in kilometres, `focal` in art pixels. */
export interface Eye {
  width: number;
  height: number;
  focal: number;
  /** The horizon's row and the column straight ahead. */
  horizon: number;
  ahead: number;
  /** How high the eye is. */
  up: number;
}
/** Where the middle of an island lies from the eye: how far ahead, and how far right. */
export interface Place {
  back: number;
  aside: number;
}

/** The land as the eye sees it: for each pixel the place on the map, and how far it is.
 * `far` is 0 where there is none. */
export interface Seen {
  k: Float32Array;
  j: Float32Array;
  far: Float32Array;
  /** How far a neighbour island is where one shows, and 0 elsewhere. */
  beyond: Float32Array;
}

/** Looks along columns `from` to `to` from near to far, and keeps what rises over what is
 * before it. `land` is the fine map. */
export function look(
  from: number,
  to: number,
  eye: Eye,
  { back, aside }: Place,
  land: Float32Array,
  seen: Seen,
) {
  const { width, height, focal, horizon, ahead, up } = eye;
  const reach = MIDDLE * CELL;
  const near = Math.max(0.8, back - reach + CELL * 2);
  const last = back + reach - CELL * 2;
  for (let column = from; column < to; column++) {
    for (let at = column; at < seen.far.length; at += width) seen.far[at] = seen.beyond[at] = 0;
    const slope = (column + 0.5 - ahead) / focal;
    let top = height;
    let kWas = 0;
    let jWas = 0;
    let rowWas = height;
    let farWas = 0;
    let dry = false;
    // Steps are finest near the eye, where the most of the picture is.
    for (let far = near; far < last; far += CELL * (0.16 + 0.03 * far)) {
      const k = (slope * far - aside) / CELL + MIDDLE;
      const j = (far - back) / CELL + MIDDLE;
      if (k < 1 || k >= CELLS - 2) {
        dry = false;
        continue;
      }
      const x = k * 2 + 0.5;
      const y = j * 2 + 0.5;
      const i = (y | 0) * FINE + (x | 0);
      const a = land[i] as number;
      const c = land[i + FINE] as number;
      if (a < 0 && c < 0 && !dry) continue;
      const fx = x - (x | 0);
      const n = a + ((land[i + 1] as number) - a) * fx;
      const f = c + ((land[i + FINE + 1] as number) - c) * fx;
      const high = n + (f - n) * (y - (y | 0));
      const row = horizon + (focal * (up - Math.max(0, high))) / far;
      if (high > 0 && row < top) {
        const foot = dry ? rowWas : horizon + (focal * up) / far;
        const start = Math.min(height - 1, Math.ceil(Math.min(top, foot)) - 1);
        const end = Math.max(0, Math.ceil(row));
        for (let y = start; y >= end; y--) {
          const by = foot - row > 0.01 ? Math.min(1, Math.max(0, (foot - y) / (foot - row))) : 1;
          const at = y * width + column;
          seen.k[at] = dry ? kWas + (k - kWas) * by : k;
          seen.j[at] = dry ? jWas + (j - jWas) * by : j;
          seen.far[at] = dry ? farWas + (far - farWas) * by : far;
        }
      }
      if (row < top) top = row;
      dry = high > 0;
      kWas = k;
      jWas = j;
      farWas = far;
      rowWas = row;
    }
  }
}

/** How much of the sun or moon reaches each cell, 0–1, and in `roof` how high over the sea its
 * light passes there: a shadow is carried from cell to cell away
 * from the sun, falling as fast as its light does. */
export function shade(
  land: Float32Array,
  [x, y, z]: Light["lamp"],
  lit: Float32Array,
  roof: Float32Array,
) {
  const flat = Math.hypot(x, z);
  if (y <= 0.002) {
    lit.fill(0);
    return;
  }
  const alongX = Math.abs(x) > Math.abs(z);
  const lead = alongX ? x : z;
  const side = (alongX ? z : x) / Math.abs(lead);
  const fall = (y / flat) * CELL * Math.hypot(1, side);
  roof.fill(-9);
  const [by, across] = alongX ? [1, CELLS] : [CELLS, 1];
  const soft = 0.02 + 0.03 * (1 - y);
  for (let step = 1; step < CELLS; step++) {
    const at = lead > 0 ? CELLS - 1 - step : step;
    const from = lead > 0 ? by : -by;
    for (let n = 0; n < CELLS; n++) {
      const i = at * by + n * across;
      const other = n + side;
      const lower = Math.min(CELLS - 1, Math.max(0, Math.floor(other)));
      const upper = Math.min(CELLS - 1, lower + 1);
      const part = Math.min(1, Math.max(0, other - lower));
      const a = at * by + lower * across + from;
      const b = at * by + upper * across + from;
      const over =
        lerp(
          Math.max(roof[a] as number, land[a] as number),
          Math.max(roof[b] as number, land[b] as number),
          part,
        ) - fall;
      roof[i] = Math.max(-0.05, over);
      lit[i] = 1 - smooth(-soft * 0.2, soft, over - Math.max(0, land[i] as number));
    }
  }
}
