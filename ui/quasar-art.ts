import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import { type Aim, aimAt } from "./quasar-aim.ts";
import { apart } from "./quasar-day.ts";
import { inksOf } from "./quasar-inks.ts";
import { lifeOf } from "./quasar-life.ts";
import { lightOf } from "./quasar-light.ts";
import { overOf, PARTS, UNSEEN } from "./quasar-over.ts";
import { placeOf } from "./quasar-place.ts";
import { storyAt } from "./quasar-story.ts";
import type { Scene } from "./SceneStage.tsx";
import type { Steps } from "./steps.ts";

const { threshold } = pixelArt;

/** The light of the next picture is gathered over this many ticks, 8 seconds, while the last
 * one is painted. What moves sooner than that is laid over it. */
const ROUND = 64;
/** The clock tells whole minutes, and a minute has so many ticks. */
const MINUTE = 480;
/** The clock has jumped when its hour, or the tick, is this far from the last picture's. */
const LEAP = { hours: 0.02, ticks: ROUND * 2 } as const;
/** How wide a tile of the dither is, in pixels. */
const TILE = 8;
/** How many milliseconds at a time go into the first picture, and then, a tick, into what
 * comes later: on a small stage no more than one step. */
const MAKES = { first: 7, later: 4 } as const;
/** How long before an hour comes a small stage starts on what it needs, in hours. What is
 * needed sooner than it could be made that way is made with the first picture. */
const AHEAD = { starts: 0.5, soon: 0.1 } as const;
/** How many rows of the first picture are gathered at a time. */
const ROWS = 4;

/** Where one of `parts` begins. */
const share = (whole: number, part: number, parts: number) => Math.floor((whole * part) / parts);

/** A galaxy wakes. Gas falls to its heart after noon, the engine there lights up, and at five
 * two jets blow lobes larger than the galaxy into the gas of its cluster; by the next morning
 * it is spent, and what it blew goes on rising, red and dim. Every light is worked out for itself
 * first, and only then turned into a theme's inks. */
