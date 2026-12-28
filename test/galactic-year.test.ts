import { expect, test } from "vitest";
import { createGalaxy, PIXEL, project, REPAINT, viewOf } from "../ui/galaxy-art.ts";
import {
  ARMS,
  acrossArm,
  angularSpeed,
  armAlong,
  BAR,
  centreBeta,
  GALACTIC_YEAR,
  galacticLabel,
  galacticTime,
  orbitAt,
  radiusAt,
  SUN_RADIUS,
} from "../ui/galaxy-model.ts";
import { captionLines, paintText } from "../ui/glyphs.ts";
import { catppuccinLatte, tokyoNight } from "./fixtures/palettes.ts";

/** Matter's clock: a step every 125 ms. */
const TICK_MS = 125;
const HOUR = 3_600_000;
/** A 1440 × 888 window, in art pixels, with all of its title row to draw in, as on a Mac. */
const STAGE = { width: 1440 / PIXEL, height: 888 / PIXEL, titleRowEnd: 1440, tickMs: TICK_MS };

test("a day runs a galactic year, from the real present when Matter starts, and again each midnight", () => {
  const started = new Date(2026, 9, 22, 15).getTime();
  expect(galacticTime(started, started)).toBe(0);
  expect(galacticTime(started + 6 * HOUR, started)).toBeCloseTo(GALACTIC_YEAR / 4);
  // Still running at midnight, it starts again from today.
  const midnight = new Date(2026, 9, 23).getTime();
  expect(galacticTime(midnight, started)).toBe(0);
  expect(galacticTime(midnight + 12 * HOUR, started)).toBeCloseTo(GALACTIC_YEAR / 2);
});

test("the corner says in words how far ahead it stands", () => {
  expect(galacticLabel(0)).toBe("Today");
  expect(galacticLabel(0.99)).toBe("Today");
  expect(galacticLabel(1)).toBe("In 1 million years");
  expect(galacticLabel(38.25)).toBe("In 38 million years");
  expect(galacticLabel(229.99)).toBe("In 229 million years");
});

test("the Sun goes round once a galactic year; inner stars overtake it and outer ones fall behind", () => {
  expect((angularSpeed(SUN_RADIUS) * GALACTIC_YEAR) / (2 * Math.PI)).toBeCloseTo(1);
  expect(angularSpeed(4)).toBeGreaterThan(angularSpeed(SUN_RADIUS));
  expect(angularSpeed(12)).toBeLessThan(angularSpeed(SUN_RADIUS));
  // Beyond the bulge every star keeps about the Sun's speed: the curve is flat.
  const speed = (r: number) => angularSpeed(r) * r;
  for (const r of [3, 6, 12, 15]) expect(speed(r) / speed(SUN_RADIUS)).toBeGreaterThan(0.95);
});

test("each arm crosses the Sun–centre line where it was measured, its dust side inward", () => {
  for (const arm of ARMS) {
    expect(acrossArm(arm, arm.radius, 0)).toBeCloseTo(0);
    expect(acrossArm(arm, arm.radius * 0.97, 0)).toBeLessThan(0);
    expect(acrossArm(arm, arm.radius * 1.03, 0)).toBeGreaterThan(0);
  }
  // From the centre outward along the Sun's line: Sagittarius–Carina inside
  // the Sun, the Local arm just outside it, Perseus beyond.
  const radii = Object.fromEntries(ARMS.map((arm) => [arm.name, arm.radius]));
  expect(radii["Sagittarius–Carina"]).toBeLessThan(SUN_RADIUS);
  expect(radii.Local).toBeGreaterThan(SUN_RADIUS);
  expect(radii.Perseus).toBeGreaterThan(radii.Local as number);
});

