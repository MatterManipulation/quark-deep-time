import { roundAt } from "./newworlds-disc.ts";
import { type Eye, seen } from "./newworlds-view.ts";
import type { Plate } from "./newworlds-worlds.ts";
import { smooth } from "./scene-noise.ts";
import type { Steps } from "./steps.ts";

/** How fast the disc goes by is worked out for blocks of this many pixels. */
const BLOCK = 4;
/** The lanes lie this high for how far out they are, and out here the flow has died away:
 * further out the disc's detail stands. */
const HIGH = 0.05;
const ENDS = { from: 0.28, to: 0.52 } as const;
/** What moves less than this in a tick, in pixels, stands. */
const LEAST = 0.004;
/** One pixel in every block is moved on each tick, so that none jumps with its neighbours: in
 * which order they are, by how far right and down. */
const PLACES = [0, 10, 2, 8, 5, 15, 7, 13, 1, 11, 3, 9, 4, 14, 6, 12].map(
  (at) => [at % BLOCK, Math.floor(at / BLOCK)] as const,
);
export const PARTS = BLOCK * BLOCK;
/** How far the corner of each block goes in a tick, in pixels, and whether any of it does. */
export interface Field {
  goes: Float32Array;
  moves: Uint8Array;
}
/** A picture, and how many ticks it is since the moment that is of. */
export interface Carried {
  plate: Plate;
  since: number;
}

/** Something the flow goes round, such as a world in the disc. */
export interface Stands {
  x: number;
  y: number;
  size: number;
}

/** The turning of the disc, as it goes by on the stage: it carries the light of a picture on
 * from the moment that was worked out for, so that the inner lanes overtake the outer. */
export function makeFlow(width: number, height: number) {
  const across = Math.ceil(width / BLOCK) + 1;
  const high = Math.ceil(height / BLOCK) + 1;
  const fieldOf = (): Field => ({
    goes: new Float32Array(across * high * 2),
    moves: new Uint8Array(across * high),
  });

  /** Works out how the disc goes by in a picture. */
  function* aim(
    { goes, moves }: Field,
    eye: Eye,
    much: number,
    stands: readonly Stands[],
  ): Steps<void> {
    goes.fill(0);
    moves.fill(0);
    if (much <= 0) return;
    const { from, star, lens, on, right, up } = eye;
    for (let row = 0; row < high; row++) {
      if (row % 8 === 0) yield;
      for (let column = 0; column < across; column++) {
        const [px, py] = [column * BLOCK - star.x, star.y - row * BLOCK];
        const [dx, dy, dz] = [0, 1, 2].map(
          (k) => (on[k] as number) * lens + (right[k] as number) * px + (up[k] as number) * py,
        ) as [number, number, number];
        if (dz >= -1e-3) continue;
        // Where this sight meets the lanes, whose height depends on how far out that is.
        let [x, y, out] = [0, 0, 0];
        for (let k = 0; k < 4; k++) {
          const s = (HIGH * out - from.z) / dz;
          [x, y] = [from.x + dx * s, from.y + dy * s];
          out = Math.hypot(x, y);
        }
        if (out > ENDS.to || out < 0.01) continue;
        const by = roundAt(out);
        const [here, there] = [0, by].map((turn) =>
          seen(eye, x - y * turn, y + x * turn, HIGH * out),
        ) as [Stands & { far: number }, Stands & { far: number }];
        let share = much * smooth(ENDS.to, ENDS.from, out) * smooth(0.015, 0.05, out);
        for (const one of stands)
          share *= smooth(
            one.size,
            one.size * 2 + 6,
            Math.hypot(column * BLOCK - one.x, row * BLOCK - one.y),
          );
        const at = row * across + column;
        goes[at * 2] = (there.x - here.x) * share;
        goes[at * 2 + 1] = (there.y - here.y) * share;
      }
    }
    for (let row = 0; row < high - 1; row++)
      for (let column = 0; column < across - 1; column++) {
        const at = row * across + column;
        const most = [0, 1, across, across + 1].reduce(
          (sum, by) =>
            Math.max(
              sum,
              Math.abs(goes[(at + by) * 2] as number) + Math.abs(goes[(at + by) * 2 + 1] as number),
            ),
          0,
        );
        moves[at] = most > LEAST ? 1 : 0;
      }
  }

  /** Whether the flow moves a pixel. */
  const isMoved = ({ moves }: Field, x: number, y: number) =>
    moves[Math.floor(y / BLOCK) * across + Math.floor(x / BLOCK)] === 1;

  /** Carries one part in `PARTS` of the pixels on, and calls `put` with their light: that of
   * `now`, or as far as `melted` is short of 1, of the picture before it. */
  const carry = (
    { goes, moves }: Field,
    part: number,
    hides: Uint8Array,
    now: Carried,
    was: Carried,
    melted: number,
    put: (at: number, light: number, warm: number, x: number, y: number) => void,
  ) => {
    const [ox, oy] = PLACES[part] as (typeof PLACES)[number];
    let light = 0;
    let warm = 0;
    /** Adds what comes to a pixel in a picture, `ox` and `oy` from where it is. */
    const take = (plate: Plate, x: number, y: number, ox: number, oy: number, share: number) => {
      const sx = Math.max(0, Math.min(width - 1.01, x - ox));
      const sy = Math.max(0, Math.min(height - 1.01, y - oy));
      const xi = sx | 0;
      const yi = sy | 0;
      let from = yi * width + xi;
      let fx = sx - xi;
      let fy = sy - yi;
      // What is near does not flow along.
      if (hides[from] !== 0 || hides[from + width + 1] !== 0) {
        from = y * width + x;
        fx = fy = 0;
      }
      const d = fx * fy * share;
      const b = fx * share - d;
      const c = fy * share - d;
      const a = share - b - c - d;
      const one = plate.light;
      const two = plate.warm;
      const under = from + width;
      light +=
        (one[from] as number) * a +
        (one[from + 1] as number) * b +
        (one[under] as number) * c +
        (one[under + 1] as number) * d;
      warm +=
        (two[from] as number) * a +
        (two[from + 1] as number) * b +
        (two[under] as number) * c +
        (two[under + 1] as number) * d;
    };
    // How much each corner of a block tells here.
    const d = (ox * oy) / (BLOCK * BLOCK);
    const b = ox / BLOCK - d;
    const c = oy / BLOCK - d;
    const a = 1 - b - c - d;
    for (let row = 0; row < high - 1; row++) {
      const y = row * BLOCK + oy;
      if (y >= height) break;
      for (let column = 0; column < across - 1; column++) {
        const block = row * across + column;
        if (moves[block] === 0) continue;
        const x = column * BLOCK + ox;
        const at = y * width + x;
        if (x >= width || hides[at] !== 0) continue;
        const p = block * 2;
        const q = p + across * 2;
        const gx =
          (goes[p] as number) * a +
          (goes[p + 2] as number) * b +
          (goes[q] as number) * c +
          (goes[q + 2] as number) * d;
        const gy =
          (goes[p + 1] as number) * a +
          (goes[p + 3] as number) * b +
          (goes[q + 1] as number) * c +
          (goes[q + 3] as number) * d;
        light = 0;
        warm = 0;
        take(now.plate, x, y, gx * now.since, gy * now.since, melted);
        if (melted < 1) take(was.plate, x, y, gx * was.since, gy * was.since, 1 - melted);
        put(at, light, warm, x, y);
      }
    }
  };
  return { fieldOf, aim, isMoved, carry };
}
