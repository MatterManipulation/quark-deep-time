import { pixelArt } from "@matter/ui";
import { smooth } from "./scene-noise.ts";
import type { Glints } from "./supernova-glints.ts";
import { KINDS, type Level, type Light } from "./supernova-sheet.ts";
import type { Ball } from "./supernova-stars.ts";

const { hash } = pixelArt;

/** One light runs in every square of so many pixels a side, over and over. */
const APART = 92;
/** From one run to its next, in ticks: the least, and how much more it may be. */
const RESTS = [150, 210] as const;
/** How far it goes in a tick, in pixels, and how far its light reaches ahead and trails. */
const GOES = [0.7, 1.1] as const;
const AHEAD = 9;
const TRAILS = [14, 26] as const;
/** How far each step along a thread goes, in pixels, and the fewest and most of them. */
const STEP = 2;
const STEPS = [9, 64] as const;
/** The ways a thread may bend at a step, in radians. */
const BENDS = [0, 0.3, -0.3, 0.62, -0.62] as const;
/** How bright gas must be for a light to be seen in it, and how much it must stand out from what
 * lies `BESIDE` it to be a thread. */
const BRIGHT = 0.16;
const STANDS_OUT = 1.45;
const BESIDE = 6;
/** How many steps in a row it may be lost for. */
const LOST = 3;
/** How near the edge of the stage it may come, in pixels. */
const EDGE = 4;
/** The pixels round a place on a thread, and how much of the light each has. */
const ROUND = [
  [0, 0, 1],
  [1, 0, 0.72],
  [-1, 0, 0.72],
  [0, 1, 0.72],
  [0, -1, 0.72],
  [1, 1, 0.45],
  [-1, 1, 0.45],
  [1, -1, 0.45],
  [-1, -1, 0.45],
  [2, 0, 0.25],
  [-2, 0, 0.25],
  [0, 2, 0.25],
  [0, -2, 0.25],
] as const;

/** A pixel of a thread: how far along it is, and how much of the light it has. */
interface Part {
  x: number;
  y: number;
  along: number;
  share: number;
}
interface Thread {
  parts: Part[];
  long: number;
}

