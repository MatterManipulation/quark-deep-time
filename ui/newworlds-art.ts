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
import { type Field, makeFlow, PARTS, type Stands } from "./newworlds-flow.ts";
import { inksOf, PAPER } from "./newworlds-inks.ts";
import { drawJewel, type Jewel, moonOf } from "./newworlds-jewel.ts";
import { makeLife, type Seen, type Stream } from "./newworlds-life.ts";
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
import { type Near, nearOf, placeNear, turnNear } from "./newworlds-near.ts";
import { drawRock, reachOf } from "./newworlds-rocks.ts";
import { castShadow } from "./newworlds-sea.ts";
import { drawComet, drawJets, layZodiac, type Sky, skyOf } from "./newworlds-sky.ts";
import { type Beneath, FINDS, tops, topsRows } from "./newworlds-tops.ts";
import { type Eye, lookFrom, type Stand, seen } from "./newworlds-view.ts";
import { drawBody, drawGlow, HUES, type Plate, STREWN } from "./newworlds-worlds.ts";
import type { Scene } from "./SceneStage.tsx";
import { smooth } from "./scene-noise.ts";
import { type Kept, keep, type Steps } from "./steps.ts";

const { hash, threshold } = pixelArt;

/** The next picture is worked out over this many ticks, and the last one melts into it. */
const ROUND = 288;
/** After a jump the picture is a coarser one at first. The sharp one is worked on for this
 * many milliseconds a tick, as nothing else is due then, and the coarser one melts into it
 * over this many ticks: some three seconds in all. */
const SHARPENS = { slice: 22, ticks: 4 } as const;
/** The clock has jumped when the hour, or the tick, is this far from the last picture's. The
 * clock tells minutes, so the hour may lag by two of them. */
const LEAP = { hours: 0.05, ticks: ROUND * 2 } as const;
/** The disc is followed by one sight for this many pixels each way, and the soft cloud by
 * fewer; `soften` then takes the mean of this many of them each way. */
const DISC = { cell: 2, mean: 2 } as const;
const CLOUD = { cell: 4, mean: 4 } as const;
const FAR_CLOUD = { cell: 2, mean: 2 } as const;
/** How wide a tile of the dither is. */
const TILE = 8;
/** What glimmers and drifts is moved this often, in ticks. */
const LIVELY = 2;
/** What is near us turns while the rest stands: it is drawn anew over this many ticks. */
const NEARLY = 80;
/** A boulder takes this many ticks to tumble once round for each pixel of its size: a big one
 * is slower, and all go by at a fifth of a pixel a second. */
const TUMBLES = 250;
/** On paper light tells less: what glimmers there gives this much more. */
const ON_PAPER = 1.7;
/** The one that becomes a world tumbles as one of this share of the stage does. */
const GATHERING = 0.065;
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

/** A picture: its light, and what in it lives between one picture and the next. */
interface Picture {
  plate: Plate;
  /** The tick it is of, and how the disc goes by from then on. */
  of: number;
  field: Field;
  stars: Seen[];
  streams: Stream[];
  nears: Near[];
  /** Where something near hides what is behind it. */
  hides: Uint8Array;
}

/** How many hours lie between two of the day's, the short way round the clock. */
const apart = (a: number, b: number) => Math.abs(((a - b + 36) % 24) - 12);
const isNear = (one: Aim, tick: number, hour: number) =>
  apart(hour, one.hour) < LEAP.hours && Math.abs(tick - one.tick) <= LEAP.ticks;

let skies: { key: string; sky: Kept<Sky> } | undefined;
/** The sky for a size, the same in every theme. */
function skyFor(width: number, height: number): Kept<Sky> {
  const key = `${width}×${height}`;
  if (skies?.key !== key) skies = { key, sky: keep(() => skyOf(width, height)) };
  return skies.sky;
}
/** The light of the last picture shown, and whether it is still a coarse one: a new theme
 * only inks it anew. */
