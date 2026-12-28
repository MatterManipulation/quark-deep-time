import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import { type Moment, momentAt } from "./cosmicweb-day.ts";
import { eyeOf, type Way } from "./cosmicweb-eye.ts";
import { clearingsOf, type Fog, fogOf } from "./cosmicweb-fog.ts";
import { galaxiesOf, lightGalaxies } from "./cosmicweb-galaxies.ts";
import { glowOf } from "./cosmicweb-glow.ts";
import { GRAVITY, GRID, historyOf, SIZE } from "./cosmicweb-gravity.ts";
import { type Halos, halosOf } from "./cosmicweb-halos.ts";
import { inksOf, starTone, tonesOf } from "./cosmicweb-inks.ts";
import { type Living, lifeOf, type Point, type Turning } from "./cosmicweb-life.ts";
import { emptyMatter, fineOf, lightMatter, matterAt } from "./cosmicweb-matter.ts";
import { heartsOf, struckBy } from "./cosmicweb-meeting.ts";
import { lightClose, lightNeighbours, platesOf } from "./cosmicweb-near.ts";
import { ripplesOf } from "./cosmicweb-ripples.ts";
import { firstLightOf, type Sky } from "./cosmicweb-sky.ts";
import { embersOf, grainOf, streamsOf } from "./cosmicweb-streams.ts";
import { wavesOf } from "./cosmicweb-waves.ts";
import type { Scene } from "./SceneStage.tsx";
import { keep, type Steps } from "./steps.ts";

/** The universe, chosen among many for one great cluster on one mighty thread. */
const SEED = 3;
/** Where that cluster stands. */
const CLUSTER: Way = [48.5, 26.6, 41.5];

/** The universe is the same in every theme and at every size, so it is made once, each part
 * when an hour first needs it. */
const universe = (() => {
  const ripples = keep(() => ripplesOf(wavesOf(GRID), GRID, SIZE, SEED));
  const parts = {
    galaxies: keep(function* () {
      return yield* galaxiesOf((yield* ripples.steps()).dense, SEED);
    }),
    clears: keep(function* () {
      return yield* clearingsOf((yield* ripples.steps()).dense);
    }),
    wisps: keep(() => fineOf(SEED + 1)),
    sky: keep(firstLightOf),
  };
  /** Matter's history by a gravity so fine. */
  const drawn = (cells: number) => {
    const history = historyOf(ripples, cells);
    return {
      history,
      /** All that no hour has needed yet, but the clock may leap to. */
      rest: keep(function* () {
        yield* history.until(Number.POSITIVE_INFINITY);
        for (const part of Object.values(parts)) yield* part.steps();
      }),
    };
  };
  return {
    ...parts,
    plates: platesOf(),
    fine: drawn(GRAVITY.fine),
    coarse: drawn(GRAVITY.coarse),
  };
})();

/** A new picture is painted every so many ticks, 48 seconds, on a stage of so many pixels a
 * side, or once it is gathered. On a smaller one all moves by fewer pixels, so that each
 * picture lasts longer, by so many times at most. */
const [ROUND, SIDE, LONGER] = [384, 700, 4] as const;
/** How many ticks an hour has. */
const HOUR = 28_800;
/** How many milliseconds of gathering go into a tick, and into a step of the first picture. */
const WORKS = { tick: 3, first: 8 } as const;
/** The clock has jumped when so many ticks are missing, or when it is so many hours from what
 * the ticks since the picture tell. */
const LEAP = { hours: 0.06, ticks: 80 } as const;
/** How many hours lie between two, the shorter way round the clock. */
const apart = (a: number, b: number) => Math.abs(((a - b + 36) % 24) - 12);
/** How wide a tile of the dither is, in pixels. */
const TILE = 8;
/** How many of a tile's pixels are painted in a step of the first picture. */
const PAINTS = 8;
/** The faintest light that shows, how many times that of the middling pixel it is at least,
 * and how many doublings of it lie up to the brightest. */
const [DARK, EMPTY, SPAN] = [8, 0.4, 8] as const;
/** How much brighter an ember glows at most: in the web, and so much more before it. */
const EMBERS = { old: 0.8, young: 1.1 } as const;
/** Eases the brightest off, so that only a few points are nearly white. */
const shoulder = (much: number) =>
  much < 0.66 ? much : 0.66 + 0.34 * (1 - Math.exp((0.66 - much) / 0.5));

/** The cosmic web from within, one day the whole life of the universe: its first light at
 * midnight, the first stars before the morning, the web drawing itself together through the
 * day, today in the afternoon, two great clusters falling through each other at five, and
 * a quiet far future in the evening. Matter and galaxies move as gravity moved them in a
 * simulation made on the spot (`cosmicweb-gravity.ts`). */