/** Light that runs along the threads of the gas, here and there, mostly outward. */
export function runsOf(width: number, height: number) {
  const across = Math.max(1, Math.round(width / APART));
  const down = Math.max(1, Math.round(height / APART));
  const all = Array.from({ length: across * down }, (_, k) => ({
    left: ((k % across) * width) / across,
    top: (Math.floor(k / across) * height) / down,
    rests: RESTS[0] + RESTS[1] * hash(k, 231),
    beat: hash(k, 232),
    nth: Number.NaN,
    thread: undefined as Thread | undefined,
  }));

  const traced = ({ levels }: Light, ball: Ball, x: number, y: number, turn: number) => {
    const { wide, light } = levels[0] as Level;
    const isOut = (px: number, py: number) =>
      px < EDGE ||
      py < EDGE ||
      px >= width - EDGE ||
      py >= height - EDGE ||
      Math.hypot(px - ball.x, py - ball.y) < ball.radius;
    const sumAt = (px: number, py: number) => {
      const [xi, yi] = [Math.round(px), Math.round(py)];
      if (isOut(xi, yi)) return 0;
      const from = (yi * wide + xi) * KINDS;
      let sum = 0;
      for (let kind = 0; kind < KINDS; kind++) sum += light[from + kind] as number;
      return sum;
    };
    /** Whether a place is on a thread that goes a way. */
    const isThread = (px: number, py: number, lean: number) => {
      const [sx, sy] = [-Math.sin(lean) * BESIDE, Math.cos(lean) * BESIDE];
      // Where the stage or the star ends is no thread.
      if (isOut(px + sx, py + sy) || isOut(px - sx, py - sy)) return false;
      const beside = (sumAt(px + sx, py + sy) + sumAt(px - sx, py - sy)) / 2;
      return sumAt(px, py) > STANDS_OUT * beside;
    };
    // Up to the brightest place near by.
    let [px, py] = [x, y];
    let most = sumAt(px, py);
    for (let k = 0; k < 12; k++) {
      let [bx, by] = [px, py];
      for (let way = 0; way < 8; way++) {
        const lean = (way / 8) * Math.PI * 2;
        const [nx, ny] = [px + 2 * Math.cos(lean), py + 2 * Math.sin(lean)];
        const sum = sumAt(nx, ny);
        if (sum > most) [most, bx, by] = [sum, nx, ny];
      }
      if (bx === px && by === py) break;
      [px, py] = [bx, by];
    }
    if (most < BRIGHT) return;
    // The way it is brightest, and of its two ends the outer one, as a rule.
    let lean = 0;
    let best = 0;
    for (let way = 0; way < 12; way++) {
      const own = (way / 12) * Math.PI;
      let sum = 0;
      for (const far of [-7, -5, -3, 3, 5, 7])
        sum += sumAt(px + far * Math.cos(own), py + far * Math.sin(own));
      if (sum > best) [best, lean] = [sum, own];
    }
    if (!isThread(px, py, lean)) return;
    const outward = Math.cos(lean) * (px - ball.x) + Math.sin(lean) * (py - ball.y) > 0;
    if (outward !== turn < 0.8) lean += Math.PI;
    const parts = new Map<number, Part>();
    let step = 0;
    let lost = 0;
    for (; step < STEPS[1]; step++) {
      for (const [dx, dy, share] of ROUND) {
        const [qx, qy] = [Math.round(px) + dx, Math.round(py) + dy];
        const pixel = qy * width + qx;
        if ((parts.get(pixel)?.share ?? 0) < share)
          parts.set(pixel, { x: qx, y: qy, along: step * STEP, share });
      }
      let next = 0;
      let bent = lean;
      for (const bend of BENDS) {
        const [cos, sin] = [Math.cos(lean + bend), Math.sin(lean + bend)];
        const sum =
          (sumAt(px + STEP * cos, py + STEP * sin) +
            sumAt(px + 2 * STEP * cos, py + 2 * STEP * sin)) *
          (1 - 0.18 * Math.abs(bend));
        if (sum > next) [next, bent] = [sum, lean + bend];
      }
      if (next / 2 < Math.max(BRIGHT * 0.6, most * 0.22)) break;
      lean = bent;
      lost = isThread(px, py, lean) ? 0 : lost + 1;
      if (lost > LOST) break;
      px += STEP * Math.cos(lean);
      py += STEP * Math.sin(lean);
    }
    return step < STEPS[0] ? undefined : { parts: [...parts.values()], long: step * STEP };
  };

  return {
    /** Follows the threads anew, for the picture is another. */
    forget() {
      for (const run of all) run.nth = Number.NaN;
    },
    draw(light: Light, tick: number, ball: Ball, glints: Glints) {
      for (let k = 0; k < all.length; k++) {
        const run = all[k] as (typeof all)[number];
        const time = tick / run.rests + run.beat;
        const nth = Math.floor(time);
        const seed = nth % 65536;
        if (run.nth !== nth) {
          run.nth = nth;
          run.thread = undefined;
          for (let go = 0; go < 5 && !run.thread; go++)
            run.thread = traced(
              light,
              ball,
              run.left + (hash(k, seed * 5 + go) * width) / across,
              run.top + (hash(k + 977, seed * 5 + go) * height) / down,
              hash(k, seed + 13),
            );
        }
        if (!run.thread) continue;
        const { parts, long } = run.thread;
        const trails = TRAILS[0] + TRAILS[1] * hash(k, seed + 19);
        // Fast enough to have faded at the thread's end before the next one starts.
        const goes = Math.max(
          GOES[0] + GOES[1] * hash(k, seed + 17),
          (long + 2 * AHEAD + 3 * trails) / run.rests,
        );
        const head = (time - nth) * run.rests * goes - AHEAD * 2;
        if (head > long + trails * 4) continue;
        const strong = 0.45 + 2.3 * hash(k, seed + 23) ** 2;
        for (const { x, y, along, share } of parts) {
          const past = head - along;
          if (past < -2 * AHEAD || past > trails * 4) continue;
          const near = past < 0 ? Math.exp(-((past / AHEAD) ** 2)) : Math.exp(-past / trails);
          const ends = smooth(0, 16, along) * smooth(long, long - 22, along);
          const gives = strong * share * near * ends;
          if (gives > 0.03) glints.swell(x, y, gives);
        }
      }
    },
  };
}
