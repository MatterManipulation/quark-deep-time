import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import {
  arrived,
  BIRTH,
  crest,
  flash,
  HOUR,
  KINDLES,
  kindled,
  makeCocoon,
  makeRuns,
  risen,
} from "./nursery-birth.ts";
import { makeForm, type Newborn } from "./nursery-form.ts";
import type { Steps } from "./nursery-gas.ts";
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
/** How strong the greatest star is beside the others: as it is about to be born, once its
 * light has run out, and hours later. */
const [WARM, BROKEN, FULL] = [0.3, 1.05, 1.85];
/** The hours it takes the last night's stars to fade, once it is midnight. */
const LEAVING = 0.8;
/** The hours before its birth when a star begins to warm the dust, and how long before that
 * its light begins to be worked out. */
const [WARMS, AHEAD] = [0.4, 0.3];
/** How far the light of the gas swings as it flows, and that of what boils off the dust. */
const [FLOWING, BOILING] = [0.19, 0.32];
/** How far light swings round a great star and round a small one as it breathes, and how many
 * times that a flare adds. */
const [GREAT, SMALL, FLARING] = [0.16, 0.3, 3];
/** How much a fold brightens as the light of the greatest star first runs along it. */
const CRESTS = 0.55;
/** How many hours before the greatest birth the picture it leaves is begun. */
const FORESEES = 0.1;
/** How long the scene is prepared for at a time, in milliseconds: half a frame. */
const SLICE = 8;
/** How far the hour may go at a time and still not have leapt over the greatest birth, in
 * ticks. */
const LEAP = 80;
/** How many hours lie between two of the day's, the short way round the clock. */
const apart = (a: number, b: number) => Math.abs(((a - b + 36) % 24) - 12);
/** Ticks to a minute. */
const MINUTE = 480;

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
): Scene & { prepare(tick: number): boolean } {
  const data = new Uint8ClampedArray(width * height * 4);
  const work = compose(palette, data, width, height, small, hourAt);
  let made: Composed | undefined;
  /** Goes on with making it, and says whether it is made. */
  const make = () => {
    const { done, value } = work.next();
    if (done) made = value;
    return made;
  };
  let first: Steps<void> | undefined;
  return {
    pixels: { width, height, data },
    prepare(tick) {
      const until = performance.now() + SLICE;
      while (performance.now() < until) {
        const ready = made ?? make();
        if (!ready) continue;
        first ??= ready.light(tick);
        if (first.next().done) return false;
      }
      return true;
    },
    draw(tick, still) {
      let ready = made;
      while (!ready) ready = make();
      return ready.draw(tick, still);
    },
  };
}

interface Composed extends Pick<Scene, "draw"> {
  /** Lights the whole picture as it is at a tick, ahead of the first `draw`. */
  light(tick: number): Steps<void>;
}
/** Does all of some work at once. */
const finish = (work: Steps<void>) => {
  while (!work.next().done);
};

