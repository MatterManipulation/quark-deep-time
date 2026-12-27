import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import { makeForm } from "./nursery-form.ts";
import {
  breathing,
  flareAt,
  flaring,
  type Glimmer,
  glint,
  makeCurrents,
  makeMotes,
  moteAt,
  paced,
  swell,
} from "./nursery-glimmer.ts";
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

const { mix, pack, rgb, seeded, threshold, tinter } = pixelArt;
const lerp = (from: number, to: number, by: number) => from + (to - from) * by;

/** The picture is painted anew a scattered pixel in this many at a time, a paint every other
 * tick, so the hour's light changes without anything being seen to. */
const CELLS = 256;
/** A scattered pixel in this many at a time takes its light anew where it stirs with a star
 * or streams off dust, and one in three of those elsewhere, where the gas only flows. */
const STIRS = 4;
/** Where in each row those begin, so that they stand in no lines. */
const SHIFTS = [0, 2, 1, 3] as const;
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
/** How far the light of the gas swings as it flows, and that of what boils off the dust. */
const [FLOWING, BOILING] = [0.19, 0.32];
/** How far light swings round a great star and round a small one as it breathes, and how many
 * times that a flare adds. */
const [GREAT, SMALL, FLARING] = [0.16, 0.3, 3];

interface Shining extends Young {
  /** How much of its light has reached the gas. */
  reached: number;
}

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
  const { unit, dust, far, near, stars } = form;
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

  /** The older stars, far behind it all: how bright, and which hue. */
  const old = new Map<number, { bright: number; color: Color }>();
  const glimmers: Glimmer[] = [];
  {
    const next = seeded(0x57a2);
    const hues = [light(mix(pale, cyan, 0.5)), light(pale), light(mix(pale, yellow, 0.4))];
    for (let n = 0; n < 2600 * (count / 207360); n++) {
      const [x, y, size, hue, own] = [next() * width, next() * height, next(), next(), next()];
      const i = Math.floor(y) * width + Math.floor(x);
      // They bunch in loose knots, as stars do.
      const knot = smooth(0.4, 0.75, noise((x / unit) * 0.025, (y / unit) * 0.025, 256, 351));
      if (next() > 0.15 + 0.85 * knot) continue;
      const bright = (0.4 + 2 * size ** 6) * (clear[i] as number);
      if (bright <= 0.15) continue;
      const color = hues[Math.floor(hue * 3)] as Color;
      old.set(i, { bright, color });
      const most = Math.min(1, 0.45 + 0.6 * bright) * (0.4 + 0.6 * own);
      const [r, g, b] = color;
      const full = ink(2 * r, 2 * g, 2 * b, i);
      glimmers.push({
        ...{ x: Math.floor(x), y: Math.floor(y), most, from: Math.floor(hue * 1e6) & 4095 },
        ...{ quick: 0.9 + 1.6 * own, slow: 5 + 9 * size },
        color: [full & 255, (full >> 8) & 255, (full >> 16) & 255],
      });
    }
  }

  // ---- The hour: which stars there are, and how far along each is.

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

  // ---- A pixel at an hour.

  const { along, across, patch, stream } = makeCurrents(form, width, height);
  /** Which star a pixel's light swells with, counted from 1, and by how much; and how many
   * ticks a flare takes to get there. */
  const whose = new Uint8Array(count);
  const swing = new Uint8Array(count);
  const late = new Uint8Array(count);
  /** How much there is to see of what boils off the dust. */
  const boils = Uint8Array.from({ length: count }, (_, i) => {
    const seenOf = ({ shed }: (typeof dust)[number], s: number) =>
      (shed[i] as number) * ((seen[s] as Float32Array)[i] as number);
    return Math.min(255, 255 * Math.max(0, ...dust.map(seenOf)));
  });
  /** The light that falls on a row, how strong it is by now, and whose it is. */
  let lights: { beam: Beam; by: number; star?: Shining }[] = [];
  const lookAlong = (y: number) => {
    lights = [{ beam: cradle, by: 1 / UNIT }];
    for (const star of shining) {
      const beam = beams[star.k];
      if (beam && y >= beam.top && y < beam.top + beam.height)
        lights.push({ beam, by: star.reached / UNIT, star });
    }
  };
  /** Notes what a pixel stirs with: the star that lights it most, and how much of its light is
   * that star's. */
  const stirs = (i: number, x: number, y: number, star: Shining | undefined, share: number) => {
    whose[i] = 0;
    if (!star) return;
    const gone = Math.sqrt((x - star.x) ** 2 + (y - star.y) ** 2) / unit;
    const reach =
      star.kind === "great" ? 130 : star.kind === "disc" ? 36 + 5 * star.size : 50 * star.size;
    const near = smooth(reach, reach * 0.1, gone);
    const much = 255 * smooth(0.4, 0.9, share) * near;
    if (much < 12) return;
    whose[i] = star.k + 1;
    swing[i] = much;
    late[i] = Math.min(255, gone * 0.7 + (patch[i] as number) * 0.15);
  };
  const shade = (i: number) => {
    const x = i % width;
    const y = (i - x) / width;
    // Where two lights meet the stronger gives the hue, since teal and peach in equal
    // parts make mud.
    let [r, g, b, strength] = [0, 0, 0, 0];
    let most = 0;
    let first: Shining | undefined;
    for (const { beam, by, star } of lights) {
      const px = x - beam.left;
      const py = y - beam.top;
      if (px < 0 || py < 0 || px >= beam.width || py >= beam.height) continue;
      const n = (py * beam.width + px) * 3;
      const red = beam.got[n] as number;
      const green = beam.got[n + 1] as number;
      const blue = beam.got[n + 2] as number;
      const own = Math.max(red, green, blue) * by;
      strength += own;
      r += red * by * own;
      g += green * by * own;
      b += blue * by * own;
      if (own > most) [most, first] = [own, star];
    }
    stirs(i, x, y, first, most / strength);
    const by = strength / Math.max(r, g, b, 1e-9);
    [r, g, b] = [r * by, g * by, b * by];
    const star = old.get(i);
    if (star) {
      const bright = (star.bright * 0.85) / EXPOSURE;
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
  /** The same, with the gas's light where it has flowed to. */
  const lit = new Uint32Array(count);
  /** A pixel with so many times its light, which on paper is so much more ink. */
  const [groundRed, groundGreen, groundBlue] = ground;
  const gain = (color: number, by: number) => {
    const r = groundRed + ((color & 255) - groundRed) * by;
    const g = groundGreen + (((color >> 8) & 255) - groundGreen) * by;
    const b = groundBlue + (((color >> 16) & 255) - groundBlue) * by;
    return (
      ((255 << 24) |
        (Math.max(0, Math.min(b, 255)) << 16) |
        (Math.max(0, Math.min(g, 255)) << 8) |
        Math.max(0, Math.min(r, 255))) >>>
      0
    );
  };
  /** How far each pixel's light swings as the gas flows; that on dust hardly does. */
  const flowing = Float32Array.from(open, (past) => 0.5 * FLOWING * (0.2 + 0.8 * past));
  const clocks = new Int32Array(256);
  const swings = new Float32Array(256);
  const flares = new Int32Array(256);
  /** Which stars there are to stir with at a moment, and where each is in its swell. */
  const wind = (tick: number) => {
    const born = shining.filter(({ lit }) => lit > 0.5).map(({ k }) => k);
    const { which, since } = flaring(tick, born);
    flares.fill(-1);
    for (const { k, kind, lit } of shining) {
      const great = kind === "great";
      clocks[k + 1] = breathing(k, great, tick);
      swings[k + 1] = ((great ? GREAT : SMALL) * lit) / 255;
      if (k === which) flares[k + 1] = since;
    }
  };
  /** Gives pixels their light as it is by now: all of them, or the next few. */
  const stir = (tick: number, all: boolean) => {
    const [on, over, off] = [paced(tick, 13), paced(-tick, 9), paced(tick, 3)];
    const [step, lane, third] = all
      ? [1, 0, 0]
      : [STIRS, turn % STIRS, Math.floor(turn / STIRS) % 3];
    for (let y = 0; y < height; y++) {
      const shift = ((SHIFTS[y & 3] as number) + lane) % step;
      const end = (y + 1) * width;
      for (let i = y * width + shift, n = y; i < end; i += step, n++) {
        const who = whose[i] as number;
        const boil = boils[i] as number;
        if (who === 0 && boil < 8 && !all && n % 3 !== third) continue;
        const flows = swell((along[i] as number) + on) + swell((across[i] as number) + over);
        let by = 1 + (flowing[i] as number) * flows;
        if (boil) by += boil * (BOILING / 255) * swell((stream[i] as number) + off);
        if (who) {
          const flare = flares[who] as number;
          const swells =
            swell((patch[i] as number) + (clocks[who] as number)) +
            (flare < 0 ? 0 : FLARING * flareAt(flare - (late[i] as number)));
          by += (swing[i] as number) * (swings[who] as number) * swells;
        }
        lit[i] = gain(base[i] as number, by);
      }
    }
  };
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
  const motes = makeMotes(form, seen, width, height);
  const embers = [red, mix(red, yellow, 0.5), yellow, gold].map((color) =>
    tinter(palette)(color, calm),
  );
  const glimmer = (tick: number) => {
    for (const star of glimmers) {
      const by = glint(star, tick);
      if (by < 0.04) continue;
      const { x, y, color } = star;
      lay(x, y, color, by, 0);
      if (by < 0.35) continue;
      const cross = (by - 0.35) * 0.75;
      lay(x - 1, y, color, cross, 0);
      lay(x + 1, y, color, cross, 0);
      lay(x, y - 1, color, cross, 0);
      lay(x, y + 1, color, cross, 0);
    }
    motes.forEach((mote, n) => {
      const at = moteAt(mote, n, tick, unit);
      if (at)
        lay(at.x, at.y, embers[Math.floor(mote.heat * 3.99)] as pixelArt.Rgb, at.share, mote.sheet);
    });
  };

  // ---- The scene.

  let hour = Number.NaN;
  /** The hour the oldest pixels may still show, and the one the present round of them began. */
  let [oldest, began] = [Number.NaN, Number.NaN];
  let minute = Number.NaN;
  let since = 0;
  let held = false;
  let turn = 0;
  return {
    pixels: { width, height, data },
    draw(now, still = false) {
      const told = hourAt(now);
      if (told !== minute) [minute, since] = [told, now];
      const by = Math.abs(told - oldest);
      // Behind by more than a few minutes, as when the computer wakes or the hour is dragged
      // along, it catches up at once.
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
      wind(tick);
      if (whole) {
        oldest = began = hour;
        lightAll(hour, still);
        for (let y = 0, i = 0; y < height; y++) {
          lookAlong(y);
          for (const end = i + width; i < end; i++) base[i] = shade(i);
        }
        stir(tick, true);
      } else {
        // Scattered so that no two neighbours change together.
        const cell = (turn * 37) % CELLS;
        if (cell === 0) [oldest, began] = [began, hour];
        for (let y = cell >> 4; y < height; y += 16) {
          lookAlong(y);
          for (let i = y * width + (cell & 15), end = (y + 1) * width; i < end; i += 16)
            base[i] = shade(i);
        }
        stir(tick, false);
        turn++;
      }
      shown.set(lit);
      glimmer(tick);
      for (const star of shining) {
        const flare = flareAt(flares[star.k + 1] as number);
        if (star.lit <= 0 || star.kind === "buried") continue;
        if (star.kind === "great")
          life.shine(star, tick, flare, 2.4 * Math.max(0.7, unit), 17 * unit);
        else if (star.kind === "clear")
          life.shine(star, tick, flare, 0.9 * star.size, 5 * star.size * unit);
        else life.system(star, tick, flare);
      }
      return true;
    },
  };
}
