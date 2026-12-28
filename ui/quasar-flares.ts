import type { Aim } from "./quasar-aim.ts";
import { engine, glowing, jets, tail } from "./quasar-day.ts";
import type { Inks } from "./quasar-inks.ts";
import { type Over, PARTS, type Patch } from "./quasar-over.ts";
import type { Place } from "./quasar-place.ts";
import { type IsTurn, swellAt, wander } from "./quasar-rhythm.ts";
import type { Rope } from "./quasar-rope.ts";
import { smooth } from "./scene-noise.ts";

/** What the engine throws out runs along the jets in knots: one in so many ticks at most from
 * each of these, so that now two follow close and now none comes for long. */
const KNOTS = [430, 570, 730] as const;
const LEAVES = 0.8;
/** How many pixels a knot runs in a tick, and between which times it takes to the end. */
const RUNS = { fast: 2, least: 64, most: 170 } as const;
/** How long the gas glows up where a knot strikes, and how large the glow is, as a share of
 * the lobe's length on the stage. */
const STRIKES = { long: 160, wide: 0.085, least: 6, most: 22 } as const;

/** The share of that in which it comes up: five seconds, so that it never flashes. */
const RISES = 0.28;
/** What glows for long and widely changes only once in so many paints. */
const SLOWLY = 3;

type Spot = readonly [x: number, y: number, wide: number];

/** What comes of the engine: its flicker, the knots in its jets, and the glow where those
 * strike the far ends of the lobes. */
export function flaresOf(
  { view }: Place,
  kinds: Inks["kinds"],
  over: Over,
  ropes: readonly [Rope, Rope],
) {
  const { width, height, lens } = view;
  const { base } = over;
  /** Each knot's own, if it has struck: where, and the glow there. */
  const strikes = Array.from({ length: 2 * KNOTS.length }, () => ({
    spot: undefined as Spot | undefined,
    light: over.patch(),
  }));
  const core = over.patch();
  /** The knots on their way, laid anew every tick. */
  const run = over.patch();
  const quench = (one: (typeof strikes)[number]) => {
    one.light.clear();
    one.spot = undefined;
  };

  /** The brightest place about the front of a lobe. */
  const struck = (side: 0 | 1, { eye, lobes }: Aim) => {
    const { way, front, base: root } = lobes[side];
    const at = (far: number) =>
      (lens * way.aside * far) / Math.max(eye.away * 0.1, eye.away - way.toward * far);
    const far = at(root + 0.88 * (front - root));
    const long = Math.abs(far - at(root));
    const [x, y] = [eye.cx + way.dx * far, eye.cy + way.dy * far];
    const wide = Math.min(STRIKES.most, Math.max(STRIKES.least, long * STRIKES.wide));
    let [best, most] = [[x, y] as const, 0];
    const step = Math.max(2, Math.round(wide / 3));
    for (let dy = -3 * wide; dy <= 3 * wide; dy += step)
      for (let dx = -3 * wide; dx <= 3 * wide; dx += step) {
        const [i, j] = [Math.round(x + dx), Math.round(y + dy)];
        if (i < 0 || j < 0 || i >= width || j >= height) continue;
        const o = (j * width + i) * PARTS;
        const much = (base[o] as number) * (1 - Math.hypot(dx, dy) / (5 * wide));
        if (much > most) [best, most] = [[i, j], much];
      }
    return [...best, wide] as const;
  };
  const strike = (light: Patch, [x, y, wide]: Spot, much: number, age: number) => {
    const own = wide * (0.75 + 0.45 * age);
    const reach = Math.ceil(own * 1.7);
    for (let j = Math.floor(y) - reach; j <= y + reach; j++)
      for (let i = Math.floor(x) - reach; i <= x + reach; i++) {
        if (i < 0 || j < 0 || i >= width || j >= height) continue;
        const far = ((i + 0.5 - x) ** 2 + (j + 0.5 - y) ** 2) / (own * own);
        if (far < 2.9) light.gain(j * width + i, much * (Math.exp(-far * 1.2) - 0.03));
      }
  };

  const knots = (tick: number, aim: Aim, isTurn: IsTurn) => {
    run.clear();
    const { hour, eye } = aim;
    const power = jets(hour) * (1 - smooth(0.35, 0.8, tail(hour)));
    if (power <= 0) {
      for (const one of strikes) if (one.spot) quench(one);
      return;
    }
    for (const side of [0, 1] as const) {
      const rope = ropes[side];
      const long = rope.far() * eye.unit;
      if (long === 0) continue;
      const takes = Math.min(RUNS.most, Math.max(RUNS.least, long / RUNS.fast));
      for (const [k, each] of KNOTS.entries()) {
        const all = takes * 1.35 + STRIKES.long;
        const one = 80 + side * 10 + k;
        const swell = swellAt(tick, one, { each, often: LEAVES, least: all, most: all });
        const mine = strikes[side * KNOTS.length + k] as (typeof strikes)[number];
        if (!swell || tick < swell.from || tick > swell.from + all) {
          if (mine.spot) quench(mine);
          continue;
        }
        const since = tick - swell.from;
        const head = since / takes;
        const strong = 0.45 + swell.strong;
        if (head < 1.1)
          rope.each(head - 0.16, head + 0.05, (at, much, share) => {
            // Steep in front, and drawn out behind.
            const apart = share > head ? (share - head) / 0.018 : (head - share) / 0.06;
            run.add(at, 1.5 * strong * power * much * Math.exp(-apart * apart), kinds.jet);
          });
        const age = (since - takes * 1.35) / STRIKES.long;
        if (age <= 0 || age >= 1 || !isTurn(k, SLOWLY)) continue;
        mine.spot ??= struck(side, aim);
        mine.light.clear();
        const glow = age < RISES ? smooth(0, RISES, age) : 1 - smooth(RISES, 1, age);
        const much = 0.62 * strong * power * Math.min(1, glowing(hour) * 1.5) * glow;
        strike(mine.light, mine.spot, much, age);
      }
    }
  };

  /** A quasar's light never rests, in years as in days. */
  const heart = (tick: number, { hour, eye }: Aim, isTurn: IsTurn) => {
    if (!isTurn(0, 2)) return;
    core.clear();
    const power = engine(hour);
    const flickers =
      0.5 + 0.55 * wander(tick, 47, 3) + 0.4 * wander(tick, 17, 5) + 0.2 * wander(tick, 7, 7);
    const much = Math.max(0, flickers) * (0.16 + 0.75 * power);
    const own = Math.min(10, Math.max(2.2, eye.unit * 0.075));
    const reach = Math.ceil(own * 1.9);
    for (let j = Math.floor(eye.cy) - reach; j <= eye.cy + reach; j++)
      for (let i = Math.floor(eye.cx) - reach; i <= eye.cx + reach; i++) {
        if (i < 0 || j < 0 || i >= width || j >= height) continue;
        const far = ((i + 0.5 - eye.cx) ** 2 + (j + 0.5 - eye.cy) ** 2) / (own * own);
        if (far > 3.6) continue;
        const at = j * width + i;
        core.gain(at, 0.5 * much * Math.exp(-far * 0.8));
        core.add(at, 0.8 * power * much * Math.exp(-far * 3), kinds.jet);
      }
  };
  return {
    light(tick: number, aim: Aim, isTurn: IsTurn) {
      knots(tick, aim, isTurn);
      heart(tick, aim, isTurn);
    },
    forget() {
      core.clear();
      run.clear();
      strikes.forEach(quench);
    },
  };
}
