import { pixelArt } from "@matter/ui";
import { smooth } from "./noise.ts";

const { hash } = pixelArt;

/** The Galaxy's glimmer: lights that swell and fade over a few seconds, each in its own
 * time and at its own strength, laid over the picture as so much more light. What
 * shows at a tick follows from the tick alone, so a picture looks the same however long
 * it has run. */

/** One kind of light: how often each comes, how long it is seen, in ticks, and the
 * share of that in which it swells. */
export interface Glimmer {
  salt: number;
  every: number;
  lasts: readonly [number, number];
  swells: number;
  /** How much rarer strong ones are than faint ones. */
  uneven: number;
}
/** So many lights of a kind. Calls `show` for each one that is seen at a tick, with
 * which of its times this is and how bright it is, 0–1. What it does next is worked out
 * once each time, for most are dark at any moment. */
export function createGlimmers(kind: Glimmer, count: number) {
  const { salt, every, lasts, swells, uneven } = kind;
  const [from, begins, long, strong] = [0, 0, 0, 0].map(() =>
    new Float64Array(count).fill(Number.NaN),
  ) as [Float64Array, Float64Array, Float64Array, Float64Array];
  const turns = new Int32Array(count);
  return (tick: number, show: (n: number, turn: number, light: number) => void) => {
    for (let n = 0; n < count; n++) {
      const into = tick - (from[n] as number);
      if (!(into >= 0 && into < every)) {
        const own = salt + n * 4;
        const shift = Math.floor(hash(own, 1) * every);
        const turn = Math.floor((tick + shift) / every);
        const cast = (k: number) => hash(own + k, turn % 1e6);
        from[n] = turn * every - shift;
        turns[n] = turn % 1e6;
        long[n] = lasts[0] + (lasts[1] - lasts[0]) * cast(1);
        begins[n] = (from[n] as number) + (every - (long[n] as number)) * cast(2);
        strong[n] = 0.15 + 0.85 * cast(3) ** uneven;
      }
      const age = (tick - (begins[n] as number)) / (long[n] as number);
      if (age <= 0 || age >= 1) continue;
      const light = smooth(0, swells, age) * (1 - smooth(swells, 1, age));
      show(n, turns[n] as number, light * (strong[n] as number));
    }
  };
}

/** The light laid over each pixel, and in which of the picture's inks' own colour, as
 * they were last lit: `calm` of it at a pixel, 0–1. `dirty` hears of each pixel whose
 * light changes. */
export function createShine(
  width: number,
  height: number,
  calm: (pixel: number) => number,
  dirty: { add(pixel: number): unknown },
) {
  const share = new Float32Array(width * height);
  /** The ink whose bright form it shines in, or 0 for that of what is under it. */
  const hue = new Uint8Array(width * height);
  let lit: number[] = [];
  const lay = (x: number, y: number, bright: number, ink: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height || bright < 0.03) return;
    const pixel = y * width + x;
    const light = Math.min(1, bright * calm(pixel));
    // Where two meet, the stronger shows.
    if (light <= (share[pixel] as number)) return;
    if (share[pixel] === 0) lit.push(pixel);
    share[pixel] = light;
    hue[pixel] = ink;
    dirty.add(pixel);
  };
  return {
    share,
    hue,
    /** Puts out what was lit, for the next tick's lights. */
    clear() {
      for (const pixel of lit) {
        share[pixel] = 0;
        dirty.add(pixel);
      }
      lit = [];
    },
    /** A point of light at (`fx`, `fy`), its arms up to `reach` long where it is strong. */
    point(fx: number, fy: number, light: number, ink = 0, reach = 1) {
      const [x, y] = [Math.floor(fx), Math.floor(fy)];
      lay(x, y, light, ink);
      for (let step = 1; step <= reach; step++) {
        const arm = 0.6 * (light - 0.4) * (1 - (step - 1) / reach);
        lay(x + step, y, arm, ink);
        lay(x - step, y, arm, ink);
        lay(x, y + step, arm, ink);
        lay(x, y - step, arm, ink);
      }
    },
  };
}
