import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import type { Scene } from "./SceneStage.tsx";
import { smooth } from "./scene-noise.ts";
import { keep, type Steps } from "./steps.ts";
import { shineBall } from "./supernova-ball.ts";
import { beatAt, lensAt, type Moment, momentAt } from "./supernova-day.ts";
import { shineDust, shineSmoke, WINDS } from "./supernova-dust.ts";
import { shineFireball } from "./supernova-fireball.ts";
import { gasFor, gasLater, gasSoon, isCoarse, takes } from "./supernova-gas.ts";
import { glintsOf } from "./supernova-glints.ts";
import { CELL, glowOf } from "./supernova-glow.ts";
import { shineHeart, type Wind, windOf } from "./supernova-heart.ts";
import { hasPaperFire, inksOf } from "./supernova-inks.ts";
import { knotsOf } from "./supernova-knots.ts";
import { flickerBorn, nestAt, shineBorn, shineNest } from "./supernova-nest.ts";
import { value3 } from "./supernova-noise.ts";
import { runsOf } from "./supernova-runs.ts";
import {
  BLUE,
  KINDS,
  type Lens,
  type Level,
  lightOf,
  type Pose,
  type Sheet,
  settle,
  shineSheet,
} from "./supernova-sheet.ts";
import { skyInSteps } from "./supernova-sky.ts";
import { type Ball, starsOf } from "./supernova-stars.ts";
import { seenTiles } from "./supernova-tiles.ts";

/** The next picture's light is gathered over so many ticks, while the last one is painted: more on
 * a small stage, where all moves by fewer pixels. */
const ROUNDS = { small: 120, large: 80 } as const;
/** A sheet is drawn by every other parcel where they lie nearer to each other than this, in pixels,
 * and so is what the flash lights on a small stage, where its finest threads can't be told apart. */
const DENSE = { all: 0.8, echo: 1.6 } as const;
/** The clock has jumped when the hour is this far from the last picture's, or the tick by so many
 * rounds. */
const LEAP = { hours: 0.025, rounds: 2 } as const;
/** The clock's hour moves on once a minute. The pictures follow it at an even pace, so that nothing
 * lurches: by so many hours a tick at the most, a little faster than time goes. */
const FOLLOWS = 1.15 / 28800;
/** How long the scene is prepared for at a time, in milliseconds: half a frame. */
const SLICE = 8;
/** How long a tick works at the gas that later hours take, in milliseconds, and at the gas that a
 * jump of the clock takes at once, while the last picture stays. */
const WORK = { ahead: 1.5, jump: 40 } as const;
/** With motion reduced hardly any ticks come, and the gas is worked at this often instead, in
 * milliseconds. */
const PAUSE = 40;
const TILE = CELL;
/** How many of a tile's pixels are painted anew each tick where the pulsar's wind blows. */
const BLOWS = 4;
/** How many ticks the filaments take to work once to and fro, and the ripples to run
 * once round. */
const [WORKS, RUNS] = [2200, 2600] as const;
/** The pulsar beats once in this many ticks: slowed, or it would be a steady light. */
const BEATS = 24;
/** How far its light spreads, in pixels. */
const GLARE = 6;
/** How bright the echo of the flash is, and how long it lasts as it goes by, as a share of how
 * large the dust is. */
const [ECHOES, FLASH] = [2.4, 0.17] as const;
/** How far out the farthest gas of a wind may lie, in its radii. */
const FARTHEST = 1.7;
/** The side the star threw most of its dust to. */
const MOST = [0.62, -0.62, 0.48] as const;

/** What is left of the star's own gas by evening: how far out it lies, in shares of the front, how
 * it is turned, how little its flows have gathered it, and how brightly each kind shines. */
const WISPS = {
  out: 0.8,
  turn: 5,
  tilt: 0.3,
  broad: 0.5,
  fine: 0.45,
  shine: [0.85, 0.65, 0.7, 0],
} as const;

/** A part of a picture's light: how many steps it takes, how heavy one is, and what does it. */
interface Part {
  steps: number;
  heavy: number;
  shine(from: number, to: number): void;
}

