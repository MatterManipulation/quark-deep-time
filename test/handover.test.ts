// Triangulum falls in, comes apart and turns into veils; then a dwarf is drawn out
// into a stream. Each is as bright on every stage, and none is gone before the next.
import { expect, test } from "vitest";
import { createAndromeda, PIXEL } from "../ui/andromeda-art.ts";
import { collisionTime } from "../ui/andromeda-model.ts";
import { DWARF, dwarfAt } from "../ui/andromeda-stream.ts";
import { finish, triangulum, type Vector } from "../ui/andromeda-tide.ts";
import { viewAt } from "../ui/andromeda-view.ts";
import { onStage, stageOf } from "../ui/stage.ts";
import { tokyoNight } from "./fixtures/palettes.ts";

const TICK_MS = 125;
const HOUR = 3_600_000;
const STARTED = new Date(2026, 10, 24).getTime();
const timeAt = (hour: number) => collisionTime(STARTED + hour * HOUR, STARTED);

/** A sky on a stage of so many CSS pixels, and how light it is about a point of the scene. */
function skyOn(cssWidth: number, cssHeight: number) {
  const [width, height] = [Math.ceil(cssWidth / PIXEL), Math.ceil(cssHeight / PIXEL)];
  const stage = stageOf(width, height, PIXEL);
  const art = createAndromeda({
    palette: tokyoNight,
    width,
    height,
    started: STARTED,
    titleRowEnd: 0,
    compact: stage.small,
    tickMs: TICK_MS,
  });
  return {
    draw: (hour: number) => art.draw((STARTED + hour * HOUR) / TICK_MS, true),
    /** The middling light within `reach` half widths of (`x`, `y`): a star or two is nothing. */
    light(x: number, y: number, reach: number) {
      const [cx, cy] = onStage(stage, x, y);
      const span = Math.max(2, Math.round(reach * stage.unit));
      const seen: number[] = [];
      for (let j = -span; j <= span; j++)
        for (let i = -span; i <= span; i++) {
          const [px, py] = [Math.floor(cx) + i, Math.floor(cy) + j];
          if (px < 0 || py < 0 || px >= width || py >= height) continue;
          const at = (py * width + px) * 4;
          const { data } = art.pixels;
          seen.push((data[at] ?? 0) + (data[at + 1] ?? 0) + (data[at + 2] ?? 0));
        }
      seen.sort((a, b) => a - b);
      const kept = seen.slice(Math.floor(seen.length * 0.2), Math.ceil(seen.length * 0.8));
      return kept.reduce((sum, value) => sum + value, 0) / kept.length;
    },
  };
}
/** Where a place in the encounter is seen at `time`, in half widths of the stage. */
const seenAt = (time: number, [x, y, z]: Vector): [number, number] => {
  const { right, up, half } = viewAt(time);
  return [
    (x * right[0] + y * right[1] + z * right[2]) / half,
    (x * up[0] + y * up[1] + z * up[2]) / half,
  ];
};
const middleOfAll = (at: Float32Array): Vector => {
  const sum = [0, 0, 0];
  for (let i = 0; i < at.length; i++) sum[i % 3] = (sum[i % 3] ?? 0) + (at[i] ?? 0);
  return sum.map((s) => (s * 3) / at.length) as unknown as Vector;
};
/** A phone, a desktop, a tall desktop and 4K, in CSS pixels. */
const DESKTOP = [1728, 1080] as const;
const OTHERS = [
  [390, 844],
  [2370, 1870],
  [3840, 2160],
] as const;

test("Triangulum is as bright on a phone and at 4K as on a desktop", () => {
  const hour = 11;
  const time = timeAt(hour);
  const [x, y] = seenAt(time, middleOfAll(triangulum(time).at));
  /** Its light, over the sky's own across the heart from it. */
  const bright = (width: number, height: number) => {
    const sky = skyOn(width, height);
    sky.draw(hour);
    return sky.light(x, y, 0.02) - sky.light(-x, -y, 0.02);
  };
  const desktop = bright(...DESKTOP);
  expect(desktop).toBeGreaterThan(20);
  for (const [width, height] of OTHERS) {
    const share = bright(width, height) / desktop;
    expect(share, `${width} × ${height}`).toBeGreaterThan(0.6);
    expect(share, `${width} × ${height}`).toBeLessThan(1.6);
  }
});

test("the last dwarf's stream is as bright on a phone and at 4K as on a desktop", () => {
  const hour = 19;
  const time = timeAt(hour);
  const { at } = finish(dwarfAt(time));
  // Its brightest stretches away from the heart, by how many of its stars are there.
  const cells = new Map<string, number>();
  for (let i = 0; i < DWARF.stars * 3; i += 3) {
    const [x, y] = seenAt(time, [at[i] ?? 0, at[i + 1] ?? 0, at[i + 2] ?? 0]);
    if (Math.hypot(x, y) < 0.55 || Math.abs(x) > 0.9 || Math.abs(y) > 0.55) continue;
    const cell = `${Math.round(x * 12)} ${Math.round(y * 12)}`;
    cells.set(cell, (cells.get(cell) ?? 0) + 1);
  }
  const fullest = [...cells].sort((a, b) => b[1] - a[1]).slice(0, 6);
  const bright = (width: number, height: number) => {
    const sky = skyOn(width, height);
    sky.draw(hour);
    return fullest.reduce((sum, [cell]) => {
      const [x, y] = cell.split(" ").map((n) => Number(n) / 12) as [number, number];
      return sum + sky.light(x, y, 0.03) - sky.light(-x, -y, 0.03);
    }, 0);
  };
  const desktop = bright(...DESKTOP);
  expect(desktop).toBeGreaterThan(20);
  for (const [width, height] of OTHERS) {
    const share = bright(width, height) / desktop;
    expect(share, `${width} × ${height}`).toBeGreaterThan(0.75);
    expect(share, `${width} × ${height}`).toBeLessThan(1.35);
  }
});

test("Triangulum turns into the veils: the sky where it comes to rest never empties", () => {
  const sky = skyOn(...DESKTOP);
  const lights = [12, 12.1, 12.15, 12.2, 12.25, 12.3, 12.4, 12.5, 12.7].map((hour) => {
    sky.draw(hour);
    return sky.light(-0.66, 0.17, 0.12);
  });
  for (const [k, light] of lights.entries())
    expect(light).toBeGreaterThan(0.97 * Math.max(...lights.slice(0, k + 1)));
  expect(lights.at(-1)).toBeGreaterThan(1.1 * (lights[0] ?? 0));
});