let lastShown: { key: string; aim: Aim; picture: Picture; rough: boolean } | undefined;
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
  const flow = makeFlow(width, height);
  const pictureOf = (): Picture => ({
    plate: plateOf(),
    of: 0,
    field: flow.fieldOf(),
    stars: [],
    streams: [],
    nears: [],
    hides: new Uint8Array(size),
  });
  let shown = pictureOf();
  let coming = pictureOf();
  /** The picture before, which melts into the one shown, and how far it has, 0 to 1. */
  let before = pictureOf();
  let melted = 0;
  const words = new Uint32Array(size);
  /** The picture without what glimmers over it. */
  const base = new Uint32Array(size);
  /** The light it was inked with. */
  const laid = plateOf();
  /** The places in a tile of pixels, in the order of the dither: painted so, one picture
   * melts into the next and nothing sweeps. */
  const order = Array.from({ length: TILE * TILE }, (_, k): [x: number, y: number] => [
    k % TILE,
    Math.floor(k / TILE),
  ]).sort((a, b) => threshold(...a) - threshold(...b) || hash(...a) - hash(...b));

  /** Inks a pixel of the picture. */
  const put = (at: number, light: number, warm: number, x: number, y: number) => {
    laid.light[at] = light;
    laid.warm[at] = warm;
    base[at] = ink(light, warm, x, y);
  };

  const aimAt = (tick: number, hour: number): Aim => {
    const age = ageAt(hour);
    const own = eyeAt(age);
    const stand = small ? { ...own, x: 0.5 + (own.x - 0.5) * 0.5, y: own.y * 0.86 } : own;
    const eye = lookFrom(width, height, stand);
    return { tick, hour, age, stand, eye, disc: discAt(age, tick), glow: glowAt(age) };
  };

  /** Lays rows of the sky, and over them the next cloud, the disc and the cloud round it. */
  const compose = (from: number, to: number, { glow, eye }: Aim, sky: Sky, far: boolean) => {
    const { light, warm } = coming.plate;
    for (let y = from; y < to; y++) {
      for (let at = y * width; at < (y + 1) * width; at++) {
        const band = glow.sky * (sky.band[at] as number);
        const veil = glow.haze * (sky.veil[at] as number);
        const fire = glow.fire * (sky.fire[at] as number);
        light[at] = paper + band + veil + fire;
        warm[at] = paper * 0.12 + band * 0.36 + veil * 0.2 + fire * 0.86;
      }
      if (glow.zodiac > 0) layZodiac(coming.plate, eye, glow.zodiac, y, y + 1);
      if (far) next.over(y, light, warm, 1);
      dust.over(y, light, warm, glow.star);
      if (glow.cloud > 0) cloud.over(y, light, warm, 1);
    }
  };
  /** How much of what is behind the disc and the cloud shows at a pixel. */
  const clear = (x: number, y: number, { cloud: clouded }: Aim["glow"]) =>
    dust.lets(x, y) * (clouded > 0 ? cloud.lets(x, y) : 1);

  const addStars = ({ glow }: Aim, { stars, fire }: Sky, far: boolean) => {
    const { light, warm } = coming.plate;
    const lay = (at: number, much: number, hue: number) => {
      if (at < 0 || at >= size) return;
      light[at] = (light[at] as number) + much;
      warm[at] = (warm[at] as number) + much * hue;
    };
    coming.stars = [];
    for (const [which, { x, y, bright, hue }] of stars.entries()) {
      const shows = glow.sky * clear(x, y, glow) * (far ? next.lets(x, y) : 1);
      const much = bright * shows;
      const at = y * width + x;
      const young = glow.fire * (fire[at] as number) > 0.12;
      if (shows > 0.06) coming.stars.push({ which, x, y, hue, shows, young });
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
    drawGlow(coming.plate, x, y, unit * 0.022 * close, 0.95 * much, 0.6);
    drawGlow(coming.plate, x, y, Math.max(1, unit * 0.0075 * close), 3.2 * much, 0.53);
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

  /** Draws the other worlds, and says where the disc flows round them. */
  function* addWorlds({ age, eye, tick, glow }: Aim): Steps<Stands[]> {
    const stands: Stands[] = [];
    const late = smooth(17.4, 19.3, age);
    const fades = smooth(26, 24.6, age);
    const { plate } = coming;
    for (const { out, turn, size: own, kind, grown } of worldsAt(age, tick)) {
      if (grown < 0.05) continue;
      const [x, y] = [out * Math.cos(turn), out * Math.sin(turn)];
      const at = seen(eye, x, y, 0);
      if (at.far < 0.15) continue;
      const through = clear(Math.floor(at.x), Math.floor(at.y), glow);
      const wide = own * unit * Math.min(1.6, 0.75 / at.far) * (0.55 + 0.45 * grown);
      // What creeps on is only a light in the evening, which `newworlds-life.ts` lays where it
      // is by then: it is gone from here before that shines.
      const stays = kind === "rock" ? smooth(17.7, 17.2, age) : 1;
      const there = grown * (0.35 + 0.65 * through) * stays;
      const jewel =
        kind === "ember" && age < 18.4
          ? jewelOf(eye, at, wide, [x, y], grown, age, tick)
          : undefined;
      stands.push({ x: at.x, y: at.y, size: jewel ? jewel.size : wide * 2 });
      if (jewel) {
        castShadow(plate, eye.star, { ...at, size: wide }, 14, 0.45 * jewel.much);
        yield* drawJewel(plate, jewel, false);
      }
      drawGlow(plate, at.x, at.y, wide * 1.2, 0.36 * there * (1 - 0.6 * late), HUES[kind]);
      yield* drawBody(plate, eye.star, {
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
        there: fades * (1 - 0.85 * late) * stays,
        day: dayOf(eye, x, y),
      });
      if (jewel) {
        yield* drawJewel(plate, jewel, true);
        const moon = moonOf(jewel);
        drawGlow(plate, at.x + moon.x, at.y + moon.y, wide * 0.09, 1.1 * jewel.much, 0.55);
      }
    }
    return stands;
  }

  /** The tick last drawn: what is near us is always as it is now. */
  let lately = 0;
  /** Draws what is near us and keeps what lies behind it, so that it can turn. */
  function* addTurning(
    at: { x: number; y: number },
    reach: number,
    drawn: (into: Plate, by: { left: number; top: number }, tick: number) => Steps<void>,
  ): Steps<void> {
    const { plate, nears, hides } = coming;
    const near = nearOf(
      plate,
      at,
      reach,
      (left, top) => (into, tick) => drawn(into, { left, top }, tick),
    );
    if (!near) return;
    yield* turnNear(near, lately);
    nears.push(near);
    placeNear(near, plate, hides, nears.length);
  }
  /** What drifts close by us: a few boulders, and the world that gathers from such. */
  function* addNear({ age, eye, tick }: Aim): Steps<void> {
    coming.nears = [];
    coming.hides.fill(0);
    const { star } = eye;
    /** How far something of this size has tumbled, in radians. */
    const tumbled = (own: number, now: number) => {
      const lap = Math.round(TUMBLES * Math.max(3, own * unit));
      return ((now % lap) / lap) * Math.PI * 2;
    };
    const turned = ((tick % 1e6) / 1e6) * Math.PI * 2;
    const much = strewnAt(age);
    for (const { x, y, size: own, seed, goes } of STREWN) {
      const there = smooth(goes * 0.6, goes * 0.6 + 0.4, much);
      const drift = 0.02 * Math.sin(turned * (4 + Math.round(goes * 9)) + seed);
      const rock = {
        x: (x + drift + (age - 13) * 0.012 * (goes - 0.3)) * width,
        y: (y + drift * 0.4) * height,
        size: own * unit * there,
      };
      if (rock.size < 0.4) continue;
      castShadow(coming.plate, star, rock, 7, 0.6);
      yield* addTurning(rock, reachOf(rock.size, 1), (into, { left, top }, now) =>
        drawRock(
          into,
          { x: star.x - left, y: star.y - top },
          {
            x: rock.x - left,
            y: rock.y - top,
            size: rock.size,
            lumpy: 1,
            turned: tumbled(own, now) + seed,
            seed,
            day: NIGHTWARD,
          },
        ),
      );
    }
    const { size: own, ...near } = nearAt(age);
    const place = { x: near.x * width, y: near.y * height, size: own * unit };
    if (place.size < 0.4) return;
    castShadow(coming.plate, star, place, 6, 0.6 * smooth(18.2, 16.5, age));
    // While it is only rock it is a boulder like the others; once it melts, a world.
    const melted = smooth(14.1, 14.7, age);
    const lumpy = smooth(14.3, 12.4, age);
    function* draw(
      into: Plate,
      { left, top }: { left: number; top: number },
      now: number,
    ): Steps<void> {
      const light = { x: star.x - left, y: star.y - top };
      const goes = { x: place.x - left, y: place.y - top, size: place.size, seed: 5.3 };
      if (melted < 1)
        yield* drawRock(into, light, {
          ...goes,
          turned: tumbled(GATHERING, now),
          lumpy,
          day: NIGHTWARD,
        });
      if (melted > 0)
        yield* drawBody(into, light, {
          ...near,
          ...goes,
          turned: (22.6 - age) * SPINS,
          lumpy: 0,
          hue: 0.52,
          there: melted,
          tick: now,
        });
    }
    yield* addTurning(place, reachOf(place.size, lumpy), draw);
  }

  const addComets = ({ age, eye }: Aim): Stream[] => {
    const much = smooth(19.6, 20.8, age) * smooth(25.6, 24.6, age);
    const by = (age - 20) / 6;
    const [one, other] = [
      { x: width * (0.93 - 0.13 * by), y: height * (0.12 + 0.1 * by) },
      { x: width * (0.5 + 0.03 * by), y: height * (0.82 - 0.2 * by) },
    ] as const;
    return [
      drawComet(coming.plate, eye.star, one, unit * 0.17, much, 0.16),
      drawComet(coming.plate, eye.star, other, unit * 0.08, much * 0.6, -0.18),
    ];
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
    const { held, across, high, cell, mean } = dust;
    /** Late in the evening the disc is gone, and all behind it shows. */
    const isGone = disc.much <= 0;
    if (!isGone && mapped !== aim) {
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
    const under: Beneath = { parted: disc.parted, settles, bright: paper > 0 ? 1.9 : 1, tick };
    if (isGone) for (let k = 0; k < held.length; k++) held[k] = k % GATHERS === 2 ? 1 : 0;
    for (; !isGone && passed <= (closely === CLOSELY.whole ? 0 : closely); passed++) {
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
    for (let row = 0; row < high && !isGone; row += 40) {
      spread(found, due, closely, across, high, row, Math.min(high, row + 40), held);
      yield;
    }
    for (let row = 0; row < high && !isGone; row += 40) {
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
    coming.streams = addComets(aim);
    yield;
    coming.streams.push(yield* drawJets(coming.plate, eye, glow.jets, glow.long, tick, dust.lets));
    addStar(aim);
    yield* flow.aim(coming.field, eye, smooth(0, 0.05, disc.much), yield* addWorlds(aim));
    yield* addNear(aim);
  }

  /** Inks some of the places in every tile, all of them if `whole` and else those that
   * `flowOn` doesn't. */
  const paint = (from: number, to: number, whole: boolean) => {
    const { light, warm } = shown.plate;
    for (const [left, top] of order.slice(from, to))
      for (let y = top; y < height; y += TILE)
        for (let x = left; x < width; x += TILE) {
          if (!whole && flow.isMoved(shown.field, x, y)) continue;
          const i = y * width + x;
          put(i, light[i] as number, warm[i] as number, x, y);
        }
    melted = Math.max(melted, to / order.length);
  };

  const live = makeLife(width, height, small);
  /** The light laid over the picture this tick, and the pixels that have any. */
  const more = { light: new Float32Array(size), warm: new Float32Array(size) };
  const lit = new Uint8Array(size);
  const touched = new Int32Array(size);
  const reveal = (tick: number, { age, eye, glow }: Aim) => {
    words.set(base);
    const { stars, streams, hides } = shown;
    let many = 0;
    const stronger = paper > 0 ? ON_PAPER : 1;
    const lay = (at: number, much: number, hue: number) => {
      const gives = much * stronger;
      if (lit[at] === 0) {
        lit[at] = 1;
        touched[many++] = at;
      }
      more.light[at] = (more.light[at] as number) + gives;
      more.warm[at] = (more.warm[at] as number) + gives * hue;
    };
    const { x, y, size: own, ...world } = nearAt(age);
    live(
      tick,
      {
        plate: laid,
        age,
        eye,
        zodiac: glow.zodiac,
        stars,
        streams,
        hides,
        world: { ...world, x: x * width, y: y * height, size: own * unit },
      },
      lay,
    );
    for (let k = 0; k < many; k++) {
      const at = touched[k] as number;
      const light = Math.max(0, (laid.light[at] as number) + (more.light[at] as number));
      const warm = Math.max(0, (laid.warm[at] as number) + (more.warm[at] as number));
      words[at] = ink(light, warm, at % width, Math.floor(at / width));
      more.light[at] = more.warm[at] = lit[at] = 0;
    }
  };

  /** What the picture shown is of, and, with motion reduced, that it holds still. */
  let now: Aim | undefined;
  let held = false;
  /** Whether the picture shown is still a coarse one. */
  let rough = false;
  const show = (aim: Aim, coarse: boolean) => {
    [shown, coming, before] = [coming, before, shown];
    shown.of = aim.tick;
    melted = 0;
    // At night there is no disc to sharpen.
    rough = coarse && aim.disc.much > 0;
    turning = undefined;
    lastShown = { key, aim, picture: shown, rough };
  };
  /** The first picture, or a whole new one after a jump. */
  function* begin(aim: Aim, coarse: boolean): Steps<void> {
    lately = aim.tick;
    const isSame = lastShown?.key === key && isNear(lastShown.aim, aim.tick, aim.hour);
    if (isSame && lastShown && (coarse || !lastShown.rough)) {
      const { plate, hides, ...lives } = lastShown.picture;
      shown = { ...shown, ...lives, plate: shown.plate, hides: shown.hides };
      shown.plate.light.set(plate.light);
      shown.plate.warm.set(plate.warm);
      shown.hides.set(hides);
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
      paint(part, part + 1, true);
      yield;
    }
    // One kept from before is of another moment.
    if (shown.of !== aim.tick) flowOn(aim.tick, true);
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
      // It will be there in a round, and has gone two rounds after that: it is of the middle.
      const aim = aimAt(tick + 2 * ROUND, hour);
      round = { aim, work: gather(aim, CLOSELY.whole), ticks: 0, taken: 0, melts };
      melts = ROUND;
    }
    const { melts: over } = round;
    const part = (ticks: number) => Math.floor(order.length * Math.min(1, ticks / over));
    paint(part(round.ticks), part(++round.ticks), false);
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

  /** The round of what is near us: the same as those of the whole picture, but shorter, and
   * only for the places it covers. */
  let turning: { work: Steps<void>; ticks: number; taken: number } | undefined;
  /** How many steps the last one took. */
  let turns = 60;
  function* turnAll(tick: number): Steps<void> {
    for (const near of shown.nears) yield* turnNear(near, tick);
  }
  /** Inks some of the places in every tile that something near covers. */
  const paintNear = (from: number, to: number) => {
    const { plate, nears, hides } = shown;
    for (const { left, top, made } of nears)
      for (const [x0, y0] of order.slice(from, to))
        for (let y = top + ((y0 - top + height * TILE) % TILE); y < top + made.height; y += TILE)
          for (
            let x = left + ((x0 - left + width * TILE) % TILE);
            x < left + made.width;
            x += TILE
          ) {
            const i = y * width + x;
            if (hides[i] !== 0) put(i, plate.light[i] as number, plate.warm[i] as number, x, y);
          }
  };
  /** Carries a part of the disc's lanes on, or all of them. */
  const flowOn = (tick: number, all: boolean) => {
    for (let part = 0; part < PARTS; part++)
      if (all || part === ((tick % PARTS) + PARTS) % PARTS)
        flow.carry(
          shown.field,
          part,
          shown.hides,
          { plate: shown.plate, since: tick - shown.of },
          { plate: before.plate, since: tick - before.of },
          melted,
          put,
        );
  };
  const turnOn = (tick: number) => {
    if (shown.nears.length === 0) return;
    turning ??= { work: turnAll(tick + NEARLY), ticks: 0, taken: 0 };
    const part = (ticks: number) => Math.floor((order.length * ticks) / NEARLY);
    paintNear(part(turning.ticks), part(++turning.ticks));
    const last = turning.ticks === NEARLY;
    while (last || turning.taken < (1.08 * turns * turning.ticks) / NEARLY) {
      if (turning.work.next().done) break;
      turning.taken++;
    }
    if (!last) return;
    turns = turning.taken;
    for (const [k, near] of shown.nears.entries()) placeNear(near, shown.plate, shown.hides, k + 1);
    turning = undefined;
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
      lately = tick;
      if (rough) sharpen(now);
      else {
        goOn(tick, hour);
        turnOn(tick);
      }
      // The sharp picture melts in at once, the lanes too.
      const isMelting = round !== undefined && round.melts < ROUND && round.ticks <= round.melts;
      if (!rough) flowOn(tick, isMelting);
      if (tick % LIVELY !== 0 && !isMelting) return false;
      reveal(tick, now);
      return true;
    },
  };
}
