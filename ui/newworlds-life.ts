import { pixelArt } from "@matter/ui";
import { worldsAt } from "./newworlds-day.ts";
import { roundAt } from "./newworlds-disc.ts";
import { lump } from "./newworlds-grain.ts";
import { type Eye, seen } from "./newworlds-view.ts";
import { HUES, type Plate } from "./newworlds-worlds.ts";
import { smooth } from "./scene-noise.ts";

const { hash, seeded } = pixelArt;
const TAU = Math.PI * 2;

/** Adds light to a pixel of the picture shown, for this tick only. */
export type Lay = (at: number, gives: number, hue: number) => void;

/** A star that shows in the picture: which one it is, where, and how much of it is seen. */
export interface Seen {
  which: number;
  x: number;
  y: number;
  hue: number;
  shows: number;
  /** Whether it lies in the glowing gas where stars are still being born. */
  young: boolean;
}

/** Gas that streams outward: its pixels, the light each has of it, how far along each is, in
 * pixels, and which thread of it that belongs to. */
export interface Stream {
  at: number[];
  gives: number[];
  along: number[];
  lane: number[];
  /** How far it streams in a tick, and how long its knots are, in pixels. */
  pace: number;
  knots: number;
}
export const streamOf = (pace: number, knots: number): Stream => ({
  at: [],
  gives: [],
  along: [],
  lane: [],
  pace,
  knots,
});

/** What there is to bring to life in a picture. */
export interface Living {
  plate: Plate;
  age: number;
  eye: Eye;
  /** How bright the dust between the worlds is. */
  zodiac: number;
  stars: readonly Seen[];
  streams: readonly Stream[];
  /** Where something near hides what is behind it. */
  hides: Uint8Array;
  /** The world near us. */
  world: { x: number; y: number; size: number; hot: number; air: number; day: number };
}

/** Uneven values that run smoothly into each other, 0 to 1, and round again. */
const WAVES = 256;
const wave = Float32Array.from({ length: WAVES + 1 }, (_, k) => hash(k % WAVES, 71));
const waveAt = (x: number) => {
  const whole = Math.floor(x);
  const t = x - whole;
  const k = whole & (WAVES - 1);
  const [a, b] = [wave[k] as number, wave[k + 1] as number];
  return a + (b - a) * t * t * (3 - 2 * t);
};

/** How far something that lights up now and then is lit, 0 to 1: about once in `every`
 * ticks, never at the same beat or as brightly, for about `lasts` ticks. It comes a little
 * faster than it goes. */
function glimmer(tick: number, which: number, every: number, lasts: number): number {
  const at = tick / every + hash(which, 11);
  const turn = Math.floor(at);
  const long = lasts * (0.7 + 0.6 * hash(which, turn + 5));
  const into = ((at - turn) * every - hash(turn, which + 3) * (every - long)) / long;
  if (into <= 0 || into >= 1) return 0;
  const strong = 0.14 + 0.86 * hash(which + 7, turn) ** 2.5;
  return strong * (into < 0.38 ? smooth(0, 0.38, into) : smooth(1, 0.38, into));
}

/** Something that happens now and then: which time it is, and how many ticks ago it began. */
function eventAt(tick: number, which: number, every: number, often: number) {
  const at = tick / every + hash(which, 23);
  const turn = Math.floor(at);
  if (hash(turn, which + 31) > often) return undefined;
  const since = (at - turn) * every - hash(turn, which + 41) * every * 0.6;
  return since < 0 ? undefined : { turn, since };
}
/** Light that comes over `rises` ticks and then dies away. */
const dies = (since: number, rises: number, falls: number) => {
  if (since <= 0) return 0;
  return since < rises ? smooth(0, rises, since) : Math.exp((rises - since) / falls);
};
/** Lightning: a few strokes within some two seconds, each dying away. */
const strokes = (since: number, which: number, falls: number) => {
  let sum = 0;
  for (let k = 0; k < 3; k++)
    sum += (0.35 + 0.65 * hash(which, k + 3)) * dies(since - 18 * k * hash(k, which), 3, falls);
  return Math.min(1.2, sum);
};

/** How far out we are among the grains that stream by, how wide a part of their way round we
 * see, in radians, and how fast they go, many times faster than the cloud so that it shows. */
const OURS = 0.94;
const STREAMS = { wide: 2.4, pace: 2.6e-4 } as const;
/** How much light a star gives at its brightest glimmer. */
const STARLIT = 1.8;
/** How many places on the near cloud the light may come and go. */
const CRESTS = 260;

/** What lives in the picture between one drawing of it and the next: nothing here changes
 * the picture, it only lays light over it. */