export function createCosmicWeb(
  palette: ThemePalette,
  width: number,
  height: number,
  small: boolean,
  hourAt: (tick: number) => number,
): Scene {
  const size = width * height;
  const { history, rest: unneeded } = small ? universe.coarse : universe.fine;
  const round = Math.round(ROUND * Math.min(LONGER, Math.max(1, SIDE / Math.sqrt(size))));
  const data = new Uint8ClampedArray(size * 4);
  const words = new Uint32Array(data.buffer);
  const ink = inksOf(palette, small);
  const gas = glowOf(width, height);
  const stars = glowOf(width, height);
  const matter = emptyMatter();
  const fogs = keep(function* () {
    return fogOf(width, height, yield* universe.clears.steps());
  });
  /** The tones of the picture that is seen, and of the next. */
  let shown = tonesOf(size);
  let coming = tonesOf(size);
  const order = Array.from({ length: TILE * TILE }, (_, k): [x: number, y: number] => [
    k % TILE,
    Math.floor(k / TILE),
  ]).sort((a, b) => pixelArt.threshold(...a) - pixelArt.threshold(...b));

  /** Turns the light gathered for a moment into the tones of the next picture. */
  function* develop(now: Moment, sky?: Sky, fog?: Fog): Steps<void> {
    const [l, w, sl, sw] = [gas.light, gas.warm, stars.light, stars.warm];
    // Half of any picture is empty space, and stays dark.
    const some = Float32Array.from(
      { length: Math.floor(size / 61) },
      (_, k) => l[k * 61] as number,
    );
    some.sort();
    const empty = EMPTY + (1 - EMPTY) * now.young;
    const dark = Math.max(DARK, (some[some.length >> 1] as number) * empty);
    const steep = ((1 + 1.7 * now.young) * now.lifted) / SPAN;
    for (let i = 0; i < size; i++) {
      const lit = l[i] as number;
      let heat = (w[i] as number) / (lit + 1e-6);
      let much = Math.max(0, shoulder(Math.log2(lit / dark + 1e-6) * steep)) * now.gathers;
      /** Lays another light over it, so bright and so hot. */
      const over = (own: number, hot: number) => {
        heat = (much * heat + own * hot) / (much + own + 1e-6);
        much = 1 - (1 - much) * (1 - own);
      };
      if (fog) {
        over(Math.min(1, fog.warm[i] as number) * now.fogs, 0.5);
        over(Math.min(1, fog.cool[i] as number) * now.fogs * (1 - 0.8 * now.cleared), 0.04);
      }
      if (sky) {
        const own = sky(i % width, Math.floor(i / width));
        // Its cold spots go toward violet, its warm ones toward gold.
        over(Math.max(0, now.glows * (0.235 + 0.066 * own)), 0.47 + 0.11 * Math.min(0.3, own));
      }
      const starry = (sl[i] as number) * now.shines;
      coming.gas[i] = much * 255;
      coming.heat[i] = heat * 255;
      coming.stars[i] = starTone(starry);
      coming.age[i] = ((sw[i] as number) / ((sl[i] as number) + 1e-6)) * 255;
      if (i % 8192 === 0) yield;
    }
  }
  /** All that lives in the picture that is coming. */
  let living: Living | undefined;
  /** What is still to be found of what lives in the first picture. */
  let rousing: Steps<void> | undefined;
  /** The hour the picture that is seen is of. */
  let seen: number | undefined;
  /** Gathers all that shines at an hour, roughly while the clock leaps. */
  function* gather(hour: number, rough: boolean): Steps<void> {
    rousing = undefined;
    const points: Point[] = [];
    let turning: Turning[] = [];
    let halos: Halos | undefined;
    const now = momentAt(hour);
    const from = CLUSTER.map((c, k) => c + (now.from[k] as number)) as unknown as Way;
    const to = CLUSTER.map((c, k) => c + (now.to[k] as number)) as unknown as Way;
    const eye = eyeOf(from, to, now.roll, width, height, now.zoom);
    gas.clear();
    stars.clear();
    const fog = now.fogs > 0 ? yield* fogs.steps() : undefined;
    if (fog) yield* fog.march(eye, now.cleared, rough);
    if (now.shines > 0) {
      const { plates } = universe;
      yield* matterAt(yield* history.until(now.grown), now.grown, matter);
      halos = yield* halosOf(matter.at, heartsOf(matter.at));
      yield* lightMatter(
        matter,
        halos,
        yield* struckBy(now.shock, matter.at),
        yield* universe.wisps.steps(),
        now.grown,
        eye,
        rough,
        gas,
      );
      yield* gas.gather();
      const close = yield* lightGalaxies(
        yield* universe.galaxies.steps(),
        matter,
        halos,
        now.grown,
        eye,
        rough,
        (x, y, depth) => (fog ? fog.through(x, y, depth) ** (0.6 * now.fogs) : 1),
        stars,
        points,
      );
      yield* stars.gather();
      yield* lightClose(plates, close, stars, width);
      turning = yield* lightNeighbours(
        plates,
        now.from,
        now.roll,
        eye,
        stars,
        width,
        height,
        now.shines,
        coming,
      );
    }
    const sky = now.glows > 0 ? yield* universe.sky.steps() : undefined;
    yield* develop(now, sky?.(width, height, now.turned), fog);
    const { gas: lit } = coming;
    const stirs = points.map((one) => ({ ...one, flux: one.flux * now.shines }));
    /** Finds where the gas of this picture glows and streams. */
    const rouse = function* (): Steps<void> {
      const takes = new Uint8Array(size);
      const grain = yield* grainOf(lit, width, height, takes);
      const embers = embersOf(lit, width, height, EMBERS.old + EMBERS.young * now.young);
      yield;
      const moments = halos && (yield* history.until(now.grown));
      const streams =
        halos && moments
          ? yield* streamsOf(moments, matter, halos, now.grown, eye, lit, grain)
          : [];
      living = { points: stirs, streams, embers, turning, takes };
    };
    if (seen !== undefined) return yield* rouse();
    // Nobody waits for that before the first picture is there.
    living = { points: stirs, streams: [], embers: [], turning, takes: new Uint8Array(size) };
    rousing = rouse();
  }
  /** How many of a tile's pixels show the picture that is seen: the others still show the
   * one before it. */
  let painted = 0;
  /** When each of them is painted, row by row. */
  const turns = new Uint8Array(order.length);
  for (const [k, [x, y]] of order.entries()) turns[y * TILE + x] = k;
  const life = lifeOf(width, height, (i, melts) => {
    const [x, y] = [i % width, Math.floor(i / width)];
    const old = melts && (turns[(y % TILE) * TILE + (x % TILE)] as number) >= painted;
    words[i] = ink(old ? coming : shown, life.lifts, i, x, y);
  });
  const paint = (from: number, to: number) => {
    for (const [left, top] of order.slice(from, to))
      for (let y = top; y < height; y += TILE)
        for (let x = left; x < width; x += TILE) {
          const i = y * width + x;
          words[i] = ink(shown, life.lifts, i, x, y);
        }
  };

  /** The last tick a picture was asked for. */
  let last = 0;
  /** The next picture on its way. */
  let next: { steps: Steps<void>; hour: number; tick: number; ready: boolean } | undefined;
  /** The tick the picture that is seen was gathered for. */
  let meant = 0;
  /** When the picture that is seen was put up. */
  let begun = 0;
  /** Takes steps for so many milliseconds, and says whether that was the last of them. */
  const go = (steps: Steps<unknown>, most: number) => {
    const until = performance.now() + most;
    while (performance.now() < until) if (steps.next().done) return true;
    return false;
  };
  /** Goes on with the next picture, for a tick, for so many milliseconds, and says whether it
   * is done. */
  const work = (tick: number, most: number, rough = false): boolean => {
    if (!next) {
      const hour = hourAt(tick);
      next = { steps: gather(hour, rough), hour, tick, ready: false };
    }
    next.ready ||= go(next.steps, most);
    return next.ready;
  };
  /** What no hour has needed yet is made while there is nothing else to do. */
  const rest = unneeded.steps();
  /** Puts the next picture up: painted whole, or bit by bit from here on. */
  const turn = (tick: number, whole: boolean, still = false) => {
    const sudden = whole || seen === undefined;
    seen = next?.hour;
    meant = next?.tick ?? tick;
    next = undefined;
    [shown, coming] = [coming, shown];
    if (living) life.renew(living, tick, sudden);
    begun = tick;
    painted = whole ? order.length : 0;
    if (whole && !still) life.stir(tick);
    if (whole) paint(0, order.length);
  };
  return {
    pixels: { width, height, data },
    prepare(tick) {
      if (seen === undefined) {
        if (work(tick, WORKS.first)) {
          turn(tick, false);
          last = tick;
        }
        return true;
      }
      if (painted === order.length) return false;
      paint(painted, painted + PAINTS);
      painted += PAINTS;
      return true;
    },
    draw(tick, still = false) {
      const hour = hourAt(tick);
      const leapt = !still && Math.abs(tick - last) > LEAP.ticks;
      // A machine that is late with a picture goes on with the one it has.
      const late = still ? 0 : Math.max(0, tick - meant) / HOUR;
      last = tick;
      if (seen === undefined || leapt || apart(hour, seen) > LEAP.hours + late) {
        if (next && apart(next.hour, hour) > LEAP.hours) next = undefined;
        const rough = seen !== undefined && !still;
        while (!work(tick, Number.POSITIVE_INFINITY, rough));
        turn(tick, true, still);
        // A rough picture gives way to a fine one as soon as that is ready.
        if (rough) begun = tick - round;
        return true;
      }
      if (still) {
        if (!life.still()) return false;
        painted = order.length;
        paint(0, painted);
        return true;
      }
      // The next picture waits until the one before this is no longer needed.
      if (painted < order.length) paint(painted, ++painted);
      else if (rousing) {
        if (go(rousing, WORKS.tick)) {
          rousing = undefined;
          if (living) life.renew(living, tick, false);
        }
      } else if (work(Math.max(tick, begun + round), WORKS.tick)) {
        if (tick - begun >= round) turn(tick, false);
        else go(rest, WORKS.tick);
      }
      life.stir(tick);
      return true;
    },
  };
}
