import { pixelArt } from "@matter/ui";
import type { Aim } from "./quasar-aim.ts";
import { birthsOf, bornAt, lights } from "./quasar-births.ts";
import { born } from "./quasar-day.ts";
import { circled, type Point } from "./quasar-galaxy.ts";
import type { Color, Inks } from "./quasar-inks.ts";
import type { mapsOf } from "./quasar-maps.ts";
import { type Over, PARTS } from "./quasar-over.ts";
import type { Place } from "./quasar-place.ts";
import { glowOf, type Rhythm, type Swell, swellAt, wander } from "./quasar-rhythm.ts";
import { type Lamp, MEMBERS, QUIET } from "./quasar-sky.ts";
import { seenAt } from "./quasar-view.ts";
import { smooth } from "./scene-noise.ts";

const { seeded } = pixelArt;

/** How each kind of light keeps time. Each kind's lights are counted from a number of its own. */
const STARS: Rhythm & { first: number } = {
  first: 10_000,
  each: 210,
  often: 0.72,
  least: 18,
  most: 44,
};
const ISLES = { first: 14_000, each: 420, often: 0.6, least: 26, most: 60 } as const;
const SWARM = { first: 16_000, each: 560, often: 0.6, least: 16, most: 40 } as const;
const NEWBORN = { first: 22_000, each: 420, often: 0.5, least: 16, most: 44 } as const;
const CLUSTERS = { first: 100_000, each: 330, often: 0.6, least: 14, most: 36 } as const;
const BIRTHS = { first: 40_000, each: 420, often: 0.55, least: 14, most: 36 } as const;
/** A star that ends its life outshines its galaxy for a while. Minutes lie between two. */
const NOVA = { first: 60_000, each: 2300, often: 0.9, least: 220, most: 300 } as const;
/** From how bright on a star of the sky never quite rests. */
const BRIGHT = 0.75;

/** Fainter than this, nothing is seen of a light. */
const FAINTEST = 0.01;

/** The four places beside one. */
const ROUND = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

/** Where a light is, how bright it can be and in which colour. */
interface Spot {
  x: number;
  y: number;
  much: number;
  color: Color;
  /** Where it is at a tick, if it goes round the heart. */
  goes?: (tick: number) => readonly [x: number, y: number, scale: number];
}
/** One light that swells now. */
interface Glint extends Spot {
  /** Which light it is, and in which of its turns. */
  key: string;
  swell: Swell;
  /** How long the arms of its cross are, as a telescope's mirror gives the brightest. */
  arms: number;
  rises?: number;
}

/** Single lights that swell and fade here and there, each in its own time: the sky's stars
 * and far galaxies, the clusters round the galaxies, the torn galaxy's, and those that are
 * newly born. What swells soon is chosen once a round. */
