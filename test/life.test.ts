// Both pictures live: small lights swell and fade all over them, at every hour, each in
// its own time, and nothing switches, beats or leaves an old sky behind.
import { expect, test } from "vitest";
import { createAndromeda } from "../ui/andromeda-art.ts";
import { createGalaxy } from "../ui/galaxy-art.ts";
import { createStarfield } from "../ui/starfield.ts";
import { catppuccinLatte, tokyoNight } from "./fixtures/palettes.ts";

const TICK_MS = 125;
const HOUR = 3_600_000;
const STARTED = new Date(2026, 10, 24).getTime();
const tickAt = (hour: number) => Math.round((STARTED + hour * HOUR) / TICK_MS);
const [WIDTH, HEIGHT] = [480, 300];
/** The side of the blocks a stage is looked at in, in art pixels: about what an eye rests on. */
const BLOCK = 60;

interface Art {
  pixels: { data: Uint8ClampedArray };
  draw(tick: number, whole?: boolean): unknown;
}
const scene = { width: WIDTH, height: HEIGHT, titleRowEnd: 0, tickMs: TICK_MS };
const arts = {
  Andromeda: (palette: typeof tokyoNight): Art =>
    createAndromeda({ ...scene, palette, compact: true }),
  "Galactic year": (palette: typeof tokyoNight): Art =>
    createGalaxy({ ...scene, started: STARTED, palette, compact: true }),
};

/** Half a minute of a picture that has settled: how far each pixel's light swings, the
 * most any changes from one frame shown to the next, and the whole light, frame by frame. */
function watch(art: Art, hour: number) {
  const { data } = art.pixels;
  const light = (i: number) =>
    0.213 * (data[i * 4] ?? 0) + 0.715 * (data[i * 4 + 1] ?? 0) + 0.072 * (data[i * 4 + 2] ?? 0);
  const count = WIDTH * HEIGHT;
  const from = tickAt(hour);
  art.draw(from, true);
  for (let tick = from + 1; tick < from + 280; tick++) art.draw(tick);
  const low = Float32Array.from({ length: count }, (_, i) => light(i));
  const [high, last] = [low.slice(), low.slice()];
  const whole: number[] = [];
  let leaps = 0;
  for (let tick = from + 280; tick < from + 520; tick += 2) {
    art.draw(tick);
    art.draw(tick + 1);
    let sum = 0;
    for (let i = 0; i < count; i++) {
      const now = light(i);
      if (Math.abs(now - (last[i] as number)) > 70) leaps++;
      last[i] = now;
      low[i] = Math.min(low[i] as number, now);
      high[i] = Math.max(high[i] as number, now);
      sum += now;
    }
    whole.push(sum / count);
  }
  let [still, blocks] = [0, 0];
  for (let top = 0; top < HEIGHT; top += BLOCK)
    for (let left = 0; left < WIDTH; left += BLOCK) {
      let stirs = 0;
      for (let y = top; y < top + BLOCK; y++)
        for (let x = left; x < left + BLOCK; x++) {
          const i = y * WIDTH + x;
          if ((high[i] as number) - (low[i] as number) > 10) stirs++;
        }
      blocks++;
      if (stirs < 3) still++;
    }
  return { still: still / blocks, leaps, whole };
}

test.each([
  ["Andromeda", 2],
  ["Andromeda", 10],
  ["Andromeda", 16.7],
  ["Andromeda", 22],
  ["Galactic year", 10],
  ["Galactic year", 22],
] as const)(
  "%s at %s h has something alive wherever an eye rests, and none of it switches",
  (name, hour) => {
    const { still, leaps, whole } = watch(arts[name](tokyoNight), hour);
    expect(still).toBeLessThan(0.1);
    // In half a minute hardly a pixel jumps from one frame to the next: only Galactic
    // year's stars, as they step from pixel to pixel, and its arms' edges.
    expect(leaps).toBeLessThan(name === "Andromeda" ? 12 : 70);
    // The lights are out of step, so the picture as a whole never pulses.
    expect(Math.max(...whole) - Math.min(...whole)).toBeLessThan(1);
  },
  60_000,
);

test("on paper Andromeda lives too", () => {
  expect(watch(arts.Andromeda(catppuccinLatte), 16.7).still).toBeLessThan(0.35);
}, 60_000);

test("after a jump of the clock nothing of the old sky is left in the new one", () => {
  const woken = arts.Andromeda(tokyoNight);
  while (!woken.draw(tickAt(2)));
  const before = woken.pixels.data.slice();
  // Until the sky for then is ready the old one stays, and then it is there whole.
  let tick = tickAt(16);
  const far = () => {
    let sum = 0;
    for (let i = 0; i < before.length; i++)
      sum += Math.abs((woken.pixels.data[i] ?? 0) - (before[i] ?? 0));
    return sum / before.length;
  };
  const seen: number[] = [];
  for (; tick < tickAt(16) + 400; tick++) if (woken.draw(tick)) seen.push(far());
  const last = seen[seen.length - 1] as number;
  expect(seen.filter((by) => by > 0.2 * last && by < 0.8 * last)).toEqual([]);
}, 60_000);

test("the stars behind the Galaxy swell and fade too, and end as they were painted", () => {
  const field = createStarfield(tokyoNight, WIDTH, HEIGHT, { seed: 7, sparsity: 420 });
  const painted = field.pixels.data;
  const shown = painted.slice();
  const lit = new Set<number>();
  let most = 0;
  for (let tick = tickAt(10); tick < tickAt(10) + 1200; tick++) {
    lit.clear();
    for (const { x, y, color } of field.glimmer(tick)) {
      const at = (y * WIDTH + x) * 4;
      lit.add(at);
      if (tick > tickAt(10)) most = Math.max(most, Math.abs(color[0] - (shown[at] ?? 0)));
      shown.set(color, at);
    }
  }
  expect(lit.size).toBeGreaterThan(0);
  // None goes from dark to bright at once.
  expect(most).toBeGreaterThan(5);
  expect(most).toBeLessThan(45);
  for (let at = 0; at < shown.length; at += 4)
    if (!lit.has(at) && shown[at] !== painted[at]) throw new Error(`still lit at ${at}`);
});
