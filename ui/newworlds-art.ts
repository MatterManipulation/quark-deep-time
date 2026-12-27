import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import { type CloudState, cloudRows, lumps } from "./newworlds-cloud.ts";
import {
  ageAt,
  discAt,
  eyeAt,
  glowAt,
  nearAt,
  nextAt,
  strewnAt,
  worldsAt,
} from "./newworlds-day.ts";
import { type DiscState, makeMap, RINGS, tiles } from "./newworlds-disc.ts";
import { inksOf, PAPER } from "./newworlds-inks.ts";
import { drawJewel, type Jewel, moonOf } from "./newworlds-jewel.ts";
import {
  CLOSELY,
  type Closely,
  GATHERS,
  marchRows,
  rank,
  soften,
  sparsely,
  spread,
} from "./newworlds-march.ts";
import { drawRock } from "./newworlds-rocks.ts";
import { castShadow } from "./newworlds-sea.ts";
import { drawComet, drawJets, layZodiac, type Sky, skyOf } from "./newworlds-sky.ts";
import { type Beneath, FINDS, tops, topsRows } from "./newworlds-tops.ts";
import { type Eye, lookFrom, type Stand, seen } from "./newworlds-view.ts";
import { drawBody, drawGlow, HUES, type Plate, STREWN } from "./newworlds-worlds.ts";
import type { Scene } from "./SceneStage.tsx";
import { smooth } from "./scene-noise.ts";
import { type Kept, keep, type Steps } from "./steps.ts";

const { hash, seeded, threshold } = pixelArt;

/** The next picture is worked out over this many ticks, and the last one melts into it. */
const ROUND = 288;
/** After a jump the picture is a coarser one at first. The sharp one is worked on for this
 * many milliseconds a tick, as nothing else is due then, and the coarser one melts into it
 * over this many ticks: some three seconds in all. */
const SHARPENS = { slice: 22, ticks: 4 } as const;
/** The clock has jumped when the hour, or the tick, is this far from the last picture's. */
const LEAP = { hours: 0.03, ticks: ROUND * 2 } as const;
/** The disc is followed by one sight for this many pixels each way, and the soft cloud by
 * fewer; `soften` then takes the mean of this many of them each way. */
const DISC = { cell: 2, mean: 2 } as const;
const CLOUD = { cell: 4, mean: 4 } as const;
const FAR_CLOUD = { cell: 2, mean: 2 } as const;
/** How wide a tile of the dither is. */
const TILE = 8;
/** Grains drifting near us are moved this often, in ticks. */
const LIVELY = 4;
/** How far out we are among the grains that stream by, how wide a part of their way round we
 * see, in radians, and how fast they go, many times faster than the cloud so that it shows. */
const OURS = 0.94;
const STREAMS = { wide: 2.4, pace: 2.6e-4 } as const;
/** How long the first picture is worked on at a time, in milliseconds: half a frame. */
const SLICE = 8;
/** The star is this far on the far side of what drifts near us, -1 to 1: we see its night. */
const NIGHTWARD = -0.436;
/** How far the world near us turns in an hour, in radians. */
const SPINS = 0.55;

/** What a picture is of. */
interface Aim {
  tick: number;
  hour: number;
  age: number;
  eye: Eye;
  stand: Stand;
  disc: DiscState;
  glow: ReturnType<typeof glowAt>;
}

const isNear = (one: Aim, tick: number, hour: number) =>
  Math.abs(hour - one.hour) < LEAP.hours && Math.abs(tick - one.tick) <= LEAP.ticks;

let skies: { key: string; sky: Kept<Sky> } | undefined;
/** The sky for a size, the same in every theme. */
function skyFor(width: number, height: number): Kept<Sky> {
  const key = `${width}×${height}`;
  if (skies?.key !== key) skies = { key, sky: keep(() => skyOf(width, height)) };
  return skies.sky;
}
/** The light of the last picture shown, and whether it is still a coarse one: a new theme
 * only inks it anew. */
let lastShown: { key: string; aim: Aim; plate: Plate; rough: boolean } | undefined;
/** How many steps it takes to gather a picture, by the last one gathered. */
let steps = 1200;

/** How far the star is on our side of a place in the disc, -1 to 1. */
const dayOf = ({ from }: Eye, x: number, y: number) => {
  const [ex, ey, ez] = [from.x - x, from.y - y, from.z];
  const cos = -(x * ex + y * ey) / (Math.hypot(x, y) * Math.hypot(ex, ey, ez));
  return Math.max(-0.97, Math.min(0.97, cos));
};

