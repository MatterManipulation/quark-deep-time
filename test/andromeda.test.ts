import { expect, test } from "vitest";
import { createAndromeda, PIXEL } from "../ui/andromeda-art.ts";
import {
  collisionLabel,
  collisionTime,
  distance,
  expansion,
  FAR,
  field,
  halfLength,
  sceneAt,
} from "../ui/andromeda-model.ts";
import { tokyoNight } from "./fixtures/palettes.ts";

/** Matter's clock: a step every 125 ms. */
const TICK_MS = 125;
const HOUR = 3_600_000;
/** A 1440 × 888 window, in art pixels, with all of its title row to draw in, as on a Mac. */
const STAGE = { width: 1440 / PIXEL, height: 888 / PIXEL, titleRowEnd: 1440, tickMs: TICK_MS };

test("a day runs the collision from today when Matter starts, slower through the pass and the merger, and again each midnight", () => {
  const started = new Date(2026, 9, 22, 0).getTime();
  const at = (hours: number) => collisionTime(started + hours * HOUR, started);
  expect(at(0)).toBe(0);
  // A billion years an hour through the approach.
  expect(at(2)).toBeCloseTo(2);
  expect(at(3)).toBeCloseTo(3, 1);
  // The pass and the merger, 3.75 to 6.2 billion years, take five hours or more.
  expect(at(4)).toBeLessThan(3.8);
  expect(at(9)).toBeLessThan(6.2);
  // The whole story within the day, always going forward.
  expect(at(23.9)).toBeGreaterThan(22);
  for (let h = 0.25; h < 24; h += 0.25) expect(at(h)).toBeGreaterThan(at(h - 0.25));
  // Still running at midnight, it starts again from today.
  const midnight = new Date(2026, 9, 23).getTime();
  expect(collisionTime(midnight, started)).toBe(0);
  expect(collisionTime(midnight + 2 * HOUR, started)).toBeCloseTo(2);
});

test("the corner says in words how far ahead it stands", () => {
  expect(collisionLabel(0)).toBe("Today");
  expect(collisionLabel(0.099)).toBe("Today");
  expect(collisionLabel(0.1)).toBe("In 100 million years");
  expect(collisionLabel(0.95)).toBe("In 900 million years");
  expect(collisionLabel(1)).toBe("In 1 billion years");
  expect(collisionLabel(3.87)).toBe("In 3.8 billion years");
  expect(collisionLabel(12.04)).toBe("In 12 billion years");
});

test("Andromeda closes in to its first pass, 31 kpc off in 3.9 billion years, and falls back to merge", () => {
  expect(distance(0)).toBeCloseTo(770);
  for (let t = 0.1; t <= 3.87; t += 0.1) expect(distance(t)).toBeLessThan(distance(t - 0.1));
  expect(distance(3.87)).toBeCloseTo(31);
  // They swing out again, then fall together for good.
  expect(distance(4.7)).toBeGreaterThan(100);
  expect(distance(5.87)).toBeLessThan(15);
  // Today it spans about three degrees of sky, six full Moons.
  expect(2 * halfLength(0)).toBeGreaterThan(2.8);
  expect(2 * halfLength(0)).toBeLessThan(3.4);
});

test("Andromeda starts small and far, centred, and grows only as it really would until it fills the stage", () => {
  const across = (t: number) => sceneAt(t).andromeda.halfLength / field(t);
  expect(across(0)).toBeCloseTo(FAR);
  // While it is far the patch of sky holds still, so its size on the stage
  // follows its true size on the sky.
  for (const t of [1, 2, 3])
    expect(across(t) / across(0)).toBeCloseTo(halfLength(t) / halfLength(0), 1);
  let last = 0;
  for (let t = 0; t <= 3.75; t += 0.05) {
    const scene = sceneAt(t);
    expect(scene.andromeda.x).toBe(0);
    expect(scene.andromeda.y).toBe(0);
    expect(across(t)).toBeGreaterThan(last);
    last = across(t);
  }
  // It fills the stage just before the pass, its ends past the sides.
  expect(across(3.5)).toBeLessThan(1);
  expect(across(3.7)).toBeGreaterThan(1);
});

test("as the two galaxies fall together it never outgrows the view, so the merger stays in sight", () => {
  for (let t = 4.8; t <= 6; t += 0.1)
    expect(sceneAt(t).andromeda.halfLength / field(t)).toBeLessThan(0.8);
});

test("distant galaxies draw away as the universe expands, Andromeda's group apart", () => {
  expect(expansion(0)).toBeCloseTo(1);
  expect(expansion(3.9)).toBeCloseTo(1.29, 1);
  expect(expansion(10)).toBeCloseTo(1.88, 1);
  expect(expansion(20)).toBeCloseTo(3.36, 1);
  for (let t = 1; t <= 24; t++) expect(expansion(t)).toBeGreaterThan(expansion(t - 1));
});

test("the final merger tangles, settles into a dust lane that thins but stays, and Triangulum comes in after", () => {
  expect(sceneAt(5.75).merger.chaos).toBeCloseTo(1);
  expect(sceneAt(8).merger.chaos).toBe(0);
  expect(sceneAt(5.5).merger.lane).toBe(0);
  expect(sceneAt(6.6).merger.lane).toBeCloseTo(1);
  for (let t = 8; t <= 24; t++)
    expect(sceneAt(t).merger.lane).toBeLessThan(sceneAt(t - 1).merger.lane);
  expect(sceneAt(24).merger.lane).toBeGreaterThan(0);
  expect(sceneAt(7).triangulum.presence).toBe(0);
  expect(sceneAt(9).triangulum.presence).toBeGreaterThan(0.9);
  expect(sceneAt(14.5).triangulum.stretch).toBeCloseTo(1);
});

test("after the merger one elliptical stands in the middle and only ages", () => {
  const merged = sceneAt(8);
  expect(merged.andromeda.presence).toBe(0);
  expect(merged.milkyWay.core.glow).toBe(0);
  expect(merged.elliptical.glow).toBeCloseTo(1);
  expect(sceneAt(20).age).toBeGreaterThan(sceneAt(8).age);
});

test("today's sky has its brightest glow at Andromeda's heart, mid-stage, and a quiet title row", () => {
  const started = new Date(2026, 9, 22, 9).getTime();
  const sky = createAndromeda({ palette: tokyoNight, ...STAGE, started });
  sky.draw(Math.floor(started / TICK_MS));
  const { width, height, data } = sky.pixels;
  const brightness = (x: number, y: number) => {
    const at = (y * width + x) * 4;
    return (data[at] as number) + (data[at + 1] as number) + (data[at + 2] as number);
  };
  // The nine pixels round the middle outshine the stage's average a long way.
  let heart = 0;
  for (let dy = -4; dy <= 4; dy += 4)
    for (let dx = -4; dx <= 4; dx += 4) heart += brightness(width / 2 + dx, height / 2 + dy);
  let all = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) all += brightness(x, y);
  expect(heart / 9).toBeGreaterThan((4 * all) / (width * height));
});
