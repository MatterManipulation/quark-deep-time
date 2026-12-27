import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import { type Aim, aimAt } from "./quasar-aim.ts";
import { inksOf } from "./quasar-inks.ts";
import { lightOf, PARTS } from "./quasar-light.ts";
import { placeOf } from "./quasar-place.ts";
import type { Scene } from "./SceneStage.tsx";
import type { Steps } from "./steps.ts";

const { threshold } = pixelArt;

/** The light of the next picture is gathered over this many ticks, 6 seconds, while the last
 * one is painted. */
const ROUND = 48;
/** The clock has jumped when the hour, or the tick, is this far from the last picture's. */
const LEAP = { hours: 0.02, ticks: ROUND * 2 } as const;
/** How wide a tile of the dither is, in pixels. */
const TILE = 8;
/** How many milliseconds at a time go into the first picture, and then, a tick, into what
 * the rest of the day needs. */
const MAKES = { first: 7, later: 4 } as const;
/** How many rows of the first picture are gathered at a time. */
const ROWS = 4;
/** The nearest stars twinkle in turns, one of so many at a tick. */
const TURNS = 4;

const share = (whole: number, part: number) => Math.floor((whole * part) / ROUND);

/** A galaxy wakes. Gas falls to its heart overnight, the engine there lights up, and two
 * jets blow lobes larger than the galaxy into the gas of its cluster; by evening it is
 * spent, and what it blew goes on rising, red and dim. Every light is worked out for itself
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
  const { settle, maps, gather } = lightOf(place, inks);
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

  /** Paints a pixel, `by` times as bright as it is. */
  const put = (i: number, dither: number, by = 1) => {
    const o = i * PARTS;
    const [r, g, b] = [shown[o] as number, shown[o + 1] as number, shown[o + 2] as number];
    words[i] = inks.ink(r * by, g * by, b * by, shown[o + 3] as number, dither);
  };
  const melt = (part: number) => {
    const places = order.slice(share(order.length, part), share(order.length, part + 1));
    for (const [left, top] of places) {
      const dither = threshold(left, top);
      for (let y = top; y < height; y += TILE)
        for (let x = left; x < width; x += TILE) put(y * width + x, dither);
    }
  };
  const twinkle = (tick: number) => {
    const { twinkles } = place.sky.get();
    for (let k = tick % TURNS; k < twinkles.length; k += TURNS) {
      const { at, x, y, beat } = twinkles[k] as (typeof twinkles)[number];
      const swing = Math.sin((tick % 100_003) * (0.05 + 0.12 * beat) + beat * 60);
      put(at, threshold(x, y), 0.86 + 0.2 * swing);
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

  /** The picture that is seen, how much of the next is done, and whether it holds still. */
  let aim: Aim | undefined;
  let done = 0;
  let held = false;
  let settled = false;
  /** Makes a whole picture, a little at a time. */
  function* whole(tick: number, hour: number): Steps<Aim> {
    yield* place.needs(hour);
    if (!settled) yield* settle();
    settled = true;
    const now = aimAt(place, tick, hour);
    for (const map of maps) {
      map(now);
      yield;
    }
    for (let y = 0; y < height; y += ROWS) {
      gather(y, Math.min(height, y + ROWS), now, coming);
      yield;
    }
    show();
    for (let y = 0; y < height; y++) {
      if (y % 16 === 0) yield;
      for (let x = 0; x < width; x++) put(y * width + x, threshold(x, y));
    }
    return now;
  }
  const atOnce = (tick: number, hour: number): Aim => {
    const making = whole(tick, hour);
    let step = making.next();
    while (!step.done) step = making.next();
    return step.value;
  };
  let starting: Steps<Aim> | undefined;
  let later: Steps<void> | undefined;
  return {
    pixels: { width, height, data },
    prepare(tick) {
      if (aim) return false;
      starting ??= whole(tick, hourAt(tick));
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
      const hour = hourAt(tick);
      const isHour = aim !== undefined && Math.abs(hour - aim.hour) < LEAP.hours;
      if (still && held && isHour) return false;
      if (!aim || still || held || !isHour || Math.abs(tick - aim.tick) > LEAP.ticks) {
        // With motion reduced only the hour counts: all holds as it is at tick 0.
        aim = { ...atOnce(still ? 0 : tick, hour), tick };
        [done, held] = [0, still];
        return true;
      }
      later ??= place.rest();
      const until = performance.now() + MAKES.later;
      while (performance.now() < until && !later.next().done);
      melt(done);
      twinkle(tick);
      gatherPart(done, aim);
      done++;
      if (done === ROUND) {
        show();
        [aim, done] = [aimAt(place, tick, hour), 0];
      }
      return true;
    },
  };
}