/** What sights gathered, one for each `cell` pixels each way, read for every pixel. */
function gathered(width: number, height: number, { cell, mean }: { cell: number; mean: number }) {
  const across = Math.ceil(width / cell) + 1;
  const high = Math.ceil(height / cell) + 1;
  const held = new Float32Array(across * high * GATHERS);
  const line = new Float32Array((across + 1) * GATHERS);
  // What `soften` left at a place is the mean of a square that begins there.
  const place = (pixel: number) => Math.max(0, (pixel + 0.5) / cell - mean / 2);
  const first = Int32Array.from({ length: width }, (_, x) => Math.floor(place(x)) * GATHERS);
  const part = Float32Array.from({ length: width }, (_, x) => place(x) % 1);
  /** Lays this over a row of `light` and `warm`: what is behind it shows as far as it lets. */
  const over = (y: number, light: Float32Array, warm: Float32Array, bright: number) => {
    const [row, fy] = [Math.floor(place(y)) * across * GATHERS, place(y) % 1];
    for (let k = 0; k < across * GATHERS; k++)
      line[k] = (held[row + k] as number) * (1 - fy) + (held[row + across * GATHERS + k] ?? 0) * fy;
    for (let x = 0; x < width; x++) {
      const [at, a, fx] = [y * width + x, first[x] as number, part[x] as number];
      const b = a + GATHERS;
      const left = (line[a + 2] as number) * (1 - fx) + (line[b + 2] as number) * fx;
      light[at] =
        (light[at] as number) * left +
        ((line[a] as number) * (1 - fx) + (line[b] as number) * fx) * bright;
      warm[at] =
        (warm[at] as number) * left +
        ((line[a + 1] as number) * (1 - fx) + (line[b + 1] as number) * fx) * bright;
    }
  };
  /** How much of what is behind it shows at a pixel. */
  const lets = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return 0;
    return held[(Math.floor(place(y)) * across + Math.floor(place(x))) * GATHERS + 2] as number;
  };
  return { held, across, high, cell, mean, over, lets };
}

/** New worlds: a hundred million years in a day, seen from within. A cloud falls in on
 * itself, a star lights at its heart, and out of the disc of dust left over come worlds. */