test("the two major arms wind out from the bar's two ends", () => {
  const start = (name: string) => {
    const arm = ARMS.find((candidate) => candidate.name === name);
    if (!arm) throw new Error(name);
    // Where its centre line begins: the radius at which it is 0 along.
    const radius = arm.radius * Math.exp(-arm.from * Math.tan(arm.pitch));
    expect(armAlong(arm, radius)).toBeCloseTo(0);
    return { radius, beta: arm.from };
  };
  const near = start("Scutum–Centaurus");
  const far = start("Perseus");
  expect(Math.abs(near.radius - BAR.length)).toBeLessThan(0.8);
  expect(Math.abs(far.radius - BAR.length)).toBeLessThan(0.8);
  expect(Math.abs(near.beta - BAR.angle)).toBeLessThan(0.15);
  expect(Math.abs(far.beta - BAR.angle - Math.PI)).toBeLessThan(0.15);
});

test("Scutum–Centaurus bends at its kink without a break", () => {
  const arm = ARMS.find((candidate) => candidate.kink);
  if (!arm?.kink) throw new Error("no kink");
  const at = arm.kink.radius;
  expect(radiusAt(arm, centreBeta(arm, at - 1e-6))).toBeCloseTo(at, 4);
  expect(centreBeta(arm, at + 1e-6)).toBeCloseTo(centreBeta(arm, at - 1e-6), 4);
  // Further out it winds more gently, so it opens more slowly.
  expect(centreBeta(arm, at) - centreBeta(arm, at * 1.5)).toBeGreaterThan(
    centreBeta(arm, at / 1.5) - centreBeta(arm, at),
  );
});

test("each major arm leaves the bar's end and reaches the outer disc within a turn", () => {
  for (const arm of ARMS.filter((candidate) => candidate.weight === 1)) {
    expect(Math.abs(radiusAt(arm, arm.from) - BAR.length)).toBeLessThan(0.3);
    expect(radiusAt(arm, arm.from - 2 * Math.PI)).toBeGreaterThan(14);
    // Half a turn on, it is already well out from where it began.
    expect(radiusAt(arm, arm.from - Math.PI) / radiusAt(arm, arm.from)).toBeGreaterThan(1.8);
  }
});

test("the Galaxy is centred on a stage with room, and the Sun's whole orbit stays on it", () => {
  for (const [width, height] of [
    [STAGE.width, STAGE.height],
    [225, 150],
    [500, 309],
    [180, 300],
    [640, 200],
  ] as const) {
    const view = viewOf(width, height);
    expect(Math.abs(view.cx - width / 2)).toBeLessThanOrEqual(1);
    expect(Math.abs(view.cy - height / 2)).toBeLessThanOrEqual(1);
    for (let step = 0; step < 360; step++) {
      const [x, y] = project(view, SUN_RADIUS, (step / 180) * Math.PI);
      // The mark's ring reaches three pixels out.
      expect(x - 3).toBeGreaterThanOrEqual(0);
      expect(y - 3).toBeGreaterThanOrEqual(0);
      expect(x + 3).toBeLessThan(width);
      expect(y + 3).toBeLessThan(height);
    }
  }
});

test("the Sun stands below the centre today, as the maps draw it, and comes round in a day", () => {
  const view = viewOf(STAGE.width, STAGE.height);
  const [x, y] = project(view, SUN_RADIUS, orbitAt(SUN_RADIUS, 0, 0));
  expect(Math.abs(x - view.cx)).toBeLessThan(1);
  expect(y).toBeGreaterThan(view.cy);
  // A quarter of a galactic year on, it has gone round clockwise, to the left.
  const [quarter] = project(view, SUN_RADIUS, orbitAt(SUN_RADIUS, 0, GALACTIC_YEAR / 4));
  expect(quarter).toBeLessThan(view.cx);
  const [x2, y2] = project(view, SUN_RADIUS, orbitAt(SUN_RADIUS, 0, GALACTIC_YEAR));
  expect(x2).toBeCloseTo(x);
  expect(y2).toBeCloseTo(y);
});

