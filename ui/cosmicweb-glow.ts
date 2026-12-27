import type { Steps } from "./steps.ts";

/** Light gathered in buffers each half as fine as the one before, so that a parcel of any
 * softness costs the same: a soft one goes to a coarse buffer, which is smoothed on its way
 * to the finest. */
export interface Glow {
  /** The buffer for light `softness` pixels wide. */
  level(softness: number): Level;
  clear(): void;
  /** Smooths it all into the finest buffers. */
  gather(): Steps<void>;
  light: Float32Array;
  /** Light times how warm it is, 0 to 1. */
  warm: Float32Array;
}

const LEVELS = 7;
/** A border of pixels round each buffer, for what lies half outside. */
const EDGE = 2;

/** One buffer, its cells some pixels wide. */
export class Level {
  readonly across: number;
  readonly down: number;
  /** Its light and how warm that is, by turns: what is used together lies together. */
  readonly lit: Float32Array;
  readonly #finer: number;
  constructor(width: number, height: number, cell: number) {
    this.across = Math.ceil(width / cell) + EDGE * 2;
    this.down = Math.ceil(height / cell) + EDGE * 2;
    this.lit = new Float32Array(this.across * this.down * 2);
    this.#finer = 1 / cell;
  }
  /** Adds light about a place, in pixels of the picture. */
  add(x: number, y: number, much: number, heat: number) {
    const finer = this.#finer;
    const across = this.across;
    const px = x * finer - 0.5 + EDGE;
    const py = y * finer - 0.5 + EDGE;
    if (!(px >= 0 && py >= 0 && px < across - 1 && py < this.down - 1)) return;
    const x0 = Math.trunc(px);
    const y0 = Math.trunc(py);
    const fx = px - x0;
    const fy = py - y0;
    const i = (y0 * across + x0) * 2;
    const k = i + across * 2;
    const share = much * finer * finer;
    const low = share * fy;
    const high = share - low;
    const { lit } = this;
    const a = high * (1 - fx);
    const b = high * fx;
    const c = low * (1 - fx);
    const d = low * fx;
    lit[i] = (lit[i] as number) + a;
    lit[i + 1] = (lit[i + 1] as number) + a * heat;
    lit[i + 2] = (lit[i + 2] as number) + b;
    lit[i + 3] = (lit[i + 3] as number) + b * heat;
    lit[k] = (lit[k] as number) + c;
    lit[k + 1] = (lit[k + 1] as number) + c * heat;
    lit[k + 2] = (lit[k + 2] as number) + d;
    lit[k + 3] = (lit[k + 3] as number) + d * heat;
  }
}

export function glowOf(width: number, height: number): Glow {
  const levels = Array.from({ length: LEVELS }, (_, k) => new Level(width, height, 2 ** k));
  /** Adds a buffer to the one twice as fine, each cell spread 1 3 3 1 both ways. */
  function* spread(from: Level, to: Level): Steps<void> {
    for (let y = 0; y < to.down; y++) {
      const fy = (y - EDGE + 0.5) / 2 - 0.5 + EDGE;
      const y0 = Math.max(0, Math.min(from.down - 2, Math.floor(fy)));
      const by = Math.min(1, Math.max(0, fy - y0));
      const above = y0 * from.across;
      const below = above + from.across;
      const row = y * to.across;
      for (let x = 0; x < to.across; x++) {
        // Even pixels lie a quarter past a coarse cell's middle, odd ones three quarters.
        const cx = (x + EDGE - 1) >> 1;
        const bx = (x & 1) === 0 ? 0.75 : 0.25;
        const x1 = cx + 1 < from.across ? cx + 1 : cx;
        const w00 = (1 - by) * (1 - bx);
        const w01 = (1 - by) * bx;
        const w10 = by * (1 - bx);
        const w11 = by * bx;
        for (let part = 0; part < 2; part++)
          to.lit[(row + x) * 2 + part] =
            (to.lit[(row + x) * 2 + part] as number) +
            (from.lit[(above + cx) * 2 + part] as number) * w00 +
            (from.lit[(above + x1) * 2 + part] as number) * w01 +
            (from.lit[(below + cx) * 2 + part] as number) * w10 +
            (from.lit[(below + x1) * 2 + part] as number) * w11;
      }
      if (y % 64 === 0) yield;
    }
  }
  const finest = levels[0] as Level;
  const light = new Float32Array(width * height);
  const warm = new Float32Array(width * height);
  return {
    light,
    warm,
    level(softness) {
      const doublings = Math.log2(Math.max(1, softness));
      return levels[Math.min(LEVELS - 1, Math.floor(doublings))] as Level;
    },
    clear() {
      for (const level of levels) level.lit.fill(0);
    },
    *gather() {
      for (let k = LEVELS - 1; k > 0; k--)
        yield* spread(levels[k] as Level, levels[k - 1] as Level);
      for (let y = 0; y < height; y++) {
        const from = ((y + EDGE) * finest.across + EDGE) * 2;
        for (let x = 0; x < width; x++) {
          light[y * width + x] = finest.lit[from + x * 2] as number;
          warm[y * width + x] = finest.lit[from + x * 2 + 1] as number;
        }
      }
      yield;
    },
  };
}
