import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import { cloudsFor, paintCloud } from "./island-clouds.ts";
import { feel, makeDress, paintLand, paintNeighbour } from "./island-dress.ts";
import { paintFalls } from "./island-falls.ts";
import {
  billows,
  glow,
  lift,
  makeSmoke,
  meetings,
  type Plume,
  paintPlume,
  paintSparks,
  type Thrown,
  TURNS,
  wipePlume,
} from "./island-fire.ts";
import { forest } from "./island-forest.ts";
import { type Gradual, gradual } from "./island-growing.ts";
import { CELL, CELLS, detail, FINE, land, landAt, MIDDLE } from "./island-land.ts";
import { blend, type Light, lightOf } from "./island-light.ts";
import { paintRays } from "./island-rays.ts";
import { raisePalms } from "./island-reef.ts";
import {
  gatherSwell,
  type Living,
  mirrorLand,
  NEXT,
  nothingLiving,
  paintSea,
  type Sea,
  settle,
} from "./island-sea.ts";
import { breakShore } from "./island-shore.ts";
import { paintBow, paintMoon, paintShafts, paintSky } from "./island-sky.ts";
import { paintMilkyWay, paintStars, scatter } from "./island-stars.ts";
import { makeSwell, roll } from "./island-swell.ts";
import { type Eye, grain, look, type Place, type Seen, shade } from "./island-view.ts";
import type { Scene } from "./SceneStage.tsx";
import { smooth } from "./scene-noise.ts";
import { spectrum } from "./spectrum.ts";

const { rgb: channels } = pixelArt;
const lerp = (from: number, to: number, by: number) => from + (to - from) * by;
const stars = gradual(() => scatter(30000));

/** By the hour, how far before the island the eye is, how far right of it the island lies, how
 * high the eye is, and how far down the stage the horizon lies. It keeps low, so the peaks
 * stand against the sky, and rises in the afternoon to look into the lagoon: all far too
 * slowly to see. */
const STANDS = [
  [0, 13, -0.6, 1, 0.52],
  [3, 6.4, 0.5, 0.42, 0.6],
  [5, 7, 0.6, 0.42, 0.62],
  [7, 9.4, 1.4, 0.36, 0.65],
  [9.5, 11, 1.8, 0.34, 0.67],
  [13, 10.8, 1.9, 0.38, 0.66],
  [15.8, 9.8, 2.6, 1.3, 0.38],
  [18.4, 10.4, -0.6, 0.62, 0.5],
  [21, 13, -0.6, 1, 0.52],
  [24, 13, -0.6, 1, 0.52],
] as const;
function standAt(hour: number, small: boolean) {
  let next = 1;
  while (hour > (STANDS[next] as (typeof STANDS)[number])[0]) next++;
  const [from, ...a] = STANDS[next - 1] as (typeof STANDS)[number];
  const [to, ...b] = STANDS[next] as (typeof STANDS)[number];
  const by = smooth(from, to, hour);
  const [back, aside, up, level] = a.map((value, n) => lerp(value, b[n] as number, by)) as [
    number,
    number,
    number,
    number,
  ];
  return small
    ? { back, aside: aside * 0.42, up: up * 1.35, level: level * 0.72 + 0.18 }
    : { back, aside, up, level };
}

/** Where the neighbour stands from an island: on the sister chain beside its own. */
const NEIGHBOUR: Place = { back: 32, aside: -15.5 };
/** When the eye leaves the old island for the new, and has come to it, in hours. */
const [LEAVES, COMES] = [0.15, 3];

/** How often the picture is painted anew, in paintings an hour: oftener on the way. */
const [OFTEN, SELDOM] = [180, 110];
const stepOf = (hour: number) =>
  Math.floor(hour < COMES ? hour * OFTEN : COMES * OFTEN + (hour - COMES) * SELDOM);
const STEPS = COMES * OFTEN + (24 - COMES) * SELDOM;
const hourOf = (step: number) =>
  step < COMES * OFTEN ? step / OFTEN : COMES + (step - COMES * OFTEN) / SELDOM;
/** How many steps the clock may run ahead before the picture catches up at once. */
const BEHIND = 8;
/** Ticks a new picture takes to come through the old, and ticks a second. */
const [THROUGH, SECOND] = [8, 8];
const MINUTE = 60 * SECOND;
/** How long the scene is prepared for at a time, in milliseconds: half a frame. */
const SLICE = 8;
/** The sea rolls a part of its pixels at a time, this many parts in turn. */
const ROLLS = 7;
const BIRDS = 9;
/** How many pixels a common stage has. */
const COMMON = 576 * 360;

