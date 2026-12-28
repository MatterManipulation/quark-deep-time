// Matter may open at any hour, so Andromeda's sky must come up soon at every one of
// them, and be the same sky as if it had been there all day.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { clockAt } from "./fixtures/clock.ts";
import { tokyoNight } from "./fixtures/palettes.ts";

const TICK_MS = 125;
const [WIDTH, HEIGHT] = [288, 180];
/** What a part of the work is taken to last, in milliseconds, whatever else the
 * computer does: about what one takes. */
const PART_MS = 2;

beforeEach(() => {
  vi.resetModules();
  let now = 0;
  vi.spyOn(performance, "now").mockImplementation(() => {
    now += PART_MS;
    return now;
  });
});
afterEach(() => {
  vi.restoreAllMocks();
});

/** A sky in a Matter that has just opened: nothing has been worked out before. */
async function opened() {
  const { createAndromeda } = await import("../ui/andromeda-art.ts");
  const scene = { width: WIDTH, height: HEIGHT, titleRowEnd: 0, compact: true, tickMs: TICK_MS };
  return createAndromeda({ ...scene, palette: tokyoNight });
}
const tickAt = (hour: number) => Math.floor(clockAt(hour) / TICK_MS);
/** Brings its first sky up, and says how much work that took, in milliseconds. */
function comesUp(sky: Awaited<ReturnType<typeof opened>>, tick: number) {
  const from = performance.now();
  while (sky.prepare(tick, true));
  expect(sky.draw(tick)).toBe(true);
  return performance.now() - from;
}
/** How far two pictures are from each other in green, on average, of 255. */
const apart = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
  let sum = 0;
  for (let at = 1; at < a.length; at += 4) sum += Math.abs((a[at] as number) - (b[at] as number));
  return sum / (a.length / 4);
};

test.each([4, 13, 17, 19, 21, 23.3, 23.7, 26])(
  "opened at %d h, the sky is up within three seconds",
  async (hour) => {
    const sky = await opened();
    expect(comesUp(sky, tickAt(hour))).toBeLessThan(3000);
  },
);

test("the first sky of an evening is the one all its stars make, only softer, and the rest join exactly", async () => {
  const sky = await opened();
  const tick = tickAt(21);
  comesUp(sky, tick);
  const first = sky.pixels.data.slice();
  // Another has them all from the start.
  const other = await opened();
  other.draw(tick, true);
  const soft = apart(first, other.pixels.data);
  expect(soft).toBeGreaterThan(0.2);
  expect(soft).toBeLessThan(3);
  for (const each of [sky, other]) each.draw(tick + 90 * 8, true);
  expect(apart(sky.pixels.data, other.pixels.data)).toBe(0);
});

test("the stars left out of the first sky of an evening are soon followed too", async () => {
  const followed = new Set<number>();
  vi.doMock("../ui/andromeda-tide.ts", async (original) => {
    const tide = await original<typeof import("../ui/andromeda-tide.ts")>();
    const shareOf: typeof tide.shareOf = (sheet, nth, of) => {
      followed.add(nth);
      return tide.shareOf(sheet, nth, of);
    };
    return { ...tide, shareOf };
  });
  const sky = await opened();
  let tick = tickAt(21);
  comesUp(sky, tick);
  expect([...followed]).toEqual([0]);
  for (const until = tick + 60 * 8; tick < until; tick++) sky.draw(tick);
  expect([...followed].sort()).toEqual([0, 1, 2, 3]);
  vi.doUnmock("../ui/andromeda-tide.ts");
});

test("a sky that stands still is worked out a little at a time, and is then whole", async () => {
  const sky = await opened();
  const tick = tickAt(21);
  let turns = 0;
  while (sky.prepare(tick)) {
    turns++;
    expect(turns).toBeLessThan(3000);
  }
  expect(turns).toBeGreaterThan(20);
  sky.draw(tick, true);
  const other = await opened();
  other.draw(tick, true);
  expect(apart(sky.pixels.data, other.pixels.data)).toBe(0);
});
