import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import { makeForm } from "./nursery-form.ts";
import { makeLife, type Young } from "./nursery-life.ts";
import {
  type Beam,
  type Color,
  DEEP,
  makeStarlight,
  UNIT,
  VEILS,
  type Wakes,
} from "./nursery-light.ts";
import { quietLight } from "./quiet.ts";
import type { Scene } from "./SceneStage.tsx";
import { noise, smooth } from "./scene-noise.ts";

const { mix, pack, rgb, seeded, threshold } = pixelArt;
const lerp = (from: number, to: number, by: number) => from + (to - from) * by;
const TURN = Math.PI * 2;

/** The picture is painted anew a scattered pixel in this many at a time, a paint every other
 * tick, so light and gas change without anything being seen to. */
const CELLS = 64;
/** How finely light is cut. */
const LEVELS = 20;
/** The most light the gas gives; only the stars themselves give more. */
const MOST = 0.86;
/** How bright it all is, as a camera's exposure. */
const EXPOSURE = 1.7;
/** How strong the day's last great star is, beside the others. */
const LAST = 1.75;
/** The hours it takes the last night's stars to fade, once it is midnight. */
const LEAVING = 0.8;
/** The hours before its birth when a star begins to warm the dust, and when its light
 * begins to be worked out. */
const [WARMS, AHEAD] = [0.4, 0.7];
/** How often a flare's light goes out through the cloud, in ticks: every 25 minutes. */
const ECHO = 8 * 60 * 25;

