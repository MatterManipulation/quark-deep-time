import { pixelArt } from "@matter/ui";
import { type Over, PARTS } from "./quasar-over.ts";
import { type IsTurn, type Swell, swellAt } from "./quasar-rhythm.ts";
import { smooth } from "./scene-noise.ts";

const { hash } = pixelArt;

/** One thread for so many pixels of the stage, and how often one is lit. */
const ROOM = 21_000;
const RHYTHM = { each: 190, often: 0.9, least: 60, most: 150 } as const;
/** How many places are tried for a thread, and how long one is, in pixels. */
const TRIES = 44;
const LONG = { least: 16, most: 105 } as const;
/** How far beside a thread the picture must be darker, and how far ahead its way is felt. */
const [BESIDE, AHEAD] = [4, 3] as const;
/** After how many pixels it makes sure that there is still a thread. */
const FEELS = 4;
const TAPERS = 9;
const TURNS = [0, -0.25, 0.25, -0.5, 0.5] as const;
const SIDES = [0, 1, 2, 3].map((k) => [Math.cos((k * Math.PI) / 4), Math.sin((k * Math.PI) / 4)]);

type Place = readonly [x: number, y: number];
/** Where the galaxy's heart is, and how far round it there is dust, which has no threads of
 * light but the gaps in it. */
interface Heart {
  cx: number;
  cy: number;
  clear: number;
}
interface Thread {
  swell: Swell;
  long: number;
  /** Its pixels: which, how far along it, and how near its middle. */
  pixels: readonly { at: number; along: number; near: number }[];
  peak: number;
}

/** Light that runs along the threads the picture has, whichever they are at the hour: folds
 * of the old clouds, lit gas, the torn galaxy's stream. It finds a thread, follows it, and
 * lets a brighter stretch flow along, away from the heart while the engine blows, and back
 * to it once it rests. */
