// A phone's stage is small, and held upright tall and narrow: each picture is
// whole there and composed for it.
import { expect, test } from "vitest";
import { createAndromeda, PIXEL as FINE } from "../ui/andromeda-art.ts";
import { collisionTime } from "../ui/andromeda-model.ts";
import { RADIUS, viewAt } from "../ui/andromeda-view.ts";
import { createGalaxy, SUN_TAG, viewOf } from "../ui/galaxy-art.ts";
import { inks } from "../ui/galaxy-paint.ts";
import { paintText } from "../ui/glyphs.ts";
import { onStage, stageOf } from "../ui/stage.ts";
import { tokyoNight } from "./fixtures/palettes.ts";

const PIXEL = 4;
const TICK_MS = 125;
const HOUR = 3_600_000;
const STARTED = new Date(2026, 10, 24).getTime();
/** Phones upright and on their side, in CSS pixels. */
const PHONES = [
  [360, 780],
  [412, 915],
  [780, 360],
] as const;
const sized = PHONES.map(([w, h]) => [`${w} × ${h}`, w / PIXEL, Math.ceil(h / PIXEL)] as const);
/** The same in Andromeda's finer pixels. */
const fine = PHONES.map(
  ([w, h]) => [`${w} × ${h}`, Math.ceil(w / FINE), Math.ceil(h / FINE)] as const,
);
const upright = sized.filter(([, width, height]) => height > width);

test.each(upright)(
  "%s: the disc is whole, above the middle and clear of the head",
  (_, width, height) => {
    const view = viewOf(width, height);
    const reach = 15 * view.scale;
    expect(view.cy).toBeLessThan(height * 0.45);
    expect(view.cx - reach).toBeGreaterThanOrEqual(0);
    expect(view.cx + reach).toBeLessThanOrEqual(width);
    // Matter's row is 48 CSS pixels.
    expect(view.cy - reach).toBeGreaterThan(48 / PIXEL);
  },
);

test.each(sized)("%s: the Sun's tag never covers the Galaxy's heart", (_, width, height) => {
  const galaxy = createGalaxy({
    palette: tokyoNight,
    width,
    height,
    started: STARTED,
    titleRowEnd: width * PIXEL,
    compact: true,
    tickMs: TICK_MS,
  });
  const { layout, words } = inks(tokyoNight);
  const tag = words[layout.label.first];
  const view = viewOf(width, height);
  const shown = new Uint32Array(galaxy.pixels.data.buffer);
  for (let hour = 0; hour < 24; hour += 0.5) {
    galaxy.draw((STARTED + hour * HOUR) / TICK_MS);
    let letters = 0;
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        if (shown[y * width + x] !== tag) continue;
        letters++;
        const from = Math.hypot(x + 0.5 - view.cx, y + 0.5 - view.cy) / view.scale;
        expect(from, `${hour} h`).toBeGreaterThan(2);
      }
    // All three letters, on the stage.
    expect(letters, `${hour} h`).toBe(paintText(SUN_TAG, 1).words.filter(Boolean).length);
  }
});

test.each(fine)("%s: Andromeda starts large enough to read as a galaxy", (_, width, height) => {
  const long = 2 * RADIUS * viewAt(0).m31.scale * stageOf(width, height, FINE).unit;
  expect(long).toBeGreaterThan(Math.min(width, height) * 0.6);
});

test.each(fine)(
  "%s: both galaxies' cores stay on the stage from pass to merger",
  (_, width, height) => {
    const stage = stageOf(width, height, FINE);
    for (let hour = 0; hour < 24; hour += 0.1) {
      const time = collisionTime(STARTED + hour * HOUR, STARTED);
      const { m31, milkyWay } = viewAt(time);
      // Ours shows as a galaxy once we have been flung out of it.
      for (const core of time > 4.1 ? [m31, milkyWay] : [m31]) {
        const [x, y] = onStage(stage, core.x, core.y);
        expect(Math.min(x, y, width - x, height - y), `${hour.toFixed(1)} h`).toBeGreaterThan(10);
      }
    }
  },
);

test("an upright phone turns the sky, never mirrors it", () => {
  for (const [, width, height] of upright) {
    const stage = stageOf(width, height);
    const [ox, oy] = onStage(stage, 0, 0);
    const [xx, xy] = onStage(stage, 1, 0);
    const [yx, yy] = onStage(stage, 0, 1);
    // The scene's x runs up the stage, with the stage's y downward.
    expect(xy).toBeLessThan(oy);
    expect(xx).toBe(ox);
    // y a quarter turn on from x, as on a desktop (a mirror would flip the sign).
    expect((xx - ox) * (yy - oy) - (xy - oy) * (yx - ox)).toBeLessThan(0);
  }
});

test("Triangulum's shells are as faint on a phone as on a wide stage", () => {
  /** How much light they leave on the stage at 13:30, against the hour before they show. */
  const added = (width: number, height: number) => {
    const art = createAndromeda({
      palette: tokyoNight,
      width,
      height,
      started: STARTED,
      titleRowEnd: 0,
      compact: true,
      tickMs: TICK_MS,
    });
    const light = [11.9, 13.5].map((hour) => {
      art.draw((STARTED + hour * HOUR) / TICK_MS, true);
      return art.pixels.data.reduce((sum, value, k) => (k % 4 === 3 ? sum : sum + value), 0);
    }) as [number, number];
    return (light[1] - light[0]) / (width * height * 3);
  };
  const [, width, height] = fine[0] as (typeof fine)[number];
  const wide = added(576, 360);
  expect(wide).toBeGreaterThan(1);
  expect(wide).toBeLessThan(12);
  expect(added(width, height)).toBeLessThan(2 * wide);
});