/** A nebula where a star is born every hour, and lights a little more of it. */
export function createStarNursery(
  palette: ThemePalette,
  width: number,
  height: number,
  small: boolean,
  hourAt: (tick: number) => number,
): Scene {
  const dark = palette.mode === "dark";
  const count = width * height;
  const form = makeForm(width, height);
  const { heart, unit, dust, far, near, stars } = form;
  const starlight = makeStarlight(form, width, height);

  // ---- The colours of the light, by what it wakes.

  const { red, yellow, cyan, blue, magenta, green } = palette;
  const pale = dark ? palette.bright_foreground : palette.background;
  const light = (color: string, share = 1): Color => {
    const [r, g, b] = rgb(color);
    return [(r / 255) * share, (g / 255) * share, (b / 255) * share];
  };
  const rose = mix(red, magenta, 0.65);
  const gold = mix(yellow, pale, 0.75);
  const oxygen = mix(cyan, green, 0.6);
  const violet = mix(magenta, blue, 0.6);
  const peach = mix(yellow, red, 0.45);
  const skin = [light(gold), light(yellow), light(red, 0.8), light(rose, 0.5), light(violet, 0.35)];
  const wake = (gas: readonly string[], fold: readonly string[]): Wakes => ({
    gas: gas.map((color) => light(color, 0.92)),
    fold: fold.map((color) => light(color)),
    dust: skin,
    glow: light(mix(pale, gas[0] as string, 0.6)),
  });
  const warm = [pale, gold, yellow, red, rose];
  // The hottest gas glows green-blue and the cooler red, so each great star's has its own.
  const wakes = {
    first: wake([mix(pale, oxygen, 0.4), oxygen, cyan, blue, violet], warm),
    dawn: wake([gold, peach, mix(peach, red, 0.5), rose, violet, violet], warm),
    noon: wake([pale, cyan, blue, violet, violet], [pale, gold, rose, violet, blue]),
    dusk: wake(
      [pale, gold, red, rose, violet, cyan, blue, blue],
      [pale, gold, yellow, red, red, rose, violet],
    ),
    small: wake([gold, peach, red, rose, violet], warm),
  };
  const GREATS = [wakes.first, wakes.dawn, wakes.noon, wakes.dusk];
  let greats = 0;
  const wakesOf = stars.map(({ kind }) =>
    kind === "great" ? (GREATS[greats++] as Wakes) : wakes.small,
  );

  // ---- From light to ink.

  const ground = rgb(palette.darker_background);
  const top = rgb(pale);
  const strongest = (color: string) => Math.max(...rgb(color));
  // On paper a colour can be no brighter than the theme has it, and nearly black ones go on thin.
  const own = [red, yellow, cyan, blue, magenta].map(strongest).reduce((a, b) => a + b, 0) / 5;
  const full = dark ? 255 : own;
  const thin = dark ? 1 : lerp(0.75, 1, smooth(60, 200, own));
  // Words lie over it, so it gives up some of its light where a theme's need that: on a
  // phone, where they lie over all of it, as much as they need.
  const quiet = quietLight(palette, [[mix(yellow, pale, 0.5), 0.8]]);
  const calm = small ? quiet : lerp(1, quiet, 0.35);
  const ink = (r: number, g: number, b: number, i: number) => {
    const x = i % width;
    const y = (i - x) / width;
    const most = Math.max(r, g, b, 1e-4);
    const level =
      Math.floor(MOST * (1 - Math.exp((-most * EXPOSURE) / MOST)) * LEVELS + threshold(x, y)) /
      LEVELS;
    const white = 0.7 * smooth(0.6, 0.88, level);
    const share = level * calm * thin;
    const channel = (value: number, c: number) => {
      const hue = full * (value / most) ** 1.6;
      return Math.round(lerp(ground[c] as number, lerp(hue, top[c] as number, white), share));
    };
    return pack([channel(r, 0), channel(g, 1), channel(b, 2)]);
  };

  // ---- What is seen through what.

  /** How much of what is at each sheet's depth can be seen past the ones before it. */
  const seen = dust.map(() => new Float32Array(count));
  /** Of what is behind all the dust, and behind the open gas too. */
  const open = new Float32Array(count);
  const clear = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    let through = 1;
    for (let s = dust.length - 1; s >= 0; s--) {
      (seen[s] as Float32Array)[i] = through;
      const { hides, mist } = dust[s] as (typeof dust)[number];
      through *= (1 - (hides[i] as number)) * (1 - (mist[i] as number) * VEILS);
    }
    open[i] = through;
    // Only far behind it all does the open gas hide anything.
    clear[i] = through * Math.exp(-(near.body[i] as number) * DEEP - (far.body[i] as number));
  }

  /** The older stars, far behind it all: how bright, which hue, and their own slow beat. */
  const old = new Map<number, { bright: number; color: Color; beat: number }>();
  {
    const next = seeded(0x57a2);
    const hues = [light(mix(pale, cyan, 0.5)), light(pale), light(mix(pale, yellow, 0.4))];
    for (let n = 0; n < 2600 * (count / 207360); n++) {
      const [x, y, size, hue, beat] = [next() * width, next() * height, next(), next(), next()];
      const i = Math.floor(y) * width + Math.floor(x);
      // They bunch in loose knots, as stars do.
      const knot = smooth(0.4, 0.75, noise((x / unit) * 0.025, (y / unit) * 0.025, 256, 351));
      if (next() > 0.15 + 0.85 * knot) continue;
      const bright = (0.4 + 2 * size ** 6) * (clear[i] as number);
      if (bright > 0.15)
        old.set(i, { bright, color: hues[Math.floor(hue * 3)] as Color, beat: beat * TURN });
    }
  }

  // ---- The hour: which stars there are, and how far along each is.

  interface Shining extends Young {
    /** How much of its light has reached the gas. */
    reached: number;
  }
  let shining: Shining[] = [];
  const beams: (Beam | undefined)[] = [];
  let making: { k: number; work: Generator<void, Beam> } | undefined;
  const cradle = starlight.cradle(
    light(blue),
    light(rose),
    light(violet, dark ? 1 : own < 100 ? 9 : 5),
  );
  /** The stars whose light has only been worked out roughly. */
  const rough = new Set<number>();
  /** Whether a star's light can be seen `ahead` hours from now. */
  const isDue = (k: number, hour: number, ahead: number) =>
    hour < LEAVING || hour - 1 - k >= -ahead;
  /** Works out all the light there is to see at once. The window waits for this, so it is done
   * roughly, and well only for a still picture: in a moving one `prepare` soon does it over. */
  const lightAll = (hour: number, still: boolean) => {
    for (let k = 0; k < stars.length; k++) {
      if (!isDue(k, hour, WARMS) || (beams[k] && !(still && rough.has(k)))) continue;
      const work = starlight.beam(k, wakesOf[k] as Wakes, !still);
      let step = work.next();
      while (!step.done) step = work.next();
      beams[k] = step.value;
      if (still) rough.delete(k);
      else rough.add(k);
    }
  };
  /** Works out a part of the light of the next star that needs it. */
  const prepare = (hour: number) => {
    const next = (k: number) => isDue(k, hour, AHEAD) && (!beams[k] || rough.has(k));
    if (making && !next(making.k)) making = undefined;
    if (!making) {
      // The latest star is the one to see.
      const k = stars.findLastIndex((_, n) => next(n));
      if (k < 0) return;
      making = { k, work: starlight.beam(k, wakesOf[k] as Wakes, false) };
    }
    const step = making.work.next();
    if (!step.done) return;
    beams[making.k] = step.value;
    rough.delete(making.k);
    making = undefined;
  };
  const setHour = (hour: number) => {
    // Until the last night's stars are gone, they are a day older.
    const leaving = smooth(0, LEAVING, hour);
    const night = hour < LEAVING;
    // Toward the end of the day the others bow to the last great one.
    const evening = night ? 1 - leaving : smooth(18, 22, hour);
    shining = [];
    stars.forEach((star, k) => {
      const age = hour - 1 - k + (night ? 24 : 0);
      if (age < -WARMS) return;
      const stay = night ? 1 - leaving : 1;
      const lit = smooth(0, 0.07, age) * stay;
      const spread =
        0.04 * smooth(-WARMS, 0, age) + 0.36 * smooth(0, 0.6, age) + 0.6 * smooth(0, 4, age);
      // A great one leads for its own part of the day, and then settles among the others.
      const lead =
        star.kind !== "great"
          ? 1
          : star.sheet < 0
            ? LAST * (0.7 + 0.35 * smooth(0.5, 5, age))
            : k
              ? 1.2 - 0.7 * smooth(5, 9, age)
              : 1.35 - 0.5 * smooth(5, 9, age);
      const bow = star.sheet < 0 ? 1 : 1 - 0.6 * evening;
      const reached = stay * spread * lead * bow;
      shining.push({ ...star, k, age, lit, reached });
    });
  };

  // ---- A pixel, at an hour and a moment.

  /** Slow time, for what creeps: it goes round without a jump. */
  let drift = 0;
  /** Young stars flare now and then, and the light goes out through the cloud as a ring:
   * how far it has got, in lengths of the plan. */
  let echo = 0;
  /** The light that falls on a row, and how strong it is by now. */
  let lights: { beam: Beam; by: number }[] = [];
  const lookAlong = (y: number) => {
    lights = [{ beam: cradle, by: 1 / UNIT }];
    for (const { k, reached } of shining) {
      const beam = beams[k];
      if (beam && y >= beam.top && y < beam.top + beam.height)
        lights.push({ beam, by: reached / UNIT });
    }
  };
  const shade = (i: number) => {
    const x = i % width;
    const y = (i - x) / width;
    // Where two lights meet the stronger gives the hue, since teal and peach in equal
    // parts make mud.
    let [r, g, b, strength] = [0, 0, 0, 0];
    const add = ({ left, top, width: wide, height: high, got }: Beam, by: number) => {
      const px = x - left;
      const py = y - top;
      if (px < 0 || py < 0 || px >= wide || py >= high) return;
      const n = (py * wide + px) * 3;
      const red = got[n] as number;
      const green = got[n + 1] as number;
      const blue = got[n + 2] as number;
      const own = Math.max(red, green, blue) * by;
      strength += own;
      r += red * by * own;
      g += green * by * own;
      b += blue * by * own;
    };
    for (const { beam, by } of lights) add(beam, by);
    const away = Math.sqrt((x - heart.x) ** 2 + (y - heart.y) ** 2) / unit;
    const ring = 0.45 * Math.exp(-(((away - echo) / 24) ** 2)) * smooth(400, 120, echo);
    // The open gas glows now more, now less, as slow waves of heat go through it.
    const wave = noise((x / unit) * 0.014 + drift * 0.05, (y / unit) * 0.014, 256, 71) - 0.5;
    const by =
      ((1 + ring + wave * 0.6 * (seen[0]?.[i] as number)) * strength) / Math.max(r, g, b, 1e-9);
    [r, g, b] = [r * by, g * by, b * by];
    const star = old.get(i);
    if (star) {
      const bright =
        (star.bright * (0.85 + 0.15 * Math.sin((drift * TURN) / 8 + star.beat))) / EXPOSURE;
      r += star.color[0] * bright;
      g += star.color[1] * bright;
      b += star.color[2] * bright;
    }
    return ink(r, g, b, i);
  };

  // ---- What is laid over it each time.

  const data = new Uint8ClampedArray(count * 4);
  const shown = new Uint32Array(data.buffer);
  const base = new Uint32Array(count);
  const lay = (x: number, y: number, [r, g, b]: pixelArt.Rgb, share: number, sheet: number) => {
    const [px, py] = [Math.round(x), Math.round(y)];
    if (px < 0 || py < 0 || px >= width || py >= height) return;
    const i = py * width + px;
    // A star out in the open stands between the farthest dust and the rest.
    const past = sheet < 0 ? open : (seen[Math.max(0, sheet - 1)] as Float32Array);
    const by = Math.min(1, share) * (past[i] as number);
    if (by <= 0.02) return;
    const under = shown[i] as number;
    shown[i] = pack([
      Math.round(lerp(under & 255, r, by)),
      Math.round(lerp((under >> 8) & 255, g, by)),
      Math.round(lerp((under >> 16) & 255, b, by)),
    ]);
  };
  const life = makeLife(
    palette,
    [mix(pale, gold, 0.85), mix(pale, gold, 0.4), gold, yellow, red],
    unit,
    small ? Math.sqrt(calm) : 1,
    lay,
  );

  // ---- The scene.

  let hour = Number.NaN;
  let minute = Number.NaN;
  let since = 0;
  let held = false;
  let turn = 0;
  return {
    pixels: { width, height, data },
    draw(now, still = false) {
      const told = hourAt(now);
      if (told !== minute) [minute, since] = [told, now];
      const by = Math.abs(told - hour);
      // Behind by more than a few minutes, as when the computer wakes, it catches up at once.
      const whole = !(Math.min(by, 24 - by) < 0.1) || still !== held;
      held = still;
      if (!whole && !still && now % 2 !== 0) {
        prepare(hour);
        return false;
      }
      if (still && !whole) return false;
      const tick = still ? 0 : now;
      if (whole || now % 8 === 0) {
        // The clock is told by the minute, and the ticks since then say how far into it we are.
        hour = still ? told : told + Math.min(1, (now - since) / 480) / 60;
        setHour(hour);
      }
      drift = ((tick % 1638400) / 1638400) * 256 * 80;
      echo = ((tick % ECHO) / ECHO) * 1300 - 60;
      if (whole) {
        lightAll(hour, still);
        for (let y = 0, i = 0; y < height; y++) {
          lookAlong(y);
          for (const end = i + width; i < end; i++) base[i] = shade(i);
        }
      } else {
        // Scattered so that no two neighbours change together.
        const cell = (turn++ * 37) % CELLS;
        for (let y = cell >> 3; y < height; y += 8) {
          lookAlong(y);
          for (let i = y * width + (cell & 7), end = (y + 1) * width; i < end; i += 8)
            base[i] = shade(i);
        }
      }
      shown.set(base);
      for (const star of shining) {
        if (star.lit <= 0 || star.kind === "buried") continue;
        if (star.kind === "great") life.shine(star, tick, 2.4 * Math.max(0.7, unit), 17 * unit);
        else if (star.kind === "clear")
          life.shine(star, tick, 0.9 * star.size, 5 * star.size * unit);
        else life.system(star, tick);
      }
      return true;
    },
  };
}