export function threadsOf(width: number, height: number, { base, patch }: Over) {
  const many = Math.max(5, Math.round((width * height) / ROOM));
  const lanes = Array.from({ length: many }, () => ({
    thread: undefined as Thread | undefined,
    light: patch(),
  }));

  const lum = (at: number) => {
    const o = at * PARTS;
    return Math.max(base[o] as number, base[o + 1] as number, base[o + 2] as number);
  };
  const seen = (x: number, y: number) => {
    const [i, j] = [Math.floor(x), Math.floor(y)];
    if (i < 0 || j < 0 || i >= width - 1 || j >= height - 1) return 0;
    const [fx, fy] = [x - i, y - j];
    const at = j * width + i;
    return (
      (lum(at) * (1 - fx) + lum(at + 1) * fx) * (1 - fy) +
      (lum(at + width) * (1 - fx) + lum(at + width + 1) * fx) * fy
    );
  };
  /** How clearly a thread goes through a place: it is brighter than what is beside it one
   * way, and not the other way, as a star would be. */
  const isThread = ([x, y]: Place) => {
    const own = seen(x, y);
    if (own < 0.045 || own > 1.6) return 0;
    let [most, least] = [0, 9];
    for (const [c, s] of SIDES as [number, number][]) {
      const [dx, dy] = [c * BESIDE, s * BESIDE];
      const over = own - (seen(x + dx, y + dy) + seen(x - dx, y - dy)) / 2;
      [most, least] = [Math.max(most, over), Math.min(least, over)];
    }
    return least > 0.45 * most ? 0 : most / (own + 0.1);
  };
  const follow = (start: Place, outward: boolean, { cx, cy, clear }: Heart, longest: number) => {
    const [x0, y0] = start;
    const own = seen(x0, y0);
    const away = Math.atan2(y0 - cy, x0 - cx) + (outward ? 0 : Math.PI);
    let heading = away;
    let best = -1;
    for (let k = -4; k <= 4; k++) {
      const angle = away + k * 0.34;
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      const much = seen(x0 + c * 3, y0 + s * 3) + seen(x0 + c * 6, y0 + s * 6) - 0.01 * k * k * own;
      if (much > best) [best, heading] = [much, angle];
    }
    const path: Place[] = [start];
    let lost = 0;
    const first = heading;
    let [x, y] = start;
    while (path.length < longest) {
      let [turn, most] = [0, -1];
      for (const by of TURNS) {
        const much =
          seen(x + Math.cos(heading + by) * AHEAD, y + Math.sin(heading + by) * AHEAD) *
          (1 - 0.12 * Math.abs(by));
        if (much > most) [turn, most] = [by, much];
      }
      // It ends where the thread does, and never curls round a star.
      if (
        most < 0.42 * own ||
        Math.abs(heading - first) > 1.9 ||
        Math.hypot(x - cx, y - cy) < clear
      )
        break;
      heading += turn * 0.6;
      [x, y] = [x + Math.cos(heading), y + Math.sin(heading)];
      path.push([x, y]);
      if (path.length % FEELS !== 0) continue;
      lost = isThread([x, y]) > 0.07 ? 0 : lost + 1;
      // Where there is no thread any more it would only go straight on, like a scratch.
      if (lost > 1) return path.slice(0, -lost * FEELS);
    }
    return path;
  };
  const threadAt = (lane: number, swell: Swell, outward: boolean, heart: Heart) => {
    const chance = (k: number) => hash(swell.turn, lane * 512 + k + 4096);
    const places = Array.from({ length: TRIES }, (_, k): [Place, number] => {
      const place = [chance(k * 2) * width, chance(k * 2 + 1) * height] as const;
      const isClear = Math.hypot(place[0] - heart.cx, place[1] - heart.cy) > heart.clear;
      return [place, isClear ? isThread(place) : 0];
    })
      .filter(([, much]) => much > 0.1)
      .sort(([, a], [, b]) => b - a);
    const longest = LONG.least + (LONG.most - LONG.least) * chance(TRIES * 2);
    for (const [place] of places.slice(0, 5)) {
      const path = follow(place, outward, heart, longest);
      if (path.length < LONG.least) continue;
      const pixels = new Map<number, Thread["pixels"][number]>();
      for (const [along, [x, y]] of path.entries()) {
        // It tapers to both its ends.
        const ends = Math.min(1, (Math.min(along, path.length - 1 - along) + 1) / TAPERS);
        for (let j = Math.floor(y) - 2; j <= y + 2; j++)
          for (let i = Math.floor(x) - 2; i <= x + 2; i++) {
            if (i < 0 || j < 0 || i >= width || j >= height) continue;
            const near = ends * Math.exp(-((i + 0.5 - x) ** 2 + (j + 0.5 - y) ** 2) / (0.7 + ends));
            const at = j * width + i;
            if (near > Math.max(0.05, pixels.get(at)?.near ?? 0))
              pixels.set(at, { at, along, near });
          }
      }
      // What is faint has farther to go to be seen.
      const own = seen(...place);
      const peak = (0.13 + 0.3 * swell.strong + 0.3 * own) / (own + 0.03);
      return { swell, long: path.length, pixels: [...pixels.values()], peak };
    }
    return { swell, long: 0, pixels: [], peak: 0 };
  };

  const light = (tick: number, outward: boolean, heart: Heart, isTurn: IsTurn) => {
    for (const [lane, one] of lanes.entries()) {
      if (!isTurn(lane, 2)) continue;
      one.light.clear();
      const swell = swellAt(tick, 7000 + lane, RHYTHM);
      if (!swell || tick < swell.from || tick > swell.from + swell.long) {
        one.thread = undefined;
        continue;
      }
      if (one.thread?.swell.turn !== swell.turn) one.thread = threadAt(lane, swell, outward, heart);
      const { thread } = one;
      const at = (tick - swell.from) / swell.long;
      const shows = thread.peak * smooth(0, 0.2, at) * smooth(1, 0.6, at);
      const trails = 6 + thread.long * 0.4;
      const head = -4 + (thread.long + trails * 0.6) * at;
      for (const { at: pixel, along, near } of thread.pixels) {
        const past = head - along;
        const much = past < 0 ? Math.exp(-((past / 4) ** 2)) : Math.exp(-past / trails);
        if (much > 0.03) one.light.gain(pixel, shows * near * much);
      }
    }
  };
  return {
    light,
    forget() {
      for (const one of lanes) {
        one.light.clear();
        one.thread = undefined;
      }
    },
  };
}
