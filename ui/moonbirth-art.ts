import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import { createFlow } from "./moonbirth-flow.ts";
import { createEarth, type Facing } from "./moonbirth-globe.ts";
import { createImpact, FIRST, impact, LAST } from "./moonbirth-impact.ts";
import { type Inks, inksOf, TONES } from "./moonbirth-inks.ts";
import { createLife } from "./moonbirth-life.ts";
import { mapsFor } from "./moonbirth-maps.ts";
import { createMelt } from "./moonbirth-melt.ts";
import {
  type Ball,
  ballsAt,
  comesAt,
  comesWide,
  createBalls,
  falls,
  seenFrom,
} from "./moonbirth-moons.ts";
import { createRing, type Hides, ringInSteps } from "./moonbirth-ring.ts";
import { createSky } from "./moonbirth-sky.ts";
import { type Marks, stirring } from "./moonbirth-stir.ts";
import { BEHIND, CLASH, type Moment, momentAt, SHOWN, storyAt } from "./moonbirth-story.ts";
import {
  after,
  angle,
  back,
  type Turn,
  turned,
  unit,
  type Vector,
  type View,
  viewOf,
} from "./moonbirth-view.ts";
import type { Scene } from "./SceneStage.tsx";
import { smooth } from "./scene-noise.ts";
import { keep, type Steps } from "./steps.ts";

const { threshold } = pixelArt;

/** How long the scene is prepared for at a time, in milliseconds: half a frame. */
const SLICE = 8;
/** In how many ticks the whole picture is made anew: before then nothing in it has gone much
 * farther than a pixel, which on a small stage takes it far longer. */
const [TICKS, SMALL_TICKS] = [96, 240];
/** How much of an hour a tick is, and a minute, which is all the clock tells. */
const TICK = 1 / 28_800;
const MINUTE = 1 / 60;
/** How far the hour may be from where the picture is and still be followed at a walk. */
const JUMPED = 0.03;
/** When in the run nothing of the other world is whole any more. */
const WHOLE = 1.5;
/** How far the Earth's pole leans from the disc's, in radians, and how often it turns in a day,
 * its ground and, faster, its winds. */
const LEANS = 0.3;
const [TURNS, WINDS] = [2, 3];

const spun = (turns: number): Turn => {
  const [c, s] = [Math.cos(turns * 2 * Math.PI), Math.sin(turns * 2 * Math.PI)];
  const [p, q] = [Math.cos(LEANS), Math.sin(LEANS)];
  return after(
    [
      [c, s, 0],
      [-s, c, 0],
      [0, 0, 1],
    ],
    [
      [1, 0, 0],
      [0, p, q],
      [0, -q, p],
    ],
  );
};

/** The birth of the Moon in a day, seen from close by: in the morning the Earth is blue and the last
 * day's Moon draws away; about one, cloud and night close over it; another world grows in the young
 * Earth's sky all afternoon and strikes it at five; the rock it throws up winds into a ring by eight,
 * the Moon gathers in it until midnight, and both cool until it rains. */
export function createMoonbirth(
  palette: ThemePalette,
  width: number,
  height: number,
  small: boolean,
  hourAt: (tick: number) => number,
): Scene {
  const words = new Uint32Array(width * height);
  const inks = inksOf(palette, small);
  words.fill(inks.ground);
  const painter = keep(() => compose(inks, words, width, height, small));

  let hour = Number.NaN;
  let last = Number.NaN;
  /** The hour of the picture being made, or of the last one that was. */
  let begun = Number.NaN;
  let shown = false;
  /** Whether nothing has glowed or stirred in it since it was made. */
  let calm = true;
  /** The picture being made, a step at a time, and how many steps are taken at a tick. */
  let picture: Steps<void> | undefined;
  let rest: Steps<void> | undefined;
  /** How many steps this picture has taken so far, how many the last one took, and how many are
   * due: as many a tick as spread it evenly, and more once it turns out longer than the last. */
  let [taken, took, due] = [0, 0, 0];
  const ticks = small ? SMALL_TICKS : TICKS;
  const begin = (at: number) => {
    hour = at;
    begun = at;
    picture = (function* () {
      const { ready, paint } = yield* painter.steps();
      const own = ((at % 24) + 24) % 24;
      yield* ready(own);
      // What is made once and kept is no measure of the next picture.
      [taken, due] = [0, 0];
      yield* paint(own);
    })();
  };
  /** Takes a step of the picture, and says whether there is more. */
  const step = () => {
    taken++;
    if (picture && !picture.next().done) return true;
    picture = undefined;
    took = taken;
    return false;
  };
  const finish = () => {
    while (step());
    shown = true;
  };
  return {
    pixels: { width, height, data: new Uint8ClampedArray(words.buffer) },
    prepare(tick) {
      if (shown) return false;
      if (!picture) begin(hourAt(tick));
      const until = performance.now() + SLICE;
      while (performance.now() < until)
        if (!step()) {
          shown = true;
          return false;
        }
      return true;
    },
    draw(tick, still = false) {
      const told = hourAt(tick);
      const passed = tick - last;
      last = tick;
      if (still) {
        if (shown && calm && told === hour) return false;
        begin(told);
        finish();
        calm = true;
        return true;
      }
      // The clock tells minutes; between them the hour goes on by itself.
      const goes = passed > 0 && passed < 80 ? hour + passed * TICK : told;
      const now = Math.max(told, Math.min(told + MINUTE, goes));
      if (!shown || !(Math.abs(now - begun) < JUMPED)) {
        begin(now);
        finish();
        painter.get().leap();
        painter.get().glint(tick);
        calm = false;
        return true;
      }
      hour = now;
      if (!picture) begin(now);
      const { glint, ahead } = painter.get();
      due += Math.max(took, taken) / ticks;
      while (due >= 1 && step()) due--;
      glint(tick);
      calm = false;
      // What other hours need is made meanwhile, or the first of them would wait for it.
      rest ??= ahead();
      rest.next();
      return true;
    },
  };
}

