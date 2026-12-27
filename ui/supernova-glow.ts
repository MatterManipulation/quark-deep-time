import { value3 } from "./supernova-noise.ts";

/** How far apart the places are that the glow is worked out for, in pixels. */
export const CELL = 8;
/** How many ticks it takes to work them all out once. */
const TICKS = 16;
/** The swells in it: how wide each is in pixels, how many ticks it takes to come or go, and how
 * much of the glow it is. They change little while the picture is painted once, or it would show
 * as a mesh. */
const SWELLS = [
  { wide: 84, ticks: 300, share: 1 },
  { wide: 37, ticks: 210, share: 0.7 },
] as const;
/** How much brighter or fainter it makes the gas at the most. */
const MOST = 0.42;
/** The way its grid is turned, so that no swell lies level. */
const [COS, SIN] = [Math.cos(0.55), Math.sin(0.55)] as const;

/** How the light of all the gas swells and sinks, here and there, each place in its own time. */
export interface Glow {
  /** How much of its light the gas gives at each place, `across` of them to a row. */
  field: Float32Array;
  across: number;
  /** Works out the next few rows, or `all` of them. */
  moveOn(tick: number, all: boolean): void;
  /** How much of its light a pixel gives. */
  at(x: number, y: number): number;
}

export function glowOf(width: number, height: number): Glow {
  const across = Math.ceil(width / CELL) + 1;
  const down = Math.ceil(height / CELL) + 1;
  const field = new Float32Array(across * down).fill(1);
  const some = Math.ceil(down / TICKS);
  let next = 0;
  return {
    field,
    across,
    moveOn(tick, all) {
      for (let k = all ? down : some; k > 0; k--) {
        for (let i = 0; i < across; i++) {
          const x = (i * COS + next * SIN) * CELL;
          const y = (next * COS - i * SIN) * CELL;
          let sum = 0;
          for (const [seed, { wide, ticks, share }] of SWELLS.entries())
            sum += share * value3(x / wide, y / wide, tick / ticks, 190 + seed);
          field[next * across + i] = 1 + MOST * Math.max(-1, Math.min(1, 1.9 * sum));
        }
        next = (next + 1) % down;
      }
    },
    at(x, y) {
      const [xi, yi] = [Math.floor(x / CELL), Math.floor(y / CELL)];
      const [fx, fy] = [x / CELL - xi, y / CELL - yi];
      const i = yi * across + xi;
      return (
        ((field[i] as number) * (1 - fx) + (field[i + 1] as number) * fx) * (1 - fy) +
        ((field[i + across] as number) * (1 - fx) + (field[i + across + 1] as number) * fx) * fy
      );
    },
  };
}
