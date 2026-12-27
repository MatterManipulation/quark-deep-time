import { expect, test } from "vitest";
import { type Andromeda, createAndromeda, PIXEL } from "../ui/andromeda-art.ts";
import { drawDust, type Lying } from "../ui/andromeda-late.ts";
import { collisionLabel, collisionTime, expansion, sceneAt } from "../ui/andromeda-model.ts";
import { makePlate } from "../ui/andromeda-paint.ts";
import { fallenAt } from "../ui/andromeda-shells.ts";
import { DWARF, dwarfAt } from "../ui/andromeda-stream.ts";
import {
  finish,
  GALAXIES,
  middleOf,
  onward,
  pull,
  starsOf,
  swinging,
  TIDE,
  TRIANGULUM,
  triangulum,
} from "../ui/andromeda-tide.ts";
import { gap, RADIUS, TODAY, viewAt } from "../ui/andromeda-view.ts";
import { clockAt as clock, DAWN, whenAhead } from "./fixtures/clock.ts";
import { tokyoNight } from "./fixtures/palettes.ts";

/** Matter's clock: a step every 125 ms. */
const TICK_MS = 125;
/** A 1440 × 888 window, in art pixels, with all of its title row to draw in, as on a Mac. */
const STAGE = { width: 1440 / PIXEL, height: 888 / PIXEL, titleRowEnd: 1440, tickMs: TICK_MS };