/** Makes what paints the scene into `words`. */
function* compose(
  inks: Inks,
  words: Uint32Array,
  width: number,
  height: number,
  small: boolean,
): Steps<{
  /** Makes what an hour needs that is kept from then on. */
  ready(hour: number): Steps<void>;
  paint(hour: number): Steps<void>;
  glint(tick: number): void;
  leap(): void;
  ahead(): Steps<void>;
}> {
  const sky = createSky(inks, width, height);
  const maps = mapsFor(small);
  const earth = createEarth(inks, maps, width);
  const balls = createBalls(inks, maps, width, height);
  const falling = keep(function* () {
    yield* impact.steps();
    return createImpact();
  });
  const blast = keep(function* () {
    const run = yield* falling.steps();
    const hit = unit(run.theia(0.4));
    const flow = createFlow(inks, maps, run, width, height);
    const melt = createMelt(inks, run, width, height, small, hit);
    yield* melt.ahead();
    return { run, hit, flow, melt };
  });
  const ring = keep(function* () {
    yield* ringInSteps();
    return createRing(inks, width, height);
  });
  const life = createLife(inks, words, width, height);
  const light = new Float32Array(width * 3);
  const deep = new Float32Array(width);
  const round = new Uint8Array(width);
  const without = new Float32Array(width);
  const marks: Marks = {
    stir: new Int32Array(width),
    cloud: new Float32Array(width),
    shine: new Float32Array(width),
    lives: new Float32Array(width),
  };

  /** Whether the Earth or another ball hides a place. */
  const hiding = (view: View, others: readonly Ball[], blown?: Hides): Hides => {
    const [ex, ey, ez] = view.earth;
    const own = ex * ex + ey * ey + ez * ez - 1;
    return (x, y, z) => {
      const size = x * x + y * y + z * z;
      const along = (x * ex + y * ey + z * ez) / size;
      const over = along * along - own / size;
      if (over > 0 && along - Math.sqrt(over) < 1) return true;
      for (const { at, wide } of others) {
        const far = z / at[2];
        if (far > 1 && Math.hypot(x / far - at[0], y / far - at[1]) < wide) return true;
      }
      return blown ? blown(x, y, z) : false;
    };
  };

  /** The Earth as the blow has it, with all it throws up. */
  function* strike(now: Moment, view: View, time: number): Steps<Facing["struck"]> {
    const { run, hit, flow, melt } = blast.get();
    const at = Math.max(FIRST, Math.min(LAST, time));
    const shapes = run.earth(at);
    yield;
    // How far round the Earth the shock has come, in radians.
    const wave = time < 0 ? -9 : 3.6 * (1 - Math.exp(-time / 2.6));
    const whole = time < WHOLE;
    const bodies = run.bodies(at, whole);
    yield;
    flow.clear();
    melt.clear();
    // Until they touch the other world is seen nearer by than the run has it.
    const [comes, real] = [comesAt(now.hour, view, run, small), seenFrom(view, run.theia(at))];
    const aside: Vector =
      time < 0 ? [comes[0] - real[0], comes[1] - real[1], comes[2] - real[2]] : [0, 0, 0];
    const seat = { at: comes, wide: comesWide(now.hour), aside };
    if (whole) yield* flow.lay(bodies, view, hit, time, seat);
    const lamps =
      time > 0 ? yield* melt.lay(bodies, view, shapes.shape, time, now, wave, flow.hides) : [];
    return {
      ...shapes,
      turn: back(view.turn),
      most: shapes.shape.reduce((a, b) => Math.max(a, b)),
      hit: turned(view.turn, hit),
      wave,
      lamps,
      plume: melt.about,
    };
  }

  /** What a grain of the ring that turns to the light glows with. */
  const catches = (x: number, y: number, own: number, tone: number) => {
    const h = 3 * Math.round(TONES * Math.min(1, tone + 0.22));
    life.spark(Math.round(y), {
      x: Math.round(x),
      own,
      kind: "ember",
      bright: 0.8,
      color: [inks.heat[h] as number, inks.heat[h + 1] as number, inks.heat[h + 2] as number],
    });
  };
  /** Fire that has left the ground, by how much redder it is than `without`, streams away from the
   * Earth. */
  const streams = (y: number, { earth: [ex, ey, ez], lens }: View) => {
    const dy = y - (height / 2 - (ey / ez) * lens);
    for (let x = 0; x < width; x++) {
      const much = 0.6 * smooth(0.02, 0.3, (light[x * 3] as number) - (without[x] as number));
      if (marks.stir[x] || much < 0.02) continue;
      const dx = x - (width / 2 + (ex / ez) * lens);
      marks.stir[x] = stirring(Math.hypot(dx, dy) * 0.6, angle(dx, dy) * 2048, -30, much);
    }
  };

  function* ready(clock: number): Steps<void> {
    const now = momentAt(storyAt(clock));
    if (falls(now)) yield* falling.steps();
    if (SHOWN.blow(now)) yield* blast.steps();
    if (SHOWN.blow(now) || SHOWN.ring(now)) yield* ring.steps();
    yield* maps.steps(now);
  }

  function* paint(clock: number): Steps<void> {
    const hour = storyAt(clock);
    const now = momentAt(hour);
    const time = CLASH(hour);
    const view = viewOf(width, height, small, now);
    const world = back(view.turn);
    const run = falls(now) ? falling.get() : undefined;
    const others = SHOWN.worlds(now) ? ballsAt(now, view, run, small) : [];
    const blown = SHOWN.blow(now) ? blast.get() : undefined;
    life.clear();
    const flung = SHOWN.ring(now) ? ring.get() : undefined;
    flung?.clear();
    const facing: Facing = {
      skin: after(spun((clock / 24) * TURNS), world),
      winds: after(spun(((clock - BEHIND) / 24) * WINDS), world),
      struck: blown ? yield* strike(now, view, time) : undefined,
    };
    if (flung) yield* flung.lay(now, view, hiding(view, others, blown?.flow.hides), catches);
    earth.begin();
    for (let y = 0; y < height; y++) {
      sky(light, y, now, (x, own, bright, color) =>
        life.spark(y, { x, own, kind: "star", bright: 0.26 + 1.2 * bright, color }),
      );
      marks.stir.fill(0);
      marks.cloud.fill(0);
      marks.shine.fill(0);
      marks.lives.fill(0);
      round.fill(0);
      for (let x = 0; x < width; x++) without[x] = light[x * 3] as number;
      blown?.melt.behind(light, y);
      deep.fill(Number.POSITIVE_INFINITY);
      earth.row(light, y, view, now, facing, deep, marks);
      for (const [n, ball] of others.entries())
        balls(light, y, view, now, ball, n, deep, marks, round);
      for (let x = 0; x < width; x++)
        if ((deep[x] as number) < Number.POSITIVE_INFINITY) without[x] = light[x * 3] as number;
      blown?.flow.row(light, y, view, now, deep, time);
      if (SHOWN.sheet(now)) flung?.sheet(light, y, view, now, deep, marks);
      flung?.over(light, y);
      blown?.melt.before(light, y, deep);
      if (blown) streams(y, view);
      for (let x = 0; x < width; x++)
        words[y * width + x] = inks.ink(
          light[x * 3] as number,
          light[x * 3 + 1] as number,
          light[x * 3 + 2] as number,
          threshold(x, y),
          (deep[x] as number) < Number.POSITIVE_INFINITY,
        );
      life.note(y, light, deep, round, marks);
      yield;
    }
  }
  return {
    ready,
    paint,
    glint: life.glint,
    leap: life.leap,
    *ahead() {
      yield* maps.steps();
      yield* blast.steps();
      yield* ring.steps();
    },
  };
}