export function makeLife(width: number, height: number, small: boolean) {
  const unit = Math.min(width, height);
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
  /** The dust that is left between the worlds in the evening. */
  /** Billows of the disc that catch the star's light as they go round with it. */
  const billows = Array.from({ length: small ? 110 : 260 }, (_, which) => ({
    which,
    out: 0.05 + 0.62 * random() ** 1.1,
    turn: random() * TAU,
    lasts: 24 + 40 * random(),
    every: 240 + 300 * random(),
  }));
  const motes = Array.from({ length: small ? 170 : 420 }, (_, which) => ({
    which,
    out: 0.05 + 0.66 * random() ** 1.3,
    turn: random() * TAU,
    high: (random() - 0.5) * 0.12,
    lasts: 12 + 20 * random(),
    every: 150 + 330 * random(),
  }));

  return (tick: number, living: Living, lay: Lay) => {
    const { plate, age, eye, hides, world } = living;
    const { light, warm } = plate;
    const pixel = (px: number, py: number) => {
      const [x, y] = [Math.floor(px), Math.floor(py)];
      return x < 0 || y < 0 || x >= width || y >= height ? -1 : y * width + x;
    };
    /** Lays light on something far off, which what is near may hide. */
    const far = (px: number, py: number, gives: number, hue: number) => {
      const at = pixel(px, py);
      if (at >= 0 && gives > 0.012 && hides[at] === 0) lay(at, gives, hue);
    };
    /** Makes what is there brighter by a share of its own light. */
    const lift = (at: number, by: number) => {
      const own = light[at] as number;
      if (at >= 0 && own * by > 0.008) lay(at, own * by, (warm[at] as number) / (own + 1e-6));
    };
    /** Calls `each` for the pixels within `size` of a place, with how close they are, 0 to 1. */
    const round = (
      cx: number,
      cy: number,
      size: number,
      each: (at: number, close: number, x: number, y: number) => void,
    ) => {
      for (let y = Math.max(0, Math.floor(cy - size)); y < Math.min(height, cy + size); y++)
        for (let x = Math.max(0, Math.floor(cx - size)); x < Math.min(width, cx + size); x++) {
          const off = ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2) / (size * size);
          if (off < 1) each(y * width + x, (1 - off) ** 2, x, y);
        }
    };
    const glow = (cx: number, cy: number, size: number, gives: number, hue: number) =>
      round(cx, cy, size * 5, (at, close, x, y) => {
        const off = ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2) / (size * size);
        const much = (gives * close) / (1 + off * 1.4);
        if (much > 0.006 && hides[at] === 0) lay(at, much, hue);
      });

    const addStars = () => {
      for (const { which, x, y, hue, shows } of living.stars) {
        const lit = glimmer(tick, which, 250 + 520 * hash(which, 1), 16 + 20 * hash(which, 2));
        if (lit <= 0) continue;
        const gives = STARLIT * lit * shows;
        far(x, y, gives, hue);
        // The strongest spread a little.
        if (gives > 0.3)
          for (const [dx, dy] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ] as const)
            far(x + dx, y + dy, (gives - 0.3) * 0.5, hue);
      }
    };

    const addStreams = () => {
      for (const { at, gives, along, lane, pace, knots: long } of living.streams) {
        const moved = (tick * pace) % (WAVES * long);
        for (let k = 0; k < at.length; k++) {
          const place = at[k] as number;
          if (hides[place] !== 0) continue;
          const knot = waveAt(
            (along[k] as number) / long - moved / long + (lane[k] as number) * 41.3,
          );
          const much = (gives[k] as number) * Math.max(-0.45, (knot - 0.42) * 2);
          // It keeps the colour the place has.
          if (Math.abs(much) > 0.008)
            lay(place, much, (warm[place] as number) / ((light[place] as number) + 1e-6));
        }
      }
    };

    const addBillows = () => {
      const much = smooth(5.4, 7, age) * smooth(18.2, 17, age);
      if (much <= 0) return;
      for (const { which, out, turn, lasts, every } of billows) {
        const lit = much * glimmer(tick, which + 5000, every, lasts);
        if (lit < 0.03) continue;
        const at = turn + ((tick * roundAt(out)) % TAU);
        const { x, y, far: off } = seen(eye, out * Math.cos(at), out * Math.sin(at), 0.05 * out);
        if (off < 0.25) continue;
        const wide = unit * (0.005 + 0.007 * hash(which, 21));
        round(x, y, wide, (place, _close, px, py) => {
          // They lie along the lanes, which we see from the side.
          const flat = ((px + 0.5 - x) / wide) ** 2 + ((py + 0.5 - y) / (wide * 0.42)) ** 2;
          if (flat < 1 && hides[place] === 0) lift(place, 1.15 * lit * (1 - flat));
        });
      }
    };

    /** Dust between the worlds catches the light of the star. */
    const addMotes = () => {
      if (living.zodiac <= 0.02) return;
      for (const { which, out, turn, high, lasts, every } of motes) {
        const lit = living.zodiac * glimmer(tick, which + 9000, every, lasts);
        if (lit <= 0) continue;
        const at = turn + ((tick * 0.6 * roundAt(out)) % TAU);
        const { x, y, far: off } = seen(eye, out * Math.cos(at), out * Math.sin(at), high * out);
        if (off > 0.2) far(x, y, 0.75 * lit, 0.55);
      }
    };

    /** The other worlds shine once nothing hides them, as planets do in any evening sky. */
    const addWorlds = () => {
      const late = smooth(17.4, 19.3, age) * smooth(26, 24.6, age);
      if (late <= 0) return;
      for (const { out, turn, size, kind, grown } of worldsAt(age, tick)) {
        if (grown < 0.05) continue;
        const at = seen(eye, out * Math.cos(turn), out * Math.sin(turn), 0);
        if (at.far < 0.15) continue;
        const wide = size * unit * Math.min(1.6, 0.75 / at.far) * (0.55 + 0.45 * grown);
        const gives = 2.4 + 0.6 * waveAt(tick / 34 + out * 900);
        glow(at.x, at.y, Math.max(1, wide * 0.42), gives * late, HUES[kind]);
      }
    };

    const addGrains = () => {
      const much = smooth(8.4, 10.5, age) * smooth(18.4, 16.6, age);
      if (much <= 0) return;
      const near = (x: number, y: number, gives: number) => {
        const at = pixel(x, y);
        if (at >= 0 && gives > 0.02) lay(at, gives, 0.54);
      };
      for (const { out, from, high, pace, bright, beat } of grains) {
        const way = (((from + tick * pace) % 1) + 1) % 1;
        const turn = (way - 0.5) * STREAMS.wide;
        const at = seen(eye, out * Math.cos(turn), out * Math.sin(turn), high);
        if (at.far < 0.05) continue;
        const turns = Math.max(0, Math.sin((tick % 5760000) * (0.012 + 0.03 * beat) + beat * 40));
        const close = Math.min(1.3, 0.2 / at.far);
        const gives = 1.1 * much * bright * close * (0.28 + 0.95 * turns ** 6);
        near(at.x, at.y, gives);
        // The nearest leave a short streak.
        if (close > 0.8) near(at.x - 1, at.y, gives * 0.45);
      }
    };

    /** Lightning deep in the cloud beneath us lights it from within. */
    const addFlashes = () => {
      const much = smooth(8.2, 9.4, age) * smooth(17.2, 16, age);
      const event = much > 0 ? eventAt(tick, 1, 330, 0.8) : undefined;
      if (!event || event.since > 90) return;
      const { turn, since } = event;
      const lit = 1.5 * much * strokes(since, turn, 6);
      if (lit < 0.03) return;
      const [x, y] = [hash(turn, 2) * width, (0.56 + 0.4 * hash(turn, 3)) * height];
      round(x, y, unit * (0.06 + 0.05 * hash(turn, 4)), (at, close) => {
        if (hides[at] === 0) lift(at, lit * close);
      });
    };

    /** Light comes and goes on the crests of that cloud. */
    const addCrests = () => {
      const much = smooth(7.6, 9, age) * smooth(17.4, 16, age);
      if (much <= 0) return;
      for (let which = 0; which < CRESTS; which++) {
        const lit = glimmer(tick, which + 300, 260 + 300 * hash(which, 17), 56);
        if (lit <= 0) continue;
        const [x, y] = [hash(which, 18) * width, (0.4 + 0.58 * hash(which, 19)) * height];
        round(x, y, unit * (0.012 + 0.02 * hash(which, 20)), (at, close) => {
          // Only what the star reaches: what lies in the shade is left in peace.
          const reached = smooth(0.12, 0.4, light[at] as number);
          if (reached > 0 && hides[at] === 0) lift(at, 1.3 * much * lit * close * reached);
        });
      }
    };

    /** Two small worlds run into each other: a spark in the disc, and embers. */
    const addCrashes = () => {
      const much = smooth(8, 10, age) * smooth(25.4, 24.4, age);
      const event = much > 0 ? eventAt(tick, 2, 460, 0.75) : undefined;
      if (!event || event.since > 150) return;
      const { turn, since } = event;
      const [out, way] = [0.2 + 0.45 * hash(turn, 5), hash(turn, 6) * TAU];
      const at = way + since * roundAt(out);
      const { x, y, far: off } = seen(eye, out * Math.cos(at), out * Math.sin(at), 0.03 * out);
      if (off > 0.2)
        glow(x, y, 1.1, 1.3 * much * dies(since, 5, 26), 0.5 + 0.35 * smooth(4, 60, since));
    };

    /** A star still being born flares in the gas. */
    const addBirths = () => {
      const event = eventAt(tick, 3, 420, 0.85);
      if (!event || event.since > 260) return;
      const young = living.stars.filter((star) => star.young);
      const one = young[Math.floor(hash(event.turn, 7) * young.length)];
      if (one) glow(one.x + 0.5, one.y + 0.5, 1.5, dies(event.since, 26, 50), 0.6);
    };

    const { x: cx, y: cy, size, hot, air, day } = world;
    /** Molten rock wells up here and there. */
    const addWells = () => {
      if (hot < 0.15 || size < 20) return;
      for (let which = 0; which < 34; which++) {
        const lit = glimmer(tick, which + 700, 170 + 160 * hash(which, 8), 44);
        if (lit <= 0) continue;
        const [out, way] = [0.9 * size * Math.sqrt(hash(which, 9)), hash(which, 10) * TAU];
        const [x, y] = [cx + out * Math.cos(way), cy + out * Math.sin(way)];
        round(x, y, size * (0.05 + 0.07 * hash(which, 12)), (at, close) => {
          if ((light[at] as number) > 0.2) lift(at, 1.1 * lit * close);
        });
      }
    };

    /** Thunderstorms flicker on the night side of the new world, and now and then a stone
     * burns up in its air. */
    const addNight = () => {
      if (air < 0.5 || size < 12) return;
      const [sx, sy] = [eye.star.x - cx, cy - eye.star.y];
      const aside = Math.sqrt(1 - day * day) / Math.hypot(sx, sy);
      const dark = Math.atan2(-sy, -sx);
      /** A place in its night, or nothing where the day is close. */
      const placed = (a: number, b: number) => {
        const [out, way] = [0.3 + 0.58 * hash(a, b), dark + 2.4 * (hash(b, a) - 0.5)];
        const [x, y] = [out * Math.cos(way), out * Math.sin(way)];
        const bare = (x * sx + y * sy) * aside + Math.sqrt(1 - out * out) * day;
        return bare < -0.16 ? { x: cx + x * size, y: cy - y * size } : undefined;
      };
      for (let k = 0; k < 3; k++) {
        const event = eventAt(tick, k + 50, 190 + 57 * k, 0.8);
        if (!event || event.since > 60) continue;
        // A storm stays where it is for some minutes.
        const at = placed(Math.floor(event.turn / 5), k + 60);
        if (!at) continue;
        const lit = air * strokes(event.since, event.turn + k * 97, 3.4);
        if (lit < 0.03) continue;
        const wide = size * (0.1 + 0.08 * hash(event.turn, k));
        const [x, y] = [
          at.x + 0.07 * size * (hash(event.turn, 13) - 0.5),
          at.y + 0.07 * size * (hash(event.turn, 14) - 0.5),
        ];
        round(x, y, wide, (place, close, px, py) => {
          // It shows the heaps of the cloud it is in, and that has no round edge.
          const heaps =
            0.5 + 0.6 * lump(px * 0.09, py * 0.12, k + 9) + 0.3 * lump(px * 0.21, py * 0.27, k + 5);
          lay(place, 0.95 * lit * close * smooth(0.1, 1, heaps), 0.36);
        });
      }
      const event = eventAt(tick, 4, 1100, 0.9);
      const from = event && event.since < 40 ? placed(event.turn, 80) : undefined;
      if (!event || !from) return;
      const way = hash(event.turn, 15) * TAU;
      const long = size * (0.16 + 0.14 * hash(event.turn, 16));
      for (let k = 0; k < long; k++) {
        const lit = dies(event.since - (10 * k) / long, 2, 5) * Math.sin((Math.PI * k) / long);
        const [x, y] = [from.x + k * Math.cos(way), from.y + k * Math.sin(way)];
        if (lit > 0.03 && Math.hypot(x - cx, y - cy) < size) {
          const at = pixel(x, y);
          if (at >= 0) lay(at, 0.8 * lit * air, 0.52);
        }
      }
    };

    addStars();
    addStreams();
    addBillows();
    addMotes();
    addWorlds();
    addCrashes();
    addBirths();
    addFlashes();
    addCrests();
    addWells();
    addNight();
    addGrains();
  };
}