test("a galaxy drawn tick by tick looks the same as one painted fresh at that moment", () => {
  const palette = tokyoNight;
  const started = new Date(2026, 9, 22, 9).getTime();
  const galaxy = () => createGalaxy({ palette, ...STAGE, started });
  const start = Math.floor(started / TICK_MS);
  const running = galaxy();
  const { width, height } = running.pixels;
  expect(running.draw(start)).toEqual([{ x: 0, y: 0, width, height }]);
  // A tick later only a few pixels have changed: stars that crossed one, a
  // share of the painting, and the lights that swell and fade.
  const words = new Uint32Array(running.pixels.data.buffer);
  const before = words.slice();
  running.draw(start + 1);
  expect(words.filter((word, i) => word !== before[i]).length).toBeLessThan((width * height) / 200);
  // Twelve minutes of ticks, two million years: stars move, the painting is
  // repainted many times over, nebulae kindle and fade, stars glimmer.
  let tick = start + 1;
  for (; tick < start + (12 * 60_000) / TICK_MS; tick += 11) running.draw(tick);
  const fresh = galaxy();
  fresh.draw(tick - 11);
  expect(running.pixels.data).toEqual(fresh.pixels.data);
});

test("a whole round of repainting the arms changes only their edges, not the disc", () => {
  const started = new Date(2026, 9, 22, 9).getTime();
  const galaxy = createGalaxy({ palette: tokyoNight, ...STAGE, started });
  const start = Math.floor(started / TICK_MS);
  galaxy.draw(start);
  const words = new Uint32Array(galaxy.pixels.data.buffer);
  const before = words.slice();
  for (let tick = start + 1; tick <= start + REPAINT; tick++) galaxy.draw(tick);
  const changed = words.filter((word, i) => word !== before[i]).length;
  expect(changed).toBeGreaterThan(0);
  // Its edges and glimmers, a few per cent of the stage, never the whole disc.
  expect(changed).toBeLessThan((STAGE.width * STAGE.height) / 15);
});

test("the top-right corner shows the time in words, repainted as each million years turns", () => {
  const midnight = new Date(2026, 9, 22).getTime();
  const galaxy = createGalaxy({ palette: tokyoNight, ...STAGE, started: midnight });
  const end = Math.min(STAGE.width, Math.floor(STAGE.titleRowEnd / PIXEL));
  // The pixels the label's letters light, and the colour each shows.
  const letters = (seconds: number) => {
    galaxy.draw(Math.floor((midnight + seconds * 1000) / TICK_MS));
    const [line] = captionLines(
      galacticLabel(galacticTime(midnight + seconds * 1000, midnight)),
      end,
      STAGE.width,
    );
    if (!line) throw new Error("No caption");
    const label = paintText(line.text, 1, line.x, line.y);
    const words = new Uint32Array(galaxy.pixels.data.buffer);
    const lit: number[] = [];
    for (let y = 0; y < label.height; y++)
      for (let x = 0; x < label.width; x++)
        if (label.words[y * label.width + x])
          lit.push(words[(label.y + y) * STAGE.width + label.x + x] as number);
    return lit;
  };
  // A million years every 86 400 / 230 seconds, just over six minutes:
  // Today until then, IN 1 million years after, each in one ink.
  const today = letters(0);
  expect(new Set(today).size).toBe(1);
  expect(letters(370)).toEqual(today);
  const later = letters(380);
  expect(later.length).not.toBe(today.length);
  expect(new Set(later)).toEqual(new Set(today));
  expect(letters(740)).toEqual(later);
});

test("switching themes recolors the Galaxy, and switching back restores its pixels", () => {
  const started = new Date(2026, 9, 22, 9).getTime();
  const tick = Math.floor(started / TICK_MS);
  const dark = createGalaxy({ palette: tokyoNight, ...STAGE, started });
  dark.draw(tick);
  const light = createGalaxy({ palette: catppuccinLatte, ...STAGE, started });
  light.draw(tick);
  expect(light.pixels.data).not.toEqual(dark.pixels.data);
  const restored = createGalaxy({ palette: tokyoNight, ...STAGE, started });
  restored.draw(tick);
  expect(restored.pixels.data).toEqual(dark.pixels.data);
});