/** An island's whole life in a day: fire breaks the sea in the small hours, a mountain
 * rises, greens, is carved by rain and sinks inside its reef, until at night a ring of
 * coral is left, and the sea glows farther on. */
export function createIsland(
  palette: ThemePalette,
  width: number,
  height: number,
  small: boolean,
  hourAt: (tick: number) => number,
): Scene {
  const lights = lightOf(palette, small);
  const { kinds, ink } = lights;
  const hues = spectrum(palette);
  /** A rainbow's hues, from violet inside to red. */
  const bow = Array.from({ length: 24 }, (_, n) =>
    channels(hues(n / 23)).map((value) => value / 255),
  );
  const focal = small ? width * 1.85 : Math.max(width, height * 1.6) * 0.96;
  const count = width * height;
  const larger = Math.max(1, Math.sqrt(count / COMMON));
  const rgb = new Float32Array(count * 3);
  const words = new Uint32Array(count);
  /** The picture without what moves on it, and the next one. */
  const base = new Uint32Array(count);
  const next = new Uint32Array(count);
  const covered = new Uint8Array(count);
  const seen: Seen = {
    k: new Float32Array(count),
    j: new Float32Array(count),
    far: new Float32Array(count),
    beyond: new Float32Array(count),
  };
  const ground = new Float32Array(CELLS * CELLS);
  const fine = new Float32Array(FINE * FINE);
  const clothes = makeDress();
  const clouds = cloudsFor(focal, small);
  /** The sea that rolls now, and the next one while it is worked out. */
  let rolling = makeSwell(count);
  let brewing = makeSwell(count);
  /** What the first picture waits for. */
  const growing: Gradual<object>[] = [
    land,
    forest,
    billows,
    stars,
    ...clouds.map(({ heap }) => heap),
  ];
  const still = new Uint8Array(count);
  const smoke = makeSmoke(count);

  /** A burning vent, and the lava thrown up in it while it is strong. */
  interface Fire {
    /** What rises from the vent, and the steam from where its lava meets the sea. */
    plumes: Plume[];
    sparks: { x: number; y: number; size: number } | undefined;
  }
  /** What is on the stage, beside its pixels. */
  interface Shown {
    living: Living;
    fire: Fire | undefined;
    /** Whether the island has life for birds to come to. */
    birds: boolean;
    light: Light;
    far: Uint8Array;
  }
  let shown: Shown | undefined;
  /** Where the birds were a paint ago. */
  let flew: number[] = [];
  const thrown: Thrown = [];
  let done = -1;
  let jobs: (() => void)[] = [];
  let through = THROUGH;

  /** The fire of the island being born at `hour`: this day's, or toward midnight the next. */
  const fireAt = (
    eye: Eye,
    hour: number,
    place: Place,
    peak: number,
    met: readonly number[],
  ): Fire | undefined => {
    const age = hour > 12 ? hour - 24 : hour;
    const strong = smooth(-2.2, -0.6, age) * (1 - smooth(4.6, 6.4, age));
    const smoke = smooth(-2.2, -0.6, age) * (1 - smooth(7.6, 9.2, age));
    if (smoke <= 0) return undefined;
    const scale = eye.focal / place.back;
    const x = eye.ahead + (0.5 + place.aside) * scale;
    // Once the vent is a wide crater its steam comes up from behind the rim.
    const top = Math.max(0, peak * lerp(0.86, 0.99, smooth(5.6, 7.2, age)));
    const y = eye.horizon + (eye.up - top) * scale;
    const haze = 1 - Math.exp(-place.back / 85);
    const plume: Plume = {
      x,
      y,
      tall: scale * lerp(1.3, 4.6, strong),
      foot: scale * lerp(0.06, 0.13, strong),
      spread: lerp(0.19, 0.27, strong),
      lean: lerp(0.8, 0.34, strong),
      thick: lerp(0.45, 1, strong) * smooth(0, 0.3, smoke),
      fire: strong,
      ash: 0.55 * smooth(3.4, 0.6, age) * strong,
      haze,
      puffs: 110,
    };
    const steam = met.map((i): Plume => {
      const back = place.back + (((i / CELLS) | 0) - MIDDLE) * CELL;
      const by = eye.focal / back;
      const size = 0.7 + 0.6 * pixelArt.hash(i, 3);
      return {
        x: eye.ahead + (((i % CELLS) - MIDDLE) * CELL + place.aside) * by,
        y: eye.horizon + eye.up * by,
        tall: by * 0.16 * (1 + hour) * size,
        foot: by * 0.035,
        spread: 0.3,
        lean: 0.6,
        thick: 0.85 * strong,
        fire: 0.42 * strong,
        ash: 0,
        haze,
        puffs: 22,
      };
    });
    return {
      plumes: [plume, ...steam],
      sparks: strong > 0.05 ? { x, y, size: scale * 0.5 * strong } : undefined,
    };
  };

  /** The jobs that paint `step` into `next` as it is at `seconds`, and those that then set
   * its sea rolling, each short enough for one tick. */
  const plan = (step: number, seconds: number) => {
    const island = land.whole();
    const hour = hourOf(step);
    const light = lights.lightAt(hour);
    const stand = standAt(hour, small);
    const part = smooth(LEAVES, COMES, hour);
    const { back: start, aside: beside } = standAt(24, small);
    const old = hour < COMES;
    const place = old
      ? {
          back: lerp(start + NEXT.back, standAt(COMES, small).back, part),
          aside: lerp(beside + NEXT.aside, stand.aside, part),
        }
      : stand;
    const gone = start - place.back + (hour < 12 ? NEXT.back : 0);
    const reefPlace = old ? { back: start - gone, aside: beside - NEXT.aside * part } : stand;
    const firePlace =
      hour > 12 ? { back: stand.back + NEXT.back, aside: stand.aside + NEXT.aside } : place;
    const horizon = Math.round(height * stand.level);
    const eye: Eye = { width, height, focal, horizon, ahead: width / 2, up: stand.up };
    const living = nothingLiving();
    let peak = 0;
    let burning: Fire | undefined;
    // Shadows of the fair-weather clouds overhead, which are out of the picture.
    const shadow = (x: number, z: number) => {
      const patch =
        grain(x * 1.1 + z * 0.8 + hour * 3 + 10, z * 1.2 - x * 0.7 + hour * 8) +
        (grain(x * 5 - z * 3, z * 5 + x * 3 + hour * 8) - 0.5) * 0.34;
      return 1 - 0.85 * light.day * smooth(0.55, 0.68, patch);
    };
    const sea: Sea = {
      eye,
      seen,
      land: island,
      ground,
      place,
      reefPlace,
      gone,
      reefAge: old ? hour + 24 : hour,
      lights,
      light,
      shadow,
    };
    /** The same work on bands of rows or columns, a job each, and more of them on a large
     * stage. */
    const bands = (
      from: number,
      to: number,
      share: number,
      work: (from: number, to: number) => void,
    ) => {
      const parts = Math.ceil(share * larger);
      return Array.from(
        { length: parts },
        (_, n) => () =>
          work(Math.round(lerp(from, to, n / parts)), Math.round(lerp(from, to, (n + 1) / parts))),
      );
    };
    // The eye passes the old island's neighbour on its way, and toward midnight the next
    // one's comes up out of the haze.
    const besideIt = ({ back, aside }: Place): Place => ({
      back: back + NEIGHBOUR.back,
      aside: aside + NEIGHBOUR.aside,
    });
    const ahead = smooth(19, 23, hour);
    const neighbours = [
      { place: besideIt(place), age: hour, shows: 1 },
      ...(old ? [{ place: besideIt(reefPlace), age: hour + 24, shows: 1 }] : []),
      ...(ahead > 0 ? [{ place: besideIt(firePlace), age: hour - 24, shows: ahead }] : []),
    ];
    const paint = [
      () => {
        landAt(island, hour, ground, clothes.heat);
        for (let i = 0; i < ground.length; i++) peak = Math.max(peak, ground[i] as number);
      },
      () => shade(ground, light.lamp, clothes.lit, clothes.roof),
      () => feel(ground, clothes, hour < 9.4),
      () => detail(island, ground, hour, fine),
      ...bands(0, width, 8, (from, to) => look(from, to, eye, place, fine, seen)),
      ...bands(0, horizon, 3, (from, to) =>
        paintSky(rgb, from, to, eye, light, blend(kinds.molten, kinds.foam, 0.3 + 0.6 * light.day)),
      ),
      ...bands(0, horizon, light.night > 0 ? 10 : 0, (from, to) =>
        paintMilkyWay(rgb, from, to, eye, hour, light.night, lights),
      ),
      () => paintStars(rgb, eye, hour, light.night, stars.whole(), lights),
      () => paintMoon(rgb, eye, light, kinds.star),
      ...neighbours.flatMap(({ place, age, shows }) =>
        bands(0, width, 2, (from, to) =>
          paintNeighbour(rgb, seen, from, to, eye, place, island, age, shows, lights, light),
        ),
      ),
      ...bands(0, height, 12, (from, to) =>
        paintLand(rgb, from, to, {
          eye,
          seen,
          place,
          land: island,
          broad: ground,
          fine,
          clothes,
          age: hour,
          lights,
          light,
          shadow,
        }),
      ),
      () => {
        const met = old && hour > 1.2 ? meetings(clothes.heat, ground, CELLS) : [];
        burning = fireAt(eye, hour, firePlace, peak, met);
        const fire = burning?.plumes[0]?.fire ?? 0;
        if (fire > 0)
          sea.fire = {
            x: firePlace.aside + 0.5,
            y: Math.max(0.12, peak + 0.15),
            z: firePlace.back,
            strong: fire,
          };
      },
      ...bands(horizon, height, 18, (from, to) => paintSea(rgb, from, to, sea, living, seconds)),
      ...bands(0, height, 3, (from, to) => {
        const vent = burning?.plumes[0];
        if (vent) glow(rgb, from, to, eye, vent, lights);
      }),
      ...bands(0, width, 3, (from, to) => mirrorLand(rgb, from, to, sea)),
      () => paintFalls(rgb, sea, fine, clothes.lit, living),
      () => breakShore(rgb, sea, living),
      ...bands(horizon, height, 5, (from, to) => raisePalms(rgb, from, to, sea)),
      () => covered.fill(0),
      ...clouds.map(
        (cloud) => () =>
          paintCloud(rgb, covered, eye, seen, place, cloud, lights, light, hour, peak),
      ),
      ...bands(0, height, 6, (from, to) =>
        paintRays(rgb, from, to, eye, seen, place, clothes.roof, clothes.eaves, light),
      ),
      ...bands(0, height, 4, (from, to) =>
        paintShafts(rgb, from, to, covered, seen.far, eye, light),
      ),
      ...bands(0, height, 3, (from, to) =>
        paintBow(rgb, from, to, eye, seen.far, light, hour, bow),
      ),
      ...bands(0, height, 4, (from, to) => {
        for (let y = from, at = from * width; y < to; y++)
          for (let x = 0; x < width; x++, at++)
            next[at] = ink(
              rgb[at * 3] as number,
              rgb[at * 3 + 1] as number,
              rgb[at * 3 + 2] as number,
              x,
              y,
            );
      }),
      () => settle(rgb, width, lights, living),
      () => {
        shown = { living, fire: burning, birds: hour > 6.2, light, far: covered.slice() };
        done = step;
        through = 0;
      },
    ];
    // What moves by itself, and what is not water, the swell leaves alone.
    const stir = [
      () => {
        brewing.count = 0;
        brewing.mine.fill(0);
        still.set(covered);
        for (const { at } of [living.surf, living.glint]) for (const i of at) still[i] = 1;
      },
      ...bands(horizon, height, 46, (from, to) =>
        gatherSwell(rgb, from, to, sea, still, brewing, seconds),
      ),
      () => {
        for (let n = 0; n < rolling.count; n++) {
          const at = rolling.at[n] as number;
          if (!brewing.mine[at]) words[at] = base[at] as number;
        }
        [rolling, brewing] = [brewing, rolling];
      },
    ];
    return { paint, stir };
  };

  /** Lets the next picture through, an eighth of its pixels at a time. */
  const come = (all: boolean) => {
    lift(words, thrown);
    if (all) {
      base.set(next);
      words.set(next);
      through = THROUGH;
      return;
    }
    for (let y = 0, at = 0; y < height; y++)
      for (let x = 0; x < width; x++, at++)
        if (((x * 5 + y * 3) & 7) === through) {
          base[at] = next[at] as number;
          if (!rolling.mine[at]) words[at] = base[at] as number;
        }
    through++;
  };

  /** White terns, a few together, wheeling along the shore by day. */
  const fly = (seconds: number, { day, beam, shed }: Light, far: Uint8Array) => {
    for (const at of flew) words[at] = base[at] as number;
    flew = [];
    if (day < 0.25 || !shown?.birds) return;
    const white = [0, 1, 2].map(
      (c) => (kinds.foam[c] as number) * ((beam[c] as number) * 0.85 + (shed[c] as number) * 0.6),
    ) as [number, number, number];
    for (let n = 0; n < BIRDS; n++) {
      const flock = n < BIRDS * 0.6 ? 0 : 1;
      const turn = (seconds / (150 + flock * 47)) * Math.PI * 2 + flock * 2.4 - n * 0.045;
      const x = Math.round(
        width * (0.4 + 0.2 * flock + (0.16 + 0.03 * flock) * Math.sin(turn)) +
          9 * Math.sin(turn * 5 + n * 2.1),
      );
      const y = Math.round(
        height * 0.5 +
          height * (0.2 + 0.05 * flock + 0.05 * Math.cos(turn * 2 + flock)) +
          4 * Math.sin(turn * 7 + n * 1.3),
      );
      const down = Math.sin(seconds * 5 + n * 1.9) > 0.2 ? 1 : 0;
      for (const [dx, dy] of [
        [0, 0],
        [1, -down],
      ] as const) {
        const [px, py] = [x + dx, y + dy];
        if (px < 0 || py < 0 || px >= width || py >= height || far[py * width + px]) continue;
        const by = dx === 0 ? 0.95 : 0.6;
        words[py * width + px] = ink(white[0] * by, white[1] * by, white[2] * by, px, py);
        flew.push(py * width + px);
      }
    }
  };

  /** Moves what moves: a part of it in its turn, or `all`. While a new picture comes through,
   * `part` is the part of the stage that just did. */
  const move = (tick: number, all: boolean, part?: number) => {
    if (!shown) return;
    const {
      living: { surf, glint },
      fire,
      light,
      far,
    } = shown;
    const seconds = tick / SECOND;
    lift(words, thrown);
    roll(words, rolling, seconds, all ? 0 : tick % ROLLS, all ? 1 : ROLLS);
    const turn = all || part !== undefined ? 1 : 4;
    for (let n = tick % turn; n < surf.at.length; n += turn) {
      const at = surf.at[n] as number;
      if (far[at]) continue;
      const wave = (surf.turn[n] as number) + seconds / 11;
      const along = wave - Math.floor(wave);
      const foam = smooth(0, 0.16, along) * (1 - smooth(0.25, 1, along));
      words[at] = surf.inks[n * 4 + Math.min(3, Math.floor(foam * 4))] as number;
    }
    for (let n = tick % turn; n < glint.at.length; n += turn) {
      const at = glint.at[n] as number;
      if (far[at]) continue;
      const wave = (glint.turn[n] as number) + seconds / 5;
      words[at] = glint.inks[n * 2 + (wave - Math.floor(wave) < 0.22 ? 1 : 0)] as number;
    }
    if (tick % 2 === 0 || turn === 1) fly(seconds, light, far);
    if (!fire) return;
    const smoking = all ? undefined : (part ?? tick % TURNS);
    for (const plume of fire.plumes) wipePlume(words, base, width, height, plume, smoking);
    for (const plume of fire.plumes)
      paintPlume(words, width, height, plume, seconds, smoking, smoke, lights, light);
    const { sparks } = fire;
    if (sparks)
      paintSparks(words, width, height, sparks.x, sparks.y, sparks.size, seconds, thrown, lights);
  };

  /** The clock tells minutes; the tick tells the seconds of one. */
  const stepAt = (tick: number) => stepOf((hourAt(tick) + (tick % MINUTE) / MINUTE / 60) % 24);

  /** Starts on the picture of `step`. */
  const begin = (step: number, tick: number) => {
    const { paint, stir } = plan(step, tick / SECOND);
    jobs = [...paint, ...stir];
  };

  return {
    pixels: { width, height, data: new Uint8ClampedArray(words.buffer) },
    prepare(tick) {
      const until = performance.now() + SLICE;
      while (performance.now() < until)
        if (growing[0]?.now()) growing.shift();
        else if (growing[0]) growing[0].grow();
        else if (jobs.length > 0) jobs.shift()?.();
        else if (done < 0) {
          begin(stepAt(tick), tick);
          jobs.push(() => come(true));
          for (let part = 0; part < TURNS; part++) jobs.push(() => move(tick, false, part));
        } else return false;
      return true;
    },
    draw(tick, still) {
      const step = stepAt(tick);
      const ahead = (step - done + STEPS) % STEPS;
      const apart = done < 0 ? STEPS : Math.min(ahead, STEPS - ahead);
      if (apart > BEHIND || (still && apart > 0)) {
        const { paint, stir } = plan(step, tick / SECOND);
        for (const job of paint) job();
        jobs = stir;
        rolling.count = 0;
        rolling.mine.fill(0);
        come(true);
        move(tick, true);
        return true;
      }
      if (still) return false;
      if (jobs.length === 0 && step !== done) begin(step, tick);
      jobs.shift()?.();
      // What moves is painted at once over each part of a new picture, so none of it blinks.
      const part = through < THROUGH ? through : undefined;
      if (part !== undefined) come(false);
      move(tick, false, part);
      return true;
    },
  };
}