test("the clock tells the story: today at four in the morning, the pass at five in the afternoon, the merger at night", () => {
  const at = (hour: number) => collisionTime(clock(hour));
  expect(at(4)).toBe(0);
  // Andromeda grows plainly over the working day, and fills the stage by three.
  expect(across(at(13)) / across(at(9))).toBeGreaterThan(1.5);
  expect(across(at(15))).toBeGreaterThan(1.1);
  // The closest pass is just before five, and both are drawn out by half past.
  expect(at(16.7)).toBeLessThan(3.87);
  expect(at(17)).toBeGreaterThan(3.87);
  expect(at(17.5)).toBeGreaterThan(4);
  // That half hour takes its time.
  expect(at(17.5) - at(17)).toBeLessThan(0.17);
  // One galaxy before midnight, and an old one before the morning.
  expect(at(21)).toBeLessThan(5.75);
  expect(at(23)).toBeGreaterThan(7);
  expect(at(27.9)).toBeGreaterThan(22.5);
  // Our own band is on its way in by four in the afternoon, and not at three.
  expect(at(15)).toBeLessThan(3.5);
  expect(at(16)).toBeGreaterThan(3.68);
  // It moves on within a minute too.
  expect(collisionTime(clock(17) + 1000)).toBeGreaterThan(at(17));
  // Always forward, at no hour in leaps, and the next day from today again.
  for (let hour = 4.1; hour < 28; hour += 0.1) {
    expect(at(hour)).toBeGreaterThan(at(hour - 0.1));
    expect(at(hour) - at(hour - 0.1)).toBeLessThan(0.45);
  }
  expect(at(28)).toBe(0);
  expect(at(41)).toBe(at(17));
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

test("Andromeda closes in to its first pass, 31 kpc off in 3.9 billion years, swings out, and falls back to merge", () => {
  expect(gap(0)).toBeCloseTo(770);
  for (let t = 0.1; t <= 3.85; t += 0.05) expect(gap(t)).toBeLessThan(gap(t - 0.05));
  let [least, when] = [Number.POSITIVE_INFINITY, 0];
  for (let t = 3.5; t < 4.2; t += 0.01) if (gap(t) < least) [least, when] = [gap(t), t];
  expect(when).toBeCloseTo(3.87, 1);
  expect(least).toBeGreaterThan(29);
  expect(least).toBeLessThan(33);
  expect(gap(4.6)).toBeGreaterThan(100);
  expect(gap(6)).toBeLessThan(1);
});

/** How much of the stage's half width Andromeda's bright disc spans to one side. */
const across = (t: number) => RADIUS * viewAt(t).m31.scale;

test("Andromeda grows only as it really would, centred, until it fills the stage", () => {
  expect(across(0)).toBeCloseTo(TODAY, 1);
  for (const t of [0.5, 1, 2]) expect(across(t) / across(0)).toBeCloseTo(gap(0) / gap(t), 1);
  for (let t = 0.05; t <= 3.75; t += 0.05) {
    const { m31 } = viewAt(t);
    expect([m31.x, m31.y]).toEqual([0, 0]);
    expect(across(t)).toBeGreaterThan(across(t - 0.05));
  }
  // Its ends are past the sides just before the pass.
  expect(across(3.7)).toBeGreaterThan(1.2);
});

/** How far each star of a sheet is from `middle`, in kiloparsecs. */
const outs = (at: Float32Array, [x, y, z]: readonly [number, number, number]) =>
  Array.from({ length: at.length / 3 }, (_, i) =>
    Math.hypot(
      (at[i * 3] as number) - x,
      (at[i * 3 + 1] as number) - y,
      (at[i * 3 + 2] as number) - z,
    ),
  );

test("the pass draws each disc's rim out into tails and leaves its heart whole", () => {
  for (const galaxy of GALAXIES) {
    const stars = finish(starsOf(galaxy));
    const outsAt = (time: number) =>
      outs(finish(onward(stars, TIDE, time)).at, middleOf(galaxy.which, time));
    const share = (list: number[], held: (out: number) => boolean) =>
      list.filter(held).length / list.length;
    const [before, after] = [outsAt(3.42), outsAt(4.2)];
    expect(share(before, (out) => out > 1.5 * galaxy.reach)).toBeLessThan(0.01);
    expect(share(after, (out) => out > 1.5 * galaxy.reach)).toBeGreaterThan(0.04);
    expect(share(after, (out) => out < 0.7 * galaxy.reach)).toBeGreaterThan(0.5);
  }
});

test("a star that falls straight in swings through the heart as the new galaxy pulls it", () => {
  const step = 0.0002;
  let [at, speed] = [-30, 0];
  for (let k = 1; k * step <= 1.2; k++) {
    speed += at * pull(at * at, step, 0.01);
    at += speed * step;
    if (k % 250 === 0) expect(Math.abs(swinging(30, k * step).along - at)).toBeLessThan(1.5);
  }
});

test("Triangulum's shells are edges that drift slowly and come undone, not rings that run outward", () => {
  /** Where the stars on the side it came from thin out fastest, and how fast. */
  const edgeAt = (since: number) => {
    const { at, weight } = finish(fallenAt(since));
    const rings = new Float64Array(70);
    let [near, far] = [0, 0];
    for (let i = 0; i < at.length; i += 3) {
      const p = [at[i], at[i + 1], at[i + 2]] as [number, number, number];
      const along = TRIANGULUM.toward.reduce((sum, d, k) => sum + d * (p[k] as number), 0);
      if (along > 0) far++;
      else near++;
      const out = Math.hypot(...p);
      expect(out).toBeLessThan(66);
      if (along < -0.8 * out)
        rings[Math.floor(out)] = (rings[Math.floor(out)] ?? 0) + (weight[i / 3] ?? 0);
    }
    expect(Math.min(near, far)).toBeGreaterThan(0.35 * (near + far));
    const drops = Array.from({ length: 40 }, (_, k) => {
      const [inside, outside] = [rings[k + 19] ?? 0, rings[k + 21] ?? 0];
      return (inside - outside) / (inside + outside + 1);
    });
    const steepest = Math.max(...drops.slice(0, 25));
    return { out: 20 + drops.indexOf(steepest), steepest };
  };
  const [early, later, late] = [edgeAt(1.5), edgeAt(4), edgeAt(9)];
  expect(later.out).toBeGreaterThanOrEqual(early.out);
  expect(later.out - early.out).toBeLessThan(6);
  expect(late.out - early.out).toBeLessThan(13);
  expect(late.steepest).toBeLessThan(0.7 * later.steepest);
});

test("Triangulum's stars stay with the new galaxy, and many turn back at one distance: a shell", () => {
  const { released, stars } = TRIANGULUM;
  const start = triangulum(released);
  const far = outs(finish(onward(start, released, 8.7)).at, [0, 0, 0]);
  expect(far.filter((out) => out < 60).length).toBeGreaterThan(0.99 * stars);
  // The fullest ring of 2 kpc beyond 20 holds far more than an even spread would give it.
  const rings = Array.from(
    { length: 20 },
    (_, k) => far.filter((out) => out >= 20 + 2 * k && out < 22 + 2 * k).length,
  );
  const beyond = rings.reduce((sum, ring) => sum + ring, 0);
  expect(Math.max(...rings)).toBeGreaterThan((3 * beyond) / rings.length);
});

test("distant galaxies draw away as the universe expands, Andromeda's group apart", () => {
  expect(expansion(0)).toBeCloseTo(1);
  expect(expansion(3.9)).toBeCloseTo(1.29, 1);
  expect(expansion(10)).toBeCloseTo(1.88, 1);
  expect(expansion(20)).toBeCloseTo(3.36, 1);
  for (let t = 1; t <= 24; t++) expect(expansion(t)).toBeGreaterThan(expansion(t - 1));
});

test("the final merger tangles, and leaves one ageing galaxy whose dust settles into a small flat disc and is gone by the end", () => {
  expect(sceneAt(5.75).chaos).toBeCloseTo(1);
  expect(sceneAt(8).chaos).toBe(0);
  expect(sceneAt(5.5).lane).toBe(0);
  expect(sceneAt(6.9).lane).toBeCloseTo(1);
  // A warped band at first, as wide as Centaurus A's.
  expect(sceneAt(7.8).settled).toBe(0);
  for (let t = 8.5; t <= 22; t += 0.5) {
    const [before, now] = [sceneAt(t - 0.5), sceneAt(t)];
    expect(now.dusty).toBeLessThan(before.dusty);
    expect(now.lane).toBeLessThan(before.lane);
    expect(now.settled).toBeGreaterThanOrEqual(before.settled);
  }
  expect(sceneAt(13).settled).toBe(1);
  expect(sceneAt(17).dusty).toBeLessThan(sceneAt(7.8).dusty / 3);
  expect(sceneAt(23).lane).toBe(0);
  expect(sceneAt(8).glow).toBeCloseTo(1);
  expect(sceneAt(20).age).toBeGreaterThan(sceneAt(8).age);
});

test("the last dwarf comes in whole, and its stars end as a stream all the way round the galaxy", () => {
  /** How many of its stars lie in each twelfth of the way round, as we see it. */
  const around = (time: number) => {
    const { right, up } = viewAt(time);
    const { at } = finish(dwarfAt(time));
    const twelfths = new Array<number>(12).fill(0);
    for (let i = 0; i < at.length; i += 3) {
      const on = (axis: readonly [number, number, number]) =>
        axis.reduce((sum, value, k) => sum + value * (at[i + k] as number), 0);
      const turn = Math.atan2(on(up), on(right)) / (2 * Math.PI) + 0.5;
      const twelfth = Math.min(11, Math.floor(turn * 12));
      twelfths[twelfth] = (twelfths[twelfth] as number) + 1;
    }
    return twelfths;
  };
  expect(around(DWARF.from + 0.2).filter((many) => many > 0).length).toBeLessThan(3);
  for (const many of around(20)) expect(many).toBeGreaterThan(DWARF.stars / 200);
  // None is lost: they all stay with the galaxy that took them in.
  const far = outs(finish(dwarfAt(22.9)).at, [0, 0, 0]);
  expect(Math.max(...far)).toBeLessThan(90);
});

test("two skies working out the dwarf's stars at once do not disturb each other", () => {
  const alone = finish(dwarfAt(16)).at;
  // From before either, so both have steps to take, one of them to another time.
  finish(dwarfAt(12));
  const [one, other] = [dwarfAt(16), dwarfAt(14)];
  one.next();
  finish(other);
  expect(finish(one).at).toEqual(alone);
});

test("through the night the new galaxy stays as bright as it was, and no two hours look alike", () => {
  const size = { width: 288, height: 180, titleRowEnd: 0, tickMs: TICK_MS, compact: true };
  const sky = createAndromeda({ ...size, palette: tokyoNight });
  const seen = (gyr: number) => {
    sky.draw(Math.floor(whenAhead(gyr) / TICK_MS), true);
    return sky.pixels.data.slice();
  };
  const light = (data: Uint8ClampedArray) => data.reduce((sum, value) => sum + value, 0);
  const first = light(seen(8));
  let last = seen(9);
  for (const gyr of [11, 13.5, 16, 19, 22]) {
    const now = seen(gyr);
    expect(light(now), `${gyr}`).toBeGreaterThan(0.97 * first);
    // Enough of the picture has changed by more than its grain.
    let changed = 0;
    for (let i = 0; i < now.length; i += 4)
      if ([0, 1, 2].some((k) => Math.abs((now[i + k] as number) - (last[i + k] as number)) > 8))
        changed++;
    expect(changed, `${gyr}`).toBeGreaterThan(0.02 * (now.length / 4));
    last = now;
  }
});

test("today's sky has its brightest glow at Andromeda's heart, mid-stage, and a quiet title row", () => {
  const sky = createAndromeda({ palette: tokyoNight, ...STAGE });
  sky.draw(Math.floor(DAWN / TICK_MS), true);
  const { width, height, data } = sky.pixels;
  const brightness = (x: number, y: number) => {
    const at = (y * width + x) * 4;
    return (data[at] as number) + (data[at + 1] as number) + (data[at + 2] as number);
  };
  // The nine pixels round the middle outshine the stage's average, sky glow and all.
  let heart = 0;
  for (let dy = -4; dy <= 4; dy += 4)
    for (let dx = -4; dx <= 4; dx += 4) heart += brightness(width / 2 + dx, height / 2 + dy);
  let all = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) all += brightness(x, y);
  expect(heart / 9).toBeGreaterThan((1.7 * all) / (width * height));
});

test("after the clock jumps, as when the computer wakes, the sky is soon the one for then", () => {
  const size = { ...STAGE, width: 240, height: 200, palette: tokyoNight };
  const [woken, fresh, today] = [size, size, size].map(createAndromeda) as [
    Andromeda,
    Andromeda,
    Andromeda,
  ];
  const later = Math.floor(clock(20) / TICK_MS);
  const open = (sky: Andromeda, tick: number) => {
    while (sky.prepare(tick, true));
    sky.draw(tick);
  };
  for (const sky of [woken, today]) open(sky, Math.floor(DAWN / TICK_MS));
  // A minute and a half on.
  for (let tick = 0; tick < 720; tick++) woken.draw(later + tick);
  open(fresh, later + 719);
  /** How far two skies are from each other, on average, of 255: two a round apart
   * are themselves apart, for the loose stars move on. */
  const apart = (a: Andromeda, b: Andromeda) => {
    let sum = 0;
    for (let at = 0; at < a.pixels.data.length; at++)
      sum += Math.abs((a.pixels.data[at] as number) - (b.pixels.data[at] as number));
    return sum / a.pixels.data.length;
  };
  expect(apart(woken, fresh)).toBeLessThan(apart(today, fresh) / 3);
});

test("a sky in another theme or size shows nothing until it is whole, so the last one can stay", () => {
  const sky = createAndromeda({ ...STAGE, palette: tokyoNight });
  const at = Math.floor(clock(18) / TICK_MS);
  let steps = 0;
  while (sky.prepare(at, true)) steps++;
  expect(steps).toBeGreaterThan(0);
  expect(sky.pixels.data.every((value) => value === 0)).toBe(true);
  expect(sky.draw(at)).toBe(true);
  // And then it is there everywhere.
  const { data } = sky.pixels;
  for (let at = 3; at < data.length; at += 4)
    if (data[at] !== 255) throw new Error(`still clear at ${at}`);
});

test("the new galaxy's dust lies across its heart, first as a wide band and then as a small tilted disc", () => {
  const lain = (reach: number, settled: number) => {
    const [width, height] = [200, 120];
    const plate = makePlate(width * height);
    const lying: Lying = {
      x: 100,
      y: 60,
      scale: 6,
      a: [1, 0, 0],
      b: [0, 0.4, -0.917],
      n: [0, 0.917, 0.4],
    };
    finish(drawDust(plate, width, height, lying, { reach, settled, dust: 1, born: 0 }));
    const [rows, columns] = [new Set<number>(), new Set<number>()];
    plate.dust.forEach((dust, at) => {
      if (dust < 0.15) return;
      rows.add(Math.floor(at / width));
      columns.add(at % width);
    });
    return { wide: columns.size, high: rows.size };
  };
  const [band, disc] = [lain(12, 0), lain(3.5, 1)];
  expect(band.wide).toBeGreaterThan(80);
  expect(disc.wide).toBeGreaterThan(15);
  expect(disc.wide).toBeLessThan(band.wide / 2);
  expect(disc.wide).toBeGreaterThan(1.5 * disc.high);
});