/** Makes all the scene paints with, and what paints it into `data`. */
function* compose(
  palette: ThemePalette,
  data: Uint8ClampedArray<ArrayBuffer>,
  width: number,
  height: number,
  small: boolean,
  hourAt: (tick: number) => number,
): Steps<Composed> {
  const dark = palette.mode === "dark";
  const count = width * height;
  const form = yield* makeForm(width, height);
  const { unit, dust, far, near, stars } = form;
  const starlight = yield* makeStarlight(form, width, height);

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
    if (i % width === 0) yield;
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

  /** The greatest star, and the hour it is born. */
  const greatest = stars.findIndex(({ sheet }) => sheet < 0);
  const born = greatest + 1;
  /** How many ticks ago its first seam opened, which is under 0 before. */
  let burst = Number.NEGATIVE_INFINITY;
  const isBreaking = () => burst >= 0 && burst < BIRTH;
  let shining: Shining[] = [];
  const beams: (Beam | undefined)[] = [];
  let making: { k: number; work: Steps<Beam> } | undefined;
  const cradle = yield* starlight.cradle(
    light(blue),
    light(rose),
    light(violet, dark ? 1 : own < 100 ? 9 : 5),
  );
  /** The stars whose light has only been worked out roughly. */
  const rough = new Set<number>();
  /** How long before its birth a star begins to warm the dust. */
  const warms = (k: number) => (k === greatest ? KINDLES : WARMS);
  /** Whether a star's light can be seen `ahead` hours from now. */
  const isDue = (k: number, hour: number, ahead: number) =>
    hour < LEAVING || hour - 1 - k >= -ahead - warms(k);
  /** Works out all the light there is to see at once. The window waits for this, so it is done
   * roughly, and well only for a still picture: in a moving one `refine` soon does it over. */
  function* lightAll(hour: number, still: boolean): Steps<void> {
    for (let k = 0; k < stars.length; k++) {
      if (!isDue(k, hour, 0) || (beams[k] && !(still && rough.has(k)))) continue;
      beams[k] = yield* starlight.beam(k, wakesOf[k] as Wakes, !still);
      if (still) rough.delete(k);
      else rough.add(k);
    }
  }
  /** Works out a part of the light of the next star that needs it. */
  const refine = (hour: number) => {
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
  /** How strong the greatest star's light is: a glow in its knot, then all at once much of
   * what it will be, and the rest over the evening. */
  const strength = (age: number) =>
    age <= 0 ? WARM * kindled(age) : BROKEN + (FULL - BROKEN) * smooth(BIRTH / HOUR, 3.5, age);
  /** The stars there are at an hour. */
  const starsAt = (hour: number) => {
    // Until the last night's stars are gone, they are a day older.
    const leaving = smooth(0, LEAVING, hour);
    const night = hour < LEAVING;
    const stay = night ? 1 - leaving : 1;
    // Once the greatest is born the others bow to it, a little at once and more by night.
    const bows = 0.3 * smooth(born, born + BIRTH / HOUR, hour) + 0.7 * smooth(born, 21, hour);
    const evening = night ? stay : bows;
    const there: Shining[] = [];
    stars.forEach((star, k) => {
      const age = hour - 1 - k + (night ? 24 : 0);
      if (age < -warms(k)) return;
      if (k === greatest) {
        there.push({
          ...{ ...star, k, age, reached: stay * strength(age) },
          lit: stay * risen(age * HOUR),
        });
        return;
      }
      const lit = smooth(0, 0.07, age) * stay;
      const spread =
        0.04 * smooth(-WARMS, 0, age) + 0.36 * smooth(0, 0.6, age) + 0.6 * smooth(0, 4, age);
      // A great one leads for its own part of the day, and then settles among the others.
      const settles = smooth(5, 9, age);
      const lead = star.kind !== "great" ? 1 : k ? 1.2 - 0.7 * settles : 1.35 - 0.5 * settles;
      const reached = stay * spread * lead * (1 - 0.6 * evening);
      there.push({ ...star, k, age, lit, reached });
    });
    return there;
  };
  /** The stars as they light the picture. While the greatest breaks through that is as they
   * were just before, and `dawn` has the picture its light leaves. */
  let lighting: Shining[] = [];
  let after: Shining[] = [];
  const setHour = (hour: number) => {
    shining = starsAt(hour);
    burst = Math.round((hour - born) * HOUR);
    lighting = isBreaking() ? starsAt(born) : shining;
  };

  // ---- A pixel at an hour.

  yield;
  const { along, across, patch, stream } = yield* makeCurrents(form, width, height);
  /** Which star a pixel's light swells with, counted from 1, and by how much; and how many
   * ticks a flare takes to get there. */
  const whose = new Uint8Array(count);
  const swing = new Uint8Array(count);
  const late = new Uint8Array(count);
  /** How much there is to see of what boils off the dust. */
  const boils = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    if (i % width === 0) yield;
    let most = 0;
    for (const [s, { shed }] of dust.entries())
      most = Math.max(most, (shed[i] as number) * ((seen[s] as Float32Array)[i] as number));
    boils[i] = Math.min(255, 255 * most);
  }
  /** The light that falls on a row, how strong it is by now, and whose it is. */
  let lights: { beam: Beam; by: number; star?: Shining }[] = [];
  const lookAlong = (y: number, stars: readonly Shining[]) => {
    lights = [{ beam: cradle, by: 1 / UNIT }];
    for (const star of stars) {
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
  const shade = (i: number, marks = true) => {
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
    if (marks) stirs(i, x, y, first, most / strength);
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

  const shown = new Uint32Array(data.buffer);
  const base = new Uint32Array(count);
  /** The picture once the greatest star has broken through, and how many rows of it are done;
   * and when its light gets to each pixel. */
  const dawn = new Uint32Array(count);
  let dawned = 0;
  yield;
  const runs = yield* makeRuns(form, stars[greatest] as Newborn, width, height);
  const foresee = () => {
    if (dawned === 0) after = starsAt(born + BIRTH / HOUR);
    lookAlong(dawned, after);
    for (let i = dawned * width, end = i + width; i < end; i++) dawn[i] = shade(i, false);
    dawned++;
  };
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
  const flowing = open.map((past) => 0.5 * FLOWING * (0.2 + 0.8 * past));
  /** How bright a fold of the gas each pixel is on, 0–1. */
  const folds = open.map(
    (past, i) => past * Math.min(1, (near.edge[i] as number) + 0.7 * (far.edge[i] as number)),
  );
  /** A pixel's light while the greatest star's gets to it. */
  const dawning = (i: number) => {
    const by = arrived(burst - (runs[i] as number));
    const from = base[i] as number;
    if (by <= 0) return from;
    const to = dawn[i] as number;
    const channel = (at: number) =>
      Math.round(lerp((from >> at) & 255, (to >> at) & 255, by)) << at;
    return ((255 << 24) | channel(16) | channel(8) | channel(0)) >>> 0;
  };
  const clocks = new Int32Array(256);
  const swings = new Float32Array(256);
  const flares = new Int32Array(256);
  /** The other stars don't flare while the greatest breaks through. */
  let hush = 1;
  /** Which stars there are to stir with at a moment, and where each is in its swell. */
  const wind = (tick: number) => {
    const seen = shining.filter(({ lit }) => lit > 0.5).map(({ k }) => k);
    const { which, since } = flaring(tick, seen);
    flares.fill(-1);
    hush = 1 - smooth(-0.02 * HOUR, 0, burst) * smooth(BIRTH + 0.02 * HOUR, BIRTH, burst);
    for (const { k, kind, lit, age } of shining) {
      const great = kind === "great";
      clocks[k + 1] = breathing(k, great, tick);
      // The greatest stirs the dust round it before there is anything of it to see.
      const stirs = k === greatest ? Math.max(lit, 1.6 * kindled(age) * (1 - lit)) : lit;
      swings[k + 1] = ((great ? GREAT : SMALL) * stirs) / 255;
      if (k === which) flares[k + 1] = since;
    }
  };
  /** Gives pixels their light as it is by now: all of them, or the next few. */
  const stir = (tick: number, all: boolean) => {
    const [on, over, off] = [paced(tick, 13), paced(-tick, 9), paced(tick, 3)];
    const breaking = isBreaking();
    const [step, lane, third] = all
      ? [1, 0, 0]
      : [STIRS, turn % STIRS, Math.floor(turn / STIRS) % 3];
    for (let y = 0; y < height; y++) {
      const shift = ((SHIFTS[y & 3] as number) + lane) % step;
      const end = (y + 1) * width;
      for (let i = y * width + shift, n = y; i < end; i += step, n++) {
        const who = whose[i] as number;
        const boil = boils[i] as number;
        if (who === 0 && boil < 8 && !all && !breaking && n % 3 !== third) continue;
        const flows = swell((along[i] as number) + on) + swell((across[i] as number) + over);
        let by = 1 + (flowing[i] as number) * flows;
        if (boil) by += boil * (BOILING / 255) * swell((stream[i] as number) + off);
        if (who) {
          const flare = flares[who] as number;
          const swells =
            swell((patch[i] as number) + (clocks[who] as number)) +
            (flare < 0 ? 0 : FLARING * hush * flareAt(flare - (late[i] as number)));
          by += (swing[i] as number) * (swings[who] as number) * swells;
        }
        if (breaking) by += CRESTS * (folds[i] as number) * crest(burst - (runs[i] as number));
        lit[i] = gain(breaking ? dawning(i) : (base[i] as number), by);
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
  const heat = [mix(pale, gold, 0.85), mix(pale, gold, 0.4), gold, yellow, red] as const;
  const life = makeLife(palette, heat, unit, small ? Math.sqrt(calm) : 1, lay);
  yield;
  const cocoon = makeCocoon(
    form,
    stars[greatest] as Newborn,
    [
      tinter(palette)(mix(blue, violet, 0.25), dark ? 0.3 * calm : 0.5),
      tinter(palette)(mix(red, yellow, 0.25), dark ? 0.8 * calm : 0.7),
    ],
    heat.map((color) => tinter(palette)(color, calm)).reverse(),
    lay,
  );
  yield;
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
  /** The hour the whole picture was lit for ahead of time, until it is shown. */
  let ready = Number.NaN;
  /** The clock is told by the minute, and the ticks since then say how far into it we are. */
  const tell = (now: number) => {
    const told = hourAt(now);
    // The scene may be made in the midst of a minute, or the computer wake in one.
    if (told !== minute) [minute, since] = [told, now - (now % MINUTE)];
    return told;
  };
  /** With motion reduced the greatest birth is never caught half way: it is over at once. */
  const settled = (told: number) =>
    told >= born && told < born + BIRTH / HOUR ? born + BIRTH / HOUR : told;
  /** The hour to show: as it is told, and how far into its minute it is. */
  const hourOf = (told: number, now: number, still: boolean) =>
    still ? settled(told) : told + Math.min(1, (now - since) / MINUTE) / 60;
  /** Whether the greatest birth is still to come at an hour, goes on, or is over. */
  const stageOf = (hour: number) => {
    const ticks = Math.round((hour - born) * HOUR);
    return ticks < 0 ? 0 : ticks < BIRTH ? 1 : 2;
  };
  /** Whether the hour leaps into, within, out of or over the greatest birth. */
  const leaps = (from: number, to: number) =>
    apart(to, from) * HOUR > LEAP && (stageOf(from) !== stageOf(to) || stageOf(to) === 1);
  /** Gives every pixel the light of the hour. */
  function* relight(still: boolean): Steps<void> {
    yield* lightAll(hour, still);
    for (let y = 0, i = 0; y < height; y++) {
      lookAlong(y, lighting);
      for (const end = i + width; i < end; i++) base[i] = shade(i);
      yield;
    }
    dawned = 0;
    while (isBreaking() && dawned < height) {
      foresee();
      yield;
    }
  }
  /** Before the greatest birth, works out some of the picture it leaves, in time to have it all;
   * and once its light is everywhere, takes that picture for the one there is. */
  const turnTo = () => {
    if (isBreaking()) while (dawned < height) foresee();
    else if (burst >= -FORESEES * HOUR && burst < 0) {
      // This comes round every other tick.
      const rows = Math.ceil((height - dawned) / Math.max(1, Math.floor(-burst / 2) - 1));
      for (let n = 0; n < rows; n++) foresee();
    } else if (dawned > 0) {
      if (burst >= BIRTH && dawned === height) base.set(dawn);
      dawned = 0;
    }
  };
  return {
    *light(now) {
      hour = hourOf(tell(now), now, false);
      setHour(hour);
      yield* relight(false);
      ready = hour;
    },
    draw(now, still = false) {
      const told = tell(now);
      // Behind by more than a few minutes, as when the computer wakes or the hour is dragged
      // along, it catches up at once.
      const next = hourOf(told, now, still);
      const whole = !(apart(told, oldest) < 0.1) || still !== held || leaps(hour, next);
      held = still;
      if (!whole && !still && now % 2 !== 0) {
        refine(hour);
        turnTo();
        return false;
      }
      if (still && !whole) return false;
      const tick = still ? 0 : now;
      hour = next;
      setHour(hour);
      wind(tick);
      if (whole) {
        oldest = began = hour;
        if (still || !(Math.abs(hour - ready) < 0.1) || leaps(ready, hour)) finish(relight(still));
        ready = Number.NaN;
        stir(tick, true);
      } else {
        if (isBreaking() || dawned === height) turnTo();
        // Scattered so that no two neighbours change together.
        const cell = (turn * 37) % CELLS;
        if (cell === 0) [oldest, began] = [began, hour];
        for (let y = cell >> 4; y < height; y += 16) {
          lookAlong(y, lighting);
          for (let i = y * width + (cell & 15), end = (y + 1) * width; i < end; i += 16)
            base[i] = shade(i);
        }
        stir(tick, false);
        turn++;
      }
      shown.set(lit);
      glimmer(tick);
      cocoon(burst, tick);
      for (const star of shining) {
        const own = star.k === greatest ? flash(burst) : 0;
        const flare = Math.max(own, hush * flareAt(flares[star.k + 1] as number));
        if (star.lit <= 0 || star.kind === "buried") continue;
        if (star.kind === "great") {
          const [r, long] = star.k === greatest ? [2.9, 25] : [2.4, 17];
          life.shine(star, tick, flare, r * Math.max(0.7, unit), long * unit);
        } else if (star.kind === "clear")
          life.shine(star, tick, flare, 0.9 * star.size, 5 * star.size * unit);
        else life.system(star, tick, flare);
      }
      return true;
    },
  };
}