export function createQuasar(
  palette: ThemePalette,
  width: number,
  height: number,
  small: boolean,
  hourAt: (tick: number) => number,
): Scene {
  const place = placeOf(width, height, small);
  const inks = inksOf(palette, small);
  const { settle, maps, gather, ...lit } = lightOf(place, inks);
  const over = overOf(width, height, inks.dark);
  const life = lifeOf(place, inks, over, lit);
  const size = width * height;
  const data = new Uint8ClampedArray(size * 4);
  const words = new Uint32Array(data.buffer);
  /** The light of the picture that is seen, and of the next, `PARTS` numbers a pixel. */
  let shown = new Float32Array(size * PARTS);
  let coming = new Float32Array(size * PARTS);
  /** The places in a tile, in the order of the dither: painted so, one picture melts into
   * the next and nothing sweeps. */
  const order = Array.from({ length: TILE * TILE }, (_, k): [x: number, y: number] => [
    k % TILE,
    Math.floor(k / TILE),
  ]).sort((a, b) => threshold(...a) - threshold(...b));

  const { base, extra } = over;
  /** Paints a pixel, with what lives in it. */
  const put = (i: number, dither: number) => {
    const o = i * PARTS;
    const r = Math.max(0, (base[o] as number) + (extra[o] as number));
    const g = Math.max(0, (base[o + 1] as number) + (extra[o + 1] as number));
    const b = Math.max(0, (base[o + 2] as number) + (extra[o + 2] as number));
    const dust = Math.min(1, (base[o + 3] as number) + (extra[o + 3] as number));
    words[i] = inks.ink(r, g, b, dust, dither);
  };
  const paint = (i: number) => put(i, threshold(i % width, Math.floor(i / width)));
  /** Brings a pixel's light nearer to the next picture's, and says whether it had changed. */
  const near = (at: number, by: number) => {
    const o = at * PARTS;
    const r = (shown[o] as number) - (base[o] as number);
    const g = (shown[o + 1] as number) - (base[o + 1] as number);
    const b = (shown[o + 2] as number) - (base[o + 2] as number);
    const dust = (shown[o + 3] as number) - (base[o + 3] as number);
    if (Math.abs(r) + Math.abs(g) + Math.abs(b) + Math.abs(dust) < UNSEEN) return false;
    base[o] = (base[o] as number) + r * by;
    base[o + 1] = (base[o + 1] as number) + g * by;
    base[o + 2] = (base[o + 2] as number) + b * by;
    base[o + 3] = (base[o + 3] as number) + dust * by;
    return true;
  };
  /** Brings the picture that is seen nearer to the next, in steps so small that no mesh of
   * the two shows: halfway in the first half of a round, and all the way in the second. */
  const melt = (part: number) => {
    const half = ROUND / 2;
    const by = part < half ? 0.5 : 1;
    const from = part % half;
    const places = order.slice(share(TILE * TILE, from, half), share(TILE * TILE, from + 1, half));
    for (const [left, top] of places) {
      const dither = threshold(left, top);
      for (let y = top; y < height; y += TILE)
        for (let x = left; x < width; x += TILE) {
          const at = y * width + x;
          if (near(at, by)) put(at, dither);
        }
    }
  };
  /** One part of a round: a map of what isn't gathered by rows, or some rows. */
  const gatherPart = (part: number, aim: Aim) => {
    const map = maps[part];
    if (map) return map(aim);
    const rows = (of: number) => Math.floor((height * (of - maps.length)) / (ROUND - maps.length));
    gather(rows(part), rows(part + 1), aim, coming);
  };
  const show = () => {
    [shown, coming] = [coming, shown];
  };

  /** The clock's hour at a tick, to the second, so that the story never moves by whole
   * minutes. */
  const clockAt = (tick: number) =>
    (hourAt(tick) + (((tick % MINUTE) + MINUTE) % MINUTE) / MINUTE / 60) % 24;

  /** The picture that is seen, and the clock's hour then, how much of the next is done, and
   * whether it holds still. */
  let aim: Aim | undefined;
  let clock = 0;
  let done = 0;
  let held = false;
  let settled = false;
  /** Makes a whole picture, a little at a time. */
  function* whole(tick: number, now: number): Steps<Aim> {
    yield* place.needs(storyAt(now));
    yield* place.needs(storyAt((now + AHEAD.soon) % 24));
    if (!settled) yield* settle();
    settled = true;
    const next = aimAt(place, tick, storyAt(now));
    for (const map of maps) {
      map(next);
      yield;
    }
    for (let y = 0; y < height; y += ROWS) {
      gather(y, Math.min(height, y + ROWS), next, coming);
      yield;
    }
    show();
    base.set(shown);
    life.forget();
    life.rouse(tick, ROUND, next);
    life.light(tick, next);
    over.settle();
    yield;
    for (let y = 0; y < height; y++) {
      if (y % 16 === 0) yield;
      for (let x = 0; x < width; x++) put(y * width + x, threshold(x, y));
    }
    return next;
  }
  const atOnce = (tick: number, now: number): Aim => {
    const making = whole(tick, now);
    let step = making.next();
    while (!step.done) step = making.next();
    return step.value;
  };
  let starting: Steps<Aim> | undefined;
  let later: Steps<void> | undefined;
  const ahead = (now: number) => place.ahead(storyAt((now + AHEAD.starts) % 24));
  return {
    pixels: { width, height, data },
    prepare(tick) {
      if (aim) return false;
      if (!starting) {
        clock = clockAt(tick);
        starting = whole(tick, clock);
      }
      const until = performance.now() + MAKES.first;
      while (performance.now() < until) {
        const { done: made, value } = starting.next();
        if (!made) continue;
        aim = value;
        return false;
      }
      return true;
    },
    draw(tick, still = false) {
      const now = clockAt(tick);
      const isHour = aim !== undefined && apart(now, clock) < LEAP.hours;
      if (still && held && isHour) return false;
      if (!aim || still || held || !isHour || Math.abs(tick - aim.tick) > LEAP.ticks) {
        // With motion reduced only the hour counts: all holds as it is at tick 0.
        aim = { ...atOnce(still ? 0 : tick, now), tick };
        clock = now;
        [done, held, later] = [0, still, undefined];
        return true;
      }
      later ??= ahead(now);
      const until = performance.now() + (small ? 0 : MAKES.later);
      while (!later.next().done && performance.now() < until);
      melt(done);
      life.light(tick, aim);
      over.settle(paint);
      gatherPart(done, aim);
      done++;
      if (done === ROUND) {
        show();
        [aim, clock, done] = [aimAt(place, tick, storyAt(now)), now, 0];
        later = ahead(now);
        life.rouse(tick, ROUND, aim);
      }
      return true;
    },
  };
}