/** What a picture is of, and the work it takes. */
interface Aim {
  tick: number;
  hour: number;
  moment: Moment;
  lens: Lens;
  wind: Wind;
  ball: Ball;
  parts: Part[];
  heavy: number;
}

/** Goes on with some work for so many milliseconds, and says whether it is done. */
function goOn(work: Steps<void>, ms: number): boolean {
  const until = performance.now() + ms;
  while (!work.next().done) if (performance.now() >= until) return false;
  return true;
}

/** Supernova: a giant star dies, and what it was made of goes out into space. */
export function createSupernova(
  palette: ThemePalette,
  width: number,
  height: number,
  small: boolean,
  hourAt: (tick: number) => number,
): Scene {
  const size = width * height;
  const unit = Math.sqrt(size);
  const data = new Uint8ClampedArray(size * 4);
  const words = new Uint32Array(data.buffer);
  const coarse = isCoarse(small, unit);
  const round = coarse ? ROUNDS.small : ROUNDS.large;
  const gas = gasFor(coarse);
  const isPaper = hasPaperFire(palette);
  const ink = inksOf(palette, small);
  const sky = keep(() => skyInSteps(width, height));
  let shown = lightOf(width, height);
  let coming = lightOf(width, height);
  const order = Array.from({ length: TILE * TILE }, (_, k): [x: number, y: number] => [
    k % TILE,
    Math.floor(k / TILE),
  ]).sort((a, b) => pixelArt.threshold(...a) - pixelArt.threshold(...b));

  const glow = glowOf(width, height);
  /** The pulsar's wind as it blows now. */
  let blows: { wind: Wind; tick: number } | undefined;
  /** How much of its light a pixel gives now. */
  const muchAt = (x: number, y: number) =>
    glow.at(x, y) * (1 + (blows?.wind.at(x, y, blows.tick) ?? 0));
  const glints = glintsOf(width, height, words, ink, muchAt);
  const knots = knotsOf(width, height);
  const runs = runsOf(width, height);
  const stars = keep(function* () {
    return starsOf((yield* sky.steps()).stars, width);
  });
  const spot = new Float32Array(KINDS);
  /** What moves too fast for a picture at a time: stars that glow, light that runs along the
   * gas, knots, the pulsar's wind and its beat. */
  const liven = (tick: number, { moment, lens, wind, ball }: Aim) => {
    blows = { wind, tick };
    blow(blows);
    stars.get()(shown, tick, ball, glints);
    runs.draw(shown, tick, ball, glints);
    knots(shown, tick, Math.min(1, moment.ejecta + moment.shock), glints);
    if (moment.born > 0.01) flickerBorn(moment, tick, nestAt(moment, lens, width, unit), glints);
    glints.paint(shown);
    if (moment.pulsar <= 0.01) return;
    // Not every beat is as strong.
    const beat =
      0.75 + (0.25 + 0.4 * value3(tick / 31, 0.5, 0.5, 194)) * Math.cos(beatAt(tick, BEATS));
    const { wide, light } = shown.levels[0] as Level;
    const [left, top] = [Math.round(lens.x), Math.round(lens.y)];
    for (let y = Math.max(0, top - GLARE); y <= Math.min(height - 1, top + GLARE); y++)
      for (let x = Math.max(0, left - GLARE); x <= Math.min(width - 1, left + GLARE); x++) {
        const far = Math.hypot(x - left, y - top);
        const gives = (3.4 * moment.pulsar * beat) / (1 + (far / 1.15) ** 3);
        spot.set(light.subarray((y * wide + x) * KINDS, (y * wide + x + 1) * KINDS));
        spot[BLUE] = (spot[BLUE] as number) + gives;
        words[y * width + x] = ink(spot, 0, pixelArt.threshold(x, y), muchAt(x, y));
      }
  };

  const partsOf = (m: Moment, tick: number, lens: Lens): Part[] => {
    const parts: Part[] = [];
    const ball = m.ball * unit;
    const works = beatAt(tick, WORKS);
    const ripples = beatAt(tick, RUNS);
    const hides = m.solid > 0.5 ? ball * 0.98 : 0;
    // The same gas spreads over more pixels as it grows, or on a larger stage.
    const sheets = (
      all: Sheet[],
      heavy: number,
      pose: Omit<Pose, "ball" | "stride">,
      eye = lens,
    ) => {
      for (const sheet of all) {
        const seen = seenTiles(sheet, eye, { ...pose, ball: hides }, coming);
        if (seen.length === 0) continue;
        const spacing = (pose.radius * 1.57) / sheet.across;
        const stride = spacing < (coarse && pose.flash ? DENSE.echo : DENSE.all) ? 2 : 1;
        parts.push({
          steps: seen.length,
          // Light that runs on takes about twice the work.
          heavy: (heavy * (1 + pose.soft)) / stride ** 2,
          shine: (from, to) =>
            shineSheet(sheet, seen.slice(from, to), eye, { ...pose, ball: hides, stride }, coming),
        });
      }
    };
    const behind = sky.get();
    parts.push({
      steps: height,
      heavy: width * 0.2,
      shine(from, to) {
        const [finest, ...coarser] = coming.levels as [Level, ...Level[]];
        for (let y = from; y < to; y++)
          finest.light.set(
            behind.light.subarray(y * width * KINDS, (y + 1) * width * KINDS),
            y * finest.wide * KINDS,
          );
        for (const { light, high, wide } of coarser)
          light.fill(
            0,
            Math.floor((high * from) / height) * wide * KINDS,
            Math.floor((high * to) / height) * wide * KINDS,
          );
      },
    });
    const face = takes.face(m) ? gas.face.get() : undefined;
    if (m.solid > 0 && ball > 0.5)
      parts.push({
        steps: height,
        heavy: Math.min(width, ball * 2) * 2,
        shine: (from, to) => shineBall(face, from, to, m, tick, lens, ball, isPaper, coming),
      });
    /** The light of a parcel, so that gas is as bright on every stage and at every size. */
    const spread = (radius: number, per: number) => per * 18 * (radius / 700) ** 2;
    if (takes.fireball(m)) {
      const fireball = gas.fireball.get();
      parts.push({
        steps: height,
        heavy: Math.min(width, ball * 3) * 6,
        shine: (from, to) => shineFireball(fireball, from, to, m, lens, ball, isPaper, coming),
      });
    }
    if (m.starlight > 0.01) {
      const { wide, high } = coming.levels[1] as Level;
      parts.push({
        steps: high,
        heavy: wide * 5,
        shine: (from, to) => shineDust(from, to, m, lens, unit, ball, coming),
      });
    }
    if (takes.echo(m)) {
      const { wide, high } = coming.levels[1] as Level;
      parts.push({
        steps: high,
        heavy: wide * 2,
        shine: (from, to) => shineSmoke(from, to, m, lens, unit, ball, coming),
      });
      const size = m.dust * unit;
      for (const { out, turn, tilt, broad, fine, shine, torn } of WINDS) {
        // The flash has gone by all of it.
        if (m.echo - FLASH > 2 * out * FARTHEST) continue;
        const radius = size * out;
        const s = spread(radius, m.echoes * ECHOES);
        sheets(
          gas.ejecta.get(),
          300,
          {
            radius,
            broad,
            fine,
            shine: shine.map((own) => own * s),
            thin: 0.4,
            // What the flash lights first is small, and what it lights last is faint.
            soft: smooth(0.14, 0.24, m.echo) * smooth(1.3, 1, m.echo),
            flash: { gone: m.echo * size, lasts: FLASH * size, near: 0.3 * size, most: MOST, torn },
          },
          { ...lens, turn: lens.turn + turn, tilt: lens.tilt + tilt },
        );
      }
    }
    if (takes.ejecta(m)) {
      const radius = m.blast * unit;
      const s = spread(radius, 0.3 * m.ejecta);
      sheets(gas.ejecta.get(), 900, {
        radius,
        broad: m.broad * (1 + 0.05 * Math.sin(works)),
        fine: m.fine * (1 + 0.16 * Math.cos(works)),
        shine: [s, s, s * m.oxygen, s],
        thin: 0.35,
        soft: 0,
      });
    }
    if (takes.wisps(m)) {
      // The light that finds them moves on, and so they come and go.
      const radius = m.front * unit * WISPS.out;
      const s = spread(radius, m.wisps);
      sheets(
        gas.ejecta.get(),
        300,
        {
          radius,
          broad: WISPS.broad,
          fine: WISPS.fine * (1 + 0.16 * Math.cos(works)),
          shine: WISPS.shine.map((own) => own * s),
          thin: 0.4,
          soft: 1,
          flash: { gone: m.finds * radius, lasts: 0.35 * radius, near: radius, most: MOST },
        },
        { ...lens, turn: lens.turn + WISPS.turn, tilt: lens.tilt + WISPS.tilt },
      );
    }
    if (m.heart > 0.01) {
      const { wide, high } = coming.levels[1] as Level;
      parts.push({
        steps: high,
        heavy: wide * 2,
        shine: (from, to) => shineHeart(from, to, m, lens, unit, coming),
      });
    }
    if (takes.shock(m)) {
      const radius = m.front * unit;
      const s = spread(radius, 0.42 * m.shock);
      sheets(gas.shock.get(), 120 + 130 * m.clears, {
        radius,
        broad: Math.cos(ripples),
        fine: Math.sin(ripples),
        shine: [s, s, s, s],
        // Late in the day its broad faces show, and not only its folds.
        thin: 9 - 7 * smooth(0.45, 1, m.shock),
        soft: m.clears,
        clears: m.clears,
      });
    }
    if (m.born > 0.01) {
      const place = nestAt(m, lens, width, unit);
      const { high, wide } = coming.levels[1] as Level;
      parts.push({
        steps: high,
        heavy: wide * 5,
        shine: (from, to) => shineNest(from, to, m, tick, place, coming),
      });
      parts.push({ steps: 1, heavy: 2000, shine: () => shineBorn(m, place, coming) });
    }
    parts.push({
      steps: height,
      heavy: width * 0.5,
      shine: (from, to) => settle(coming, from, to),
    });
    return parts;
  };

  const aimAt = (tick: number, hour: number, held = false): Aim => {
    const moment = momentAt(hour);
    const now = held ? 0 : tick;
    const lens = lensAt(moment, now, width, height);
    const parts = partsOf(moment, now, lens);
    const heavy = parts.reduce((sum, part) => sum + part.steps * part.heavy, 0);
    const wind = windOf(moment, lens, unit);
    // Nothing shines through the star, nor through the blast while it is one great fire.
    const ball = {
      x: lens.x,
      y: lens.y,
      radius: moment.solid > 0.1 ? moment.ball * unit * 1.08 : 0,
    };
    return { tick, hour, moment, lens, wind, ball, parts, heavy };
  };
  /** Gathers the light between two shares of the whole work. */
  const gather = ({ parts, heavy }: Aim, from: number, to: number) => {
    let before = 0;
    for (const part of parts) {
      const own = part.steps * part.heavy;
      const step = (share: number) =>
        Math.min(part.steps, Math.max(0, Math.round((share * heavy - before) / part.heavy)));
      const [first, last] = [step(from), step(to)];
      if (last > first) part.shine(first, last);
      before += own;
    }
  };
  const paint = (from: number, to: number, tick: number, wind: Wind) => {
    const { wide, light } = shown.levels[0] as Level;
    const { field, across } = glow;
    for (const [left, top] of order.slice(from, to)) {
      const dither = pixelArt.threshold(left, top);
      // Every pixel of this turn lies at the same place between those the glow is known for.
      const [fx, fy] = [left / CELL, top / CELL];
      const [a, b, c, d] = [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy];
      for (let y = top, row = 0; y < height; y += TILE, row += across) {
        const isBlown = y >= wind.top && y < wind.foot;
        for (let x = left, i = row; x < width; x += TILE, i++) {
          let much =
            a * (field[i] as number) +
            b * (field[i + 1] as number) +
            c * (field[i + across] as number) +
            d * (field[i + across + 1] as number);
          if (isBlown && x >= wind.left && x < wind.right) much *= 1 + wind.at(x, y, tick);
          words[y * width + x] = ink(light, (y * wide + x) * KINDS, dither, much);
        }
      }
    }
  };
  /** Paints the pulsar's wind anew, a few of each tile's pixels at a time. */
  const blow = ({ wind, tick }: { wind: Wind; tick: number }) => {
    const { wide, light } = shown.levels[0] as Level;
    const first = (((tick * BLOWS) % order.length) + order.length) % order.length;
    const next = (from: number, by: number) => from + ((((by - from) % TILE) + TILE) % TILE);
    for (const [left, top] of order.slice(first, first + BLOWS))
      for (let y = next(Math.max(0, wind.top), top); y < Math.min(height, wind.foot); y += TILE)
        for (let x = next(Math.max(0, wind.left), left); x < Math.min(width, wind.right); x += TILE)
          if (wind.reaches(x, y))
            words[y * width + x] = ink(
              light,
              (y * wide + x) * KINDS,
              pixelArt.threshold(x, y),
              muchAt(x, y),
            );
  };
  /** What the light being gathered is for, and what the last picture was of. */
  let aim: Aim | undefined;
  let seen: Aim | undefined;
  const turnOver = (now: Aim) => {
    [shown, coming] = [coming, shown];
    seen = now;
  };
  /** How much later one hour is than another, the short way round the clock. */
  const later = (hour: number, than: number) => ((hour - than + 36) % 24) - 12;
  let done = 0;
  let held = false;
  const isNear = (tick: number, hour: number) =>
    aim !== undefined &&
    Math.abs(later(hour, aim.hour)) < LEAP.hours &&
    Math.abs(tick - aim.tick) <= LEAP.rounds * round;

  function* begin(tick: number): Steps<void> {
    const hour = hourAt(tick);
    yield* gasSoon(gas, hour);
    yield* stars.steps();
    const now = aimAt(tick, hour);
    for (let k = 0; k < 64; k++) {
      gather(now, k / 64, (k + 1) / 64);
      yield;
    }
    turnOver(now);
    glow.moveOn(tick, true);
    for (let k = 0; k < order.length; k++) {
      paint(k, k + 1, tick, now.wind);
      yield;
    }
    aim = now;
    done = 0;
  }
  let starting: Steps<void> | undefined;
  let rest: Steps<void> | undefined;
  /** Works at the gas that the hours from this one on take, and says whether all is made. */
  const workAhead = (hour: number) => {
    rest ??= gasLater(gas, hour);
    return goOn(rest, WORK.ahead);
  };
  let resting = false;
  const workBetween = (hour: number) => {
    resting = true;
    if (!workAhead(hour)) setTimeout(workBetween, PAUSE, hour);
  };
  return {
    pixels: { width, height, data },
    prepare(tick) {
      if (aim) return false;
      starting ??= begin(tick);
      return !goOn(starting, SLICE);
    },
    draw(tick, still = false) {
      const hour = hourAt(tick);
      if (still && held && aim && Math.abs(later(hour, aim.hour)) < LEAP.hours) return false;
      if (still || held || !isNear(tick, hour)) {
        if (aim && !still && !goOn(gasSoon(gas, hour), WORK.jump)) return false;
        aim = aimAt(tick, hour, still);
        gather(aim, 0, 1);
        turnOver(aim);
        const now = still ? 0 : tick;
        glow.moveOn(now, true);
        glints.forget();
        runs.forget();
        paint(0, order.length, now, aim.wind);
        liven(now, aim);
        [done, held] = [0, still];
        if (still && !resting) workBetween(hour);
        return true;
      }
      if (done === 0) {
        // It will be seen once it is gathered, and so it is of that moment.
        const { tick: before, hour: last } = aim as Aim;
        const most = FOLLOWS * Math.max(0, tick + round - before);
        const goes = Math.max(-most, Math.min(most, later(hour, last)));
        aim = aimAt(tick + round, (last + goes + 24) % 24);
      }
      workAhead(hour);
      const now = aim as Aim;
      const share = (part: number) => Math.floor((order.length * part) / round);
      glow.moveOn(tick, false);
      paint(share(done), share(done + 1), tick, (seen as Aim).wind);
      gather(now, done / round, (done + 1) / round);
      done++;
      if (done === round) {
        turnOver(now);
        done = 0;
      }
      liven(tick, seen as Aim);
      return true;
    },
  };
}
