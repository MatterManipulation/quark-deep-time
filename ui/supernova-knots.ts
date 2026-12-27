import { pixelArt } from "@matter/ui";
import { smooth } from "./scene-noise.ts";
import { KINDS, type Level, type Light } from "./supernova-sheet.ts";

const { hash } = pixelArt;
/** One place in this many pixels where a knot may light. */
const APART = 80;
/** How bright gas must be for a knot in it. */
const BRIGHT = 0.3;
/** How much brighter it is than what lies so many pixels away: smooth gas has no knots. */
const STANDS_OUT = 1.6;
const AWAY = 4;
/** How many ticks a knot takes from one lighting to the next, at least. */
const RESTS = 420;
/** Its nearest pixels, and how much of its light each has. */
const ROUND = [
  [0, 0, 1],
  [1, 0, 0.45],
  [-1, 0, 0.45],
  [0, 1, 0.45],
  [0, -1, 0.45],
] as const;

type Ink = (light: Float32Array, at: number, dither: number) => number;

/** Knots in the gas that light one after another as the shock runs into them, and fade. */
export function knotsOf(width: number, height: number, words: Uint32Array, ink: Ink) {
  const all = Array.from({ length: Math.round((width * height) / APART) }, (_, k) => ({
    x: AWAY + Math.floor(hash(k, 201) * (width - 2 * AWAY)),
    y: AWAY + Math.floor(hash(k, 202) * (height - 2 * AWAY)),
    rests: RESTS * (1 + 2 * hash(k, 203)),
    beat: hash(k, 204),
    lit: false,
  }));
  const spot = new Float32Array(KINDS);
  /** Paints those that shine now over the picture in `light`, and `much` of their light. */
  return ({ levels }: Light, tick: number, much: number) => {
    const { wide, light } = levels[0] as Level;
    for (const knot of all) {
      const at = ((tick % 1e7) / knot.rests + knot.beat) % 1;
      // Quick to light, slow to fade.
      const rises = at < 0.13 ? much * smooth(0, 0.03, at) * smooth(0.13, 0.03, at) : 0;
      if (rises < 0.01 && !knot.lit) continue;
      const own = (knot.y * wide + knot.x) * KINDS;
      const sumAt = (dx: number, dy: number) => {
        const from = own + (dy * wide + dx) * KINDS;
        let sum = 0;
        for (let k = 0; k < KINDS; k++) sum += light[from + k] as number;
        return sum;
      };
      const round = (sumAt(-AWAY, 0) + sumAt(AWAY, 0) + sumAt(0, -AWAY) + sumAt(0, AWAY)) / 4;
      const isKnot = sumAt(0, 0) > Math.max(BRIGHT, STANDS_OUT * round);
      if (!isKnot && !knot.lit) continue;
      const shine = isKnot ? rises : 0;
      knot.lit = shine >= 0.01;
      for (const [dx, dy, share] of ROUND) {
        const [x, y] = [knot.x + dx, knot.y + dy];
        const from = (y * wide + x) * KINDS;
        const more = 1 + 4.5 * shine * share;
        for (let k = 0; k < KINDS; k++) spot[k] = (light[from + k] as number) * more;
        words[y * width + x] = ink(spot, 0, pixelArt.threshold(x, y));
      }
    }
  };
}