export function glintsOf(
  place: Place,
  kinds: Inks["kinds"],
  over: Over,
  clusters: ReturnType<typeof mapsOf>["clusters"],
) {
  const { view } = place;
  const { width, height } = view;
  const { base } = over;
  const births = birthsOf();
  /** The balls of stars round the cluster's other galaxies. */
  const next = seeded(0x77c1);
  const guests = MEMBERS.flatMap((one) =>
    Array.from({ length: Math.round(8 + 24 * one.r) }, () => {
      const [far, turn] = [one.r * (0.7 + 4.2 * next() ** 1.6), next() * Math.PI * 2];
      return { x: one.x + far * Math.cos(turn), y: one.y + far * Math.sin(turn), z: -one.z };
    }),
  );
  /** All of them, laid anew every tick. */
  const now = over.patch();
  let glints: Glint[] = [];
  /** The star that ends its life, and in which turn it was chosen. */
  let nova: { turn: number; one: Omit<Point, "bright"> } | undefined;
  let restless: { lamp: Lamp; one: number; arms: number }[] = [];

  /** Chooses what swells in the `long` ticks from `tick` on. */
  const rouse = (tick: number, long: number, aim: Aim) => {
    const { hour, eye } = aim;
    const sky = place.sky.get();
    /** What swells already keeps its strength and its shape until it is gone. */
    const before = new Map(glints.map((one) => [one.key, one]));
    glints = [];
    /** Lights the `k`th of a kind, where `at` says it is, if its time comes. */
    const call = (
      { first, ...rhythm }: Rhythm & { first: number },
      k: number,
      at: (swell: Swell) => Spot | undefined,
      rises?: number,
    ) => {
      const turns = [swellAt(tick, first + k, rhythm), swellAt(tick + long, first + k, rhythm)];
      if (turns[0]?.turn === turns[1]?.turn) turns.pop();
      for (const swell of turns) {
        if (!swell || swell.from > tick + long || swell.from + swell.long < tick) continue;
        const seen = at(swell);
        if (!seen || seen.x < 0 || seen.y < 0 || seen.x >= width || seen.y >= height) continue;
        const key = `${first + k} ${swell.turn}`;
        const had = before.get(key);
        // The window's buttons are at the top.
        const much = had?.much ?? seen.much * (seen.y < QUIET ? 0.35 : 1);
        const arms = had?.arms ?? (rises ? 5 : much * swell.strong > 0.95 ? 2 : 0);
        glints.push({ ...seen, key, much, swell, arms, ...(rises && { rises }) });
      }
    };
    restless = [];
    for (const [k, lamp] of sky.stars.entries()) {
      if (lamp.bright > BRIGHT)
        restless.push({ lamp, one: k, arms: lamp.bright > 1.9 ? 4 : lamp.bright > 1.3 ? 2 : 1 });
      else call(STARS, k, () => ({ ...lamp, much: 1.7, color: kinds[lamp.kind] }));
    }
    for (const [k, lamp] of sky.isles.entries())
      call(ISLES, k, () => ({ ...lamp, much: 0.8 + 0.5 * lamp.bright, color: kinds[lamp.kind] }));
    const near = Math.min(1, (eye.unit / 90) ** 0.7);
    for (const [k, one] of place.galaxy.get().swarm.entries())
      call(SWARM, k, () => {
        const [x, y] = seenAt(view, eye, one);
        return { x, y, much: near * 1.1, color: kinds.star };
      });
    for (const [k, one] of guests.entries())
      call(SWARM, 600 + k, () => {
        const [x, y] = seenAt(view, eye, one);
        return { x, y, much: 0.8, color: kinds.star };
      });
    for (const [k, one] of place.galaxy.get().young.entries())
      call(NEWBORN, k, () => {
        const goes = (now: number) => seenAt(view, eye, circled(one, now));
        const [x, y] = goes(tick);
        return { x, y, goes, much: near, color: kinds.young };
      });
    for (const { x, y, which } of clusters)
      call(CLUSTERS, which, () => {
        const much = 1.1 * Math.min(1, eye.unit / 40);
        return { x, y, much, color: which % 3 === 0 ? kinds.young : kinds.star };
      });
    const share = born(hour);
    for (const [k, birth] of births.entries())
      call(BIRTHS, k, () => {
        const much = 0.9 * smooth(0, 0.15, lights({ ...birth, bright: 1 }, share));
        if (much <= 0) return;
        const [x, y] = seenAt(view, eye, bornAt(view.near, birth));
        return { x, y, much, color: kinds.young };
      });
    call(
      NOVA,
      0,
      ({ turn }) => {
        if (nova?.turn !== turn) {
          // It is in one of the places where stars crowd.
          const crowd = [...guests, ...place.galaxy.get().swarm.slice(0, 160)];
          const tries = Array.from(
            { length: 40 },
            (_, k) => crowd[(turn * 71 + k * 37) % crowd.length],
          );
          const one = tries.find((each) => {
            if (!each) return false;
            const [x, y] = seenAt(view, eye, each);
            return x > 20 && y > 40 && x < width - 20 && y < height - 20;
          });
          nova = one && { turn, one };
        }
        if (!nova) return;
        const [x, y] = seenAt(view, eye, nova.one);
        return { x, y, much: 3, color: kinds.white };
      },
      0.07,
    );
  };

  /** A light between four pixels with its soft edge, and its cross if it is bright. */
  const shine = (x: number, y: number, { color, arms }: Glint, much: number) => {
    // Most are a soft point, and only the strongest have a cross.
    const beside = Math.min(0.7, much) * 0.36;
    const [i, j] = [Math.floor(x - 0.5), Math.floor(y - 0.5)];
    const [fx, fy] = [x - 0.5 - i, y - 0.5 - j];
    // How much of the point itself is in each of four rows or columns, and how much of the
    // two points beside it.
    for (let row = 0; row < 4; row++) {
      const own = row === 1 ? 1 - fy : row === 2 ? fy : 0;
      const next = row % 2 === 0 ? 1 - fy : fy;
      const v = j - 1 + row;
      if (v < 0 || v >= height) continue;
      for (let column = 0; column < 4; column++) {
        const u = i - 1 + column;
        if (u < 0 || u >= width) continue;
        const mine = column === 1 ? 1 - fx : column === 2 ? fx : 0;
        const other = column % 2 === 0 ? 1 - fx : fx;
        const edge = other * own + mine * next + 0.4 * other * next;
        now.add(v * width + u, much * mine * own + beside * edge, color);
      }
    }
    for (let k = 2; k <= arms; k++)
      for (const [dx, dy] of ROUND)
        now.drop(x + dx * k, y + dy * k, (much * 0.34) / k ** 1.4, color);
  };
  /** Gives a star's pixel more of its own light, or less: only of what it has over the one
   * `beside` it, so that a galaxy behind it stays as it is. */
  const waver = (x: number, y: number, beside: number, much: number) => {
    if (x < 0 || y < 0 || x >= width - 1 || y >= height - 1) return;
    const at = y * width + x;
    const [o, p] = [at * PARTS, (at + beside) * PARTS];
    const own = (c: number) => Math.max(0, (base[o + c] as number) - (base[p + c] as number));
    now.add(at, much, [own(0), own(1), own(2)]);
  };
  const light = (tick: number) => {
    now.clear();
    for (const glint of glints) {
      const much = glint.much * glowOf(glint.swell, tick, glint.rises);
      if (much <= FAINTEST) continue;
      const [x, y] = glint.goes?.(tick) ?? [glint.x, glint.y];
      shine(x, y, glint, much);
    }
    for (const { lamp, one, arms } of restless) {
      const much = 0.42 * wander(tick, 9, one) + 0.3 * wander(tick, 31, one + 90) - 0.12;
      const [x, y] = [Math.floor(lamp.x), Math.floor(lamp.y)];
      waver(x, y, width + 1, much);
      for (let k = 1; k <= arms; k++)
        for (const far of [k, -k]) {
          waver(x + far, y, width, much);
          waver(x, y + far, 1, much);
        }
    }
  };
  const forget = () => {
    glints = [];
    nova = undefined;
  };
  return { rouse, light, forget };
}