export function createNewWorlds(
  palette: ThemePalette,
  width: number,
  height: number,
  small: boolean,
  hourAt: (tick: number) => number,
): Scene {
  const size = width * height;
  const unit = Math.min(width, height);
  const ink = inksOf(palette, small);
  const paper = palette.mode === "dark" ? 0 : PAPER;
  const key = `${width}×${height}×${small}×${paper}`;
  const heavens = skyFor(width, height);
  const space = makeMap();
  const dust = gathered(width, height, DISC);
  const beneath = new Float32Array(dust.across * dust.high * FINDS);
  /** What the sights through the disc found, before it is evened out, and when each is due. */
  const found = new Float32Array(dust.held.length);
  const due = new Uint8Array(dust.across * dust.high);
  const cloud = gathered(width, height, CLOUD);
  const next = gathered(width, height, FAR_CLOUD);
  const plateOf = (): Plate => ({
    width,
    height,
    light: new Float32Array(size),
    warm: new Float32Array(size),
  });
  let shown = plateOf();
  let coming = plateOf();
  const words = new Uint32Array(size);
  /** The picture without the grains that drift over it. */
  const base = new Uint32Array(size);
  /** The places in a tile of pixels, in the order of the dither: painted so, one picture
   * melts into the next and nothing sweeps. */
  const order = Array.from({ length: TILE * TILE }, (_, k): [x: number, y: number] => [
    k % TILE,
    Math.floor(k / TILE),
  ]).sort((a, b) => threshold(...a) - threshold(...b) || hash(...a) - hash(...b));

  const aimAt = (tick: number, hour: number): Aim => {
    const age = ageAt(hour);
    const own = eyeAt(age);
    const stand = small ? { ...own, x: 0.5 + (own.x - 0.5) * 0.5, y: own.y * 0.86 } : own;
    const eye = lookFrom(width, height, stand);
    return { tick, hour, age, stand, eye, disc: discAt(age), glow: glowAt(age) };
  };

  /** Lays rows of the sky, and over them the next cloud, the disc and the cloud round it. */
  const compose = (from: number, to: number, { glow, eye }: Aim, sky: Sky, far: boolean) => {
    const { light, warm } = coming;
    for (let y = from; y < to; y++) {
      for (let at = y * width; at < (y + 1) * width; at++) {
        const band = glow.sky * (sky.band[at] as number);
        const veil = glow.haze * (sky.veil[at] as number);
        const fire = glow.fire * (sky.fire[at] as number);
        light[at] = paper + band + veil + fire;
        warm[at] = paper * 0.12 + band * 0.36 + veil * 0.2 + fire * 0.86;
      }
      if (glow.zodiac > 0) layZodiac(coming, eye, glow.zodiac, y, y + 1);
      if (far) next.over(y, light, warm, 1);
      dust.over(y, light, warm, glow.star);
      if (glow.cloud > 0) cloud.over(y, light, warm, 1);
    }
  };
  /** How much of what is behind the disc and the cloud shows at a pixel. */
  const clear = (x: number, y: number, { cloud: clouded }: Aim["glow"]) =>
    dust.lets(x, y) * (clouded > 0 ? cloud.lets(x, y) : 1);

  const addStars = ({ glow }: Aim, { stars }: Sky, far: boolean) => {
    const { light, warm } = coming;
    const lay = (at: number, much: number, hue: number) => {
      if (at < 0 || at >= size) return;
      light[at] = (light[at] as number) + much;
      warm[at] = (warm[at] as number) + much * hue;
    };
    for (const { x, y, bright, hue } of stars) {
      const much = bright * glow.sky * clear(x, y, glow) * (far ? next.lets(x, y) : 1);
      const at = y * width + x;
      lay(at, much, hue);
      if (bright > 0.62) for (const by of [-1, 1, -width, width]) lay(at + by, much * 0.24, hue);
    }
  };

  /** The star itself, as big as it is near. */
  const addStar = ({ eye, glow, stand }: Aim) => {
    const { x, y } = eye.star;
    const through = clear(Math.floor(x), Math.floor(y), glow);
    const close = 1 / (0.55 + 0.45 * stand.out);
    const much = glow.star * (0.25 + 0.75 * through) * smooth(0.02, 0.5, through + 0.2 * glow.star);
    drawGlow(coming, x, y, unit * 0.022 * close, 0.95 * much, 0.6);
    drawGlow(coming, x, y, Math.max(1, unit * 0.0075 * close), 3.2 * much, 0.53);
  };

  /** The small disc round the giant, seen as we see the great one from where we are. */
  const jewelOf = (
    { from, right, up, on }: Eye,
    at: { x: number; y: number },
    wide: number,
    [x, y]: readonly [number, number],
    grown: number,
    age: number,
    tick: number,
  ): Jewel => {
    const far = Math.hypot(from.x - x, from.y - y, from.z);
    const out = -1 / Math.hypot(x, y);
    const toward = (by: readonly [number, number, number]) => (by[0] * x + by[1] * y) * out;
    return {
      ...at,
      size: wide * 6.4,
      giant: 1 / 6.4,
      tilt: Math.min(0.9, Math.max(0.2, (from.z / far) * 0.78)),
      roll: -0.2,
      star: [toward(right), toward(up), toward(on)],
      much: smooth(18.4, 16.4, age) * grown,
      turned: ((tick % 21600) / 21600) * Math.PI * 2,
    };
  };

  function* addWorlds({ age, eye, tick, glow }: Aim): Steps<void> {
    const late = smooth(17.4, 19.3, age);
    const fades = smooth(26, 24.6, age);
    for (const { out, turn, size: own, kind, grown } of worldsAt(age)) {
      if (grown < 0.05) continue;
      const [x, y] = [out * Math.cos(turn), out * Math.sin(turn)];
      const at = seen(eye, x, y, 0);
      if (at.far < 0.15) continue;
      const through = clear(Math.floor(at.x), Math.floor(at.y), glow);
      const wide = own * unit * Math.min(1.6, 0.75 / at.far) * (0.55 + 0.45 * grown);
      const there = grown * (0.35 + 0.65 * through);
      const jewel =
        kind === "ember" && age < 18.4
          ? jewelOf(eye, at, wide, [x, y], grown, age, tick)
          : undefined;
      if (jewel) {
        castShadow(coming, eye.star, { ...at, size: wide }, 14, 0.45 * jewel.much);
        yield* drawJewel(coming, jewel, false);
      }
      drawGlow(coming, at.x, at.y, wide * 1.2, 0.36 * there * (1 - 0.6 * late), HUES[kind]);
      yield* drawBody(coming, eye.star, {
        x: at.x,
        y: at.y,
        size: Math.max(0.7, wide),
        lumpy: 0,
        hot: kind === "ember" ? 1.1 * (1 - 0.72 * late) : 0,
        banded: true,
        air: 0,
        turned: (tick % 251327) / 40000,
        seed: out * 9,
        hue: HUES[kind],
        there: fades * (1 - 0.85 * late),
        day: dayOf(eye, x, y),
      });
      if (jewel) {
        yield* drawJewel(coming, jewel, true);
        const moon = moonOf(jewel);
        drawGlow(coming, at.x + moon.x, at.y + moon.y, wide * 0.09, 1.1 * jewel.much, 0.55);
      }
      // Once nothing hides them they shine, as planets do in any evening sky.
      drawGlow(coming, at.x, at.y, Math.max(1, wide * 0.42), 2.6 * late * fades, HUES[kind]);
    }
  }

  /** What drifts close by us: a few boulders, and the world that gathers from such. */
  function* addNear({ age, eye, tick }: Aim): Steps<void> {
    const turned = ((tick % 1e6) / 1e6) * Math.PI * 2;
    const much = strewnAt(age);
    for (const { x, y, size: own, seed, goes } of STREWN) {
      const there = smooth(goes * 0.6, goes * 0.6 + 0.4, much);
      const drift = 0.02 * Math.sin(turned * (4 + Math.round(goes * 9)) + seed);
      const rock = {
        x: (x + drift + (age - 13) * 0.012 * (goes - 0.3)) * width,
        y: (y + drift * 0.4) * height,
        size: own * unit * there,
        lumpy: 1,
        turned: turned * (8 + Math.round(goes * 14)) + seed,
        seed,
        day: NIGHTWARD,
      };
      castShadow(coming, eye.star, rock, 7, 0.6);
      yield* drawRock(coming, eye.star, rock);
    }
    const { x, y, size: own, ...near } = nearAt(age);
    const place = { x: x * width, y: y * height, size: own * unit };
    const goes = { ...place, turned: (22.6 - age) * SPINS, seed: 5.3 };
    castShadow(coming, eye.star, place, 6, 0.6 * smooth(18.2, 16.5, age));
    // While it is only rock it is a boulder like the others; once it melts, a world.
    const melted = smooth(14.1, 14.7, age);
    if (melted < 1)
      yield* drawRock(coming, eye.star, {
        ...goes,
        lumpy: smooth(14.3, 12.4, age),
        day: NIGHTWARD,
      });
    if (melted > 0)
      yield* drawBody(coming, eye.star, {
        ...goes,
        ...near,
        lumpy: 0,
        hue: 0.52,
        there: melted,
      });
  }

  const addComets = ({ age, eye }: Aim) => {
    const much = smooth(19.6, 20.8, age) * smooth(25.6, 24.6, age);
    const by = (age - 20) / 6;
    const [one, other] = [
      { x: width * (0.93 - 0.13 * by), y: height * (0.12 + 0.1 * by) },
      { x: width * (0.5 + 0.03 * by), y: height * (0.82 - 0.2 * by) },
    ] as const;
    drawComet(coming, eye.star, one, unit * 0.17, much, 0.16);
    drawComet(coming, eye.star, other, unit * 0.08, much * 0.6, -0.18);
  };

  /** What the map of the disc is of, and how many passes of sights through it are done. */
  let mapped: Aim | undefined;
  let passed = 0;
  /** Gathers the light of a picture in `coming`. One that was coarse only needs the sights
   * that weren't followed for that. */
  function* gather(aim: Aim, closely: Closely): Steps<void> {
    const { age, disc, eye, glow, tick } = aim;
    yield* tiles();
    yield* tops.steps();
    yield* lumps.steps();
    const sky = yield* heavens.steps();
    if (mapped !== aim) {
      mapped = undefined;
      for (let ring = 0; ring < RINGS; ring += 2) {
        space.fill(ring, Math.min(RINGS, ring + 2), disc, tick);
        yield;
      }
      mapped = aim;
      passed = 0;
      if (closely === CLOSELY.whole) due.fill(0);
      else sparsely(due, dust.across);
    }
    // A flatter disc has harder edges, and takes shorter steps.
    const stride = 0.55 + 0.45 * smooth(0.5, 0.95, disc.puffed);
    const settles = smooth(0.012, 0.3, disc.much);
    const { held, across, high, cell, mean } = dust;
    const under: Beneath = { parted: disc.parted, settles, bright: paper > 0 ? 1.9 : 1, tick };
    for (; passed <= (closely === CLOSELY.whole ? 0 : closely); passed++) {
      if (passed === 1) {
        rank(found, due, across, high);
        yield;
      }
      for (let row = 0; row < high; row++) {
        const rows = [cell, across, row, row + 1] as const;
        topsRows(eye, under, due, passed, ...rows, beneath);
        marchRows(space, eye, stride, settles, due, passed, beneath, ...rows, found);
        yield;
      }
    }
    for (let row = 0; row < high; row += 40) {
      spread(found, due, closely, across, high, row, Math.min(high, row + 40), held);
      yield;
    }
    for (let row = 0; row < high; row += 40) {
      soften(held, across, high, mean, row, Math.min(high, row + 40));
      yield;
    }
    function* follow(
      { held: into, across: wide, high: rows, cell: each, mean: soft }: typeof cloud,
      from: Eye,
      state: CloudState,
    ): Steps<void> {
      for (let row = 0; row < rows; row += 4) {
        cloudRows(from, each, wide, row, Math.min(rows, row + 4), state, tick, into);
        yield;
      }
      soften(into, wide, rows, soft, 0, rows);
      yield;
    }
    if (glow.cloud > 0)
      yield* follow(cloud, eye, {
        much: glow.cloud,
        star: glow.star,
        opened: glow.opened,
        torn: 0,
        rim: 1,
      });
    const other = nextAt(age);
    if (other) {
      const from = lookFrom(width, height, small ? { ...other.eye, x: 0.24 } : other.eye);
      yield* follow(next, from, { ...other, opened: 0 });
    }
    for (let row = 0; row < height; row += 16) {
      compose(row, Math.min(height, row + 16), aim, sky, other !== undefined);
      yield;
    }
    addStars(aim, sky, other !== undefined);
    addComets(aim);
    yield;
    yield* drawJets(coming, eye, glow.jets, glow.long, tick, dust.lets);
    addStar(aim);
    yield* addWorlds(aim);
    yield* addNear(aim);
  }

  /** Inks some of the places in every tile. */
  const paint = (from: number, to: number) => {
    const { light, warm } = shown;
    for (const [left, top] of order.slice(from, to))
      for (let y = top; y < height; y += TILE)
        for (let x = left; x < width; x += TILE) {
          const i = y * width + x;
          base[i] = ink(light[i] as number, warm[i] as number, x, y);
        }
  };

  const random = seeded(9);
  /** Grains that stream by between us and the sea, each on its own way round the star, and
   * flash as they turn to the light. */
  const grains = Array.from({ length: small ? 90 : 300 }, () => {
    const out = 0.58 + 0.31 * random() ** 0.8;
    return {
      out,
      from: random(),
      high: 0.06 + 0.13 * random(),
      // We go round too: what is further in overtakes us.
      pace: (STREAMS.pace * (out ** -1.5 - OURS ** -1.5)) / STREAMS.wide,
      bright: 0.35 + 0.65 * random() ** 3,
      beat: random(),
    };
  });
  const reveal = (tick: number, { age, eye }: Aim) => {
    words.set(base);
    const much = smooth(8.4, 10.5, age) * smooth(18.4, 16.6, age);
    if (much <= 0) return;
    const { light, warm } = shown;
    const lay = (px: number, py: number, gives: number) => {
      const [x, y] = [Math.floor(px), Math.floor(py)];
      if (x < 0 || y < 0 || x >= width || y >= height || gives < 0.02) return;
      const i = y * width + x;
      words[i] = ink((light[i] as number) + gives, (warm[i] as number) + gives * 0.54, x, y);
    };
    for (const { out, from, high, pace, bright, beat } of grains) {
      const way = (((from + tick * pace) % 1) + 1) % 1;
      const turn = (way - 0.5) * STREAMS.wide;
      const at = seen(eye, out * Math.cos(turn), out * Math.sin(turn), high);
      if (at.far < 0.05) continue;
      const turns = Math.max(0, Math.sin((tick % 5760000) * (0.008 + 0.012 * beat) + beat * 40));
      const near = Math.min(1.3, 0.2 / at.far);
      const gives = 1.1 * much * bright * near * (0.32 + 0.68 * turns ** 6);
      lay(at.x, at.y, gives);
      // The nearest leave a short streak.
      if (near > 0.8) lay(at.x - 1, at.y, gives * 0.45);
    }
  };

  /** What the picture shown is of, and, with motion reduced, that it holds still. */
  let now: Aim | undefined;
  let held = false;
  /** Whether the picture shown is still a coarse one. */
  let rough = false;
  const show = (aim: Aim, coarse: boolean) => {
    [shown, coming] = [coming, shown];
    // At night there is no disc to sharpen.
    rough = coarse && aim.disc.much > 0;
    lastShown = { key, aim, plate: shown, rough };
  };
  /** The first picture, or a whole new one after a jump. */
  function* begin(aim: Aim, coarse: boolean): Steps<void> {
    const isSame = lastShown?.key === key && isNear(lastShown.aim, aim.tick, aim.hour);
    if (isSame && lastShown && (coarse || !lastShown.rough)) {
      shown.light.set(lastShown.plate.light);
      shown.warm.set(lastShown.plate.warm);
      rough = lastShown.rough;
    } else {
      let taken = 0;
      for (
        const work = gather(aim, coarse ? CLOSELY.coarse : CLOSELY.whole);
        !work.next().done;
        taken++
      )
        yield;
      steps = taken;
      show(aim, coarse);
    }
    yield;
    for (let part = 0; part < order.length; part++) {
      paint(part, part + 1);
      yield;
    }
    now = aim;
    reveal(aim.tick, aim);
  }

  let starting: Steps<void> | undefined;
  /** The round under way: what it is for, its work, how many ticks it has had, how many
   * steps it has taken against how many the last one took, and over how many ticks the
   * picture shown is painted meanwhile. */
  let round:
    | { aim: Aim; work: Steps<void>; ticks: number; taken: number; melts: number }
    | undefined;
  /** Works on the sharp picture of the moment the coarse one shows, so that it only sharpens. */
  let sharpening: Steps<void> | undefined;
  /** Over how many ticks the next round paints. */
  let melts: number = ROUND;
  const sharpen = (aim: Aim) => {
    sharpening ??= gather(aim, CLOSELY.sharp);
    const until = performance.now() + SHARPENS.slice;
    while (performance.now() < until)
      if (sharpening.next().done) {
        show(aim, false);
        sharpening = undefined;
        melts = SHARPENS.ticks;
        return;
      }
  };
  const goOn = (tick: number, hour: number) => {
    if (!round) {
      const aim = aimAt(tick, hour);
      round = { aim, work: gather(aim, CLOSELY.whole), ticks: 0, taken: 0, melts };
      melts = ROUND;
    }
    const { melts: over } = round;
    const part = (ticks: number) => Math.floor(order.length * Math.min(1, ticks / over));
    paint(part(round.ticks), part(++round.ticks));
    const last = round.ticks === ROUND;
    // A little ahead of time, for the hour may have brought more to draw.
    while (last || round.taken < (1.08 * steps * round.ticks) / ROUND) {
      if (round.work.next().done) break;
      round.taken++;
    }
    if (!last) return;
    steps = round.taken;
    show(round.aim, false);
    now = round.aim;
    round = undefined;
  };

  return {
    pixels: { width, height, data: new Uint8ClampedArray(words.buffer) },
    prepare(tick) {
      if (now) return false;
      starting ??= begin(aimAt(tick, hourAt(tick)), lastShown?.rough ?? false);
      const until = performance.now() + SLICE;
      while (performance.now() < until) if (starting.next().done) return false;
      return true;
    },
    draw(tick, still = false) {
      const hour = hourAt(tick);
      // With motion reduced only the hour counts: all else is as it is at tick 0.
      const at = still ? 0 : tick;
      if (!now || held !== still || !isNear(now, at, hour)) {
        const work = begin(aimAt(at, hour), !still);
        while (!work.next().done);
        [held, round, sharpening] = [still, undefined, undefined];
        return true;
      }
      if (still) return false;
      if (rough) sharpen(now);
      else goOn(tick, hour);
      const isMelting = round !== undefined && round.melts < ROUND && round.ticks <= round.melts;
      if (tick % LIVELY !== 0 && !isMelting) return false;
      reveal(tick, now);
      return true;
    },
  };
}
