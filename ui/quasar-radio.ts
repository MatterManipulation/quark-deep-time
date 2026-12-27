import type { Aim } from "./quasar-aim.ts";
import { glowing, old } from "./quasar-day.ts";
import { AGES, GLOWS } from "./quasar-inks.ts";
import { FINE, lags } from "./quasar-lobes.ts";
import { GRID } from "./quasar-lobes-table.ts";
import type { View } from "./quasar-view.ts";
import { smooth } from "./scene-noise.ts";

/** How many ticks the lobes take to sway once, and how far, in pixels. */
const SWAY = { ticks: 1500, far: 1.3 } as const;
/** The lobes' gas runs on: how many ticks a brighter stretch takes to reach where the one
 * before it was, and how much brighter it is; old gas, which is dim, swings by more. */
const RUNS = { ticks: 800, much: 0.28, aged: 0.26 } as const;
/** How many places of a lobe's fine grid its length is. */
const PLACES = FINE.wide / (GRID.wide * GRID.step);

/** A sine by a table: `TURN` steps round. */
const TURN = 1024;
const SINE = Float32Array.from({ length: TURN }, (_, k) => Math.sin((k / TURN) * Math.PI * 2));
export const sine = (turns: number) =>
  SINE[((turns - Math.floor(turns)) * TURN) & (TURN - 1)] as number;

/** The same for what comes and goes unevenly, -1 to 1. */
const GUST = Float32Array.from({ length: TURN }, (_, k) => {
  const at = (k / TURN) * Math.PI * 2;
  return 0.82 * Math.sin(at) + 0.18 * Math.sin(2 * at + 1.9);
});
const gust = (turns: number) => GUST[((turns - Math.floor(turns)) * TURN) & (TURN - 1)] as number;

/** The lobes' light, as a radio telescope sees it, a row of pixels at a time, in the colours
 * of `glow`. */
export function radioOf({ width, lens }: View, glow: Float32Array) {
  /** The lobes' light in a row: three numbers a pixel, and how strong it is, 0 to 1. */
  const radio = new Float32Array(width * 3);
  const level = new Float32Array(width);
  const gatherRow = (y: number, { tick, hour, eye, lobes }: Aim) => {
    radio.fill(0);
    level.fill(0);
    const { cx, cy, away } = eye;
    const lag = lags.get();
    const turn = (tick % SWAY.ticks) / SWAY.ticks;
    const sway = SWAY.far * sine(y * 0.007 + turn);
    const run = (tick % RUNS.ticks) / RUNS.ticks;
    const [aged, power] = [old(hour), glowing(hour) * (1 - 0.35 * old(hour))];
    if (power <= 0) return;
    const runs = RUNS.much + RUNS.aged * aged;
    const dy = y + 0.5 - cy;
    for (const { way, mirror, between, front, base } of lobes) {
      const [{ light: l }, { light: m }, by] = between;
      const scale = PLACES / (front - base);
      const [startX, startY] = [-base * scale - GRID.from * PLACES - 0.5, FINE.high / 2 - 0.5];
      // Only the part of the row that its length covers, as far as it is before us.
      const seen = (a: number) =>
        (lens * way.aside * a) / Math.max(away * 0.1, away - way.toward * a);
      const ends = [seen(-startX / scale), seen((FINE.wide - startX) / scale)].map(
        (p) => (p - dy * way.dy) / way.dx + cx,
      ) as [number, number];
      const from = Math.max(0, Math.floor(Math.min(...ends)) - 4);
      const to = Math.min(width, Math.ceil(Math.max(...ends)) + 4);
      for (let x = from; x < to; x++) {
        const dx = x + 0.5 - cx + sway;
        const side = SWAY.far * sine(x * 0.006 - turn);
        const p = dx * way.dx + (dy + side) * way.dy;
        const below = lens * way.aside + p * way.toward;
        if (below <= 0) continue;
        const back = (away / below) * scale;
        const gx = startX + p * back;
        const gy = startY + mirror * ((dy + side) * way.dx - dx * way.dy) * back * way.aside;
        if (gx < 0 || gy < 0 || gx >= FINE.wide - 1 || gy >= FINE.high - 1) continue;
        const i = gx | 0;
        const j = gy | 0;
        const fx = gx - i;
        const fy = gy - j;
        const at = j * FINE.wide + i;
        const under = at + FINE.wide;
        const w0 = (1 - fx) * (1 - fy);
        const w1 = fx * (1 - fy);
        const w2 = (1 - fx) * fy;
        const w3 = fx * fy;
        const one =
          (l[at] as number) * w0 +
          (l[at + 1] as number) * w1 +
          (l[under] as number) * w2 +
          (l[under + 1] as number) * w3;
        const two =
          (m[at] as number) * w0 +
          (m[at + 1] as number) * w1 +
          (m[under] as number) * w2 +
          (m[under + 1] as number) * w3;
        const now = one + (two - one) * by;
        if (now <= 0) continue;
        // The brighter stretches run outward, and each thread has its own.
        const own = lag[at] as number;
        // What has come close to us we look through.
        const near = smooth(0.12, 0.45, (lens * way.aside) / below);
        const much = Math.min(1, power * near * now * (1 + runs * gust(own - run)));
        // Its youngest gas is at the front, and the oldest has streamed back to the galaxy.
        const young = smooth(0.42, 1.02, gx / PLACES + GRID.from + 0.5 * (own - gx * 0.0035 - 1.2));
        const step =
          (((AGES * (1 - young * (1 - aged)) + 0.5) | 0) * (GLOWS + 1) +
            ((much * GLOWS + 0.5) | 0)) *
          3;
        const o = x * 3;
        radio[o] = (radio[o] as number) + (glow[step] as number);
        radio[o + 1] = (radio[o + 1] as number) + (glow[step + 1] as number);
        radio[o + 2] = (radio[o + 2] as number) + (glow[step + 2] as number);
        level[x] = Math.max(level[x] as number, much);
      }
    }
  };
  return { radio, level, gatherRow };
}
