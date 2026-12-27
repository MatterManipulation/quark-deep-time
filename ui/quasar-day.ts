import { smooth } from "./scene-noise.ts";

/** One day is one waking of the engine, some hundred million years: what it does at each
 * hour of the story (`quasar-story.ts` tells which that is by the clock). Before its light
 * comes on, a small galaxy falls in and feeds it. */

const DAY = 24;
/** Hours since `from`, 0 to 24, whichever side of midnight. */
export const since = (hour: number, from: number) => (hour - from + DAY) % DAY;
/** How many hours lie between two, the shorter way round. */
export const apart = (a: number, b: number) => Math.min(since(a, b), since(b, a));
/** 0 before `from`, 1 after `to`, by the way round from `start`: for what crosses midnight. */
const rise = (hour: number, start: number, from: number, to: number) =>
  smooth(since(from, start), since(to, start), since(hour, start));

/** When the day's cycle is at rest, so nothing jumps where it closes. */
const REST = 3.5;

/** How brightly the engine burns, seen as the glow at the galaxy's heart. */
export const engine = (hour: number) =>
  0.06 + 0.94 * smooth(5.2, 8, hour) * (1 - 0.94 * smooth(16.6, 18.6, hour));

/** How far its light has come through the gas around, in half-light radii of the galaxy, and
 * how far the dark after it. Light takes a hundred thousand years to go so far, so the gas
 * goes on shining after the engine has stopped, from the inside out. */
export const lit = (hour: number) => 0.2 + 7.4 * smooth(4.8, 9.9, hour);
export const unlit = (hour: number) => 8.2 * smooth(17, 21.4, hour);

/** When the jets break out of the dust, and when they stop. */
const JETS = { from: 8, stop: 17.4 } as const;
/** How strong the jets are where they leave the heart, and how far their tail has come since
 * they stopped, 0 to 1 of the lobes' reach. */
export const jets = (hour: number) =>
  smooth(JETS.from, JETS.from + 0.6, hour) * (0.84 + 0.16 * smooth(12, 15.4, hour));
export const tail = (hour: number) => smooth(JETS.stop - 0.3, JETS.stop + 2.6, hour);

/** How brightly the lobes glow. Left alone, they dim and redden, and by morning they're gone. */
export const glowing = (hour: number) =>
  smooth(JETS.from, JETS.from + 0.5, hour) *
    (0.6 + 0.4 * smooth(8.8, 10.8, hour)) *
    (1 - 0.4 * smooth(18, 24, hour)) +
  (hour < 5 ? 0.6 * (1 - smooth(0.4, 5, hour)) : 0);
export const old = (hour: number) => (hour < 5 ? 1 : smooth(17, 23, hour));

/** How far the lobes' old gas has spread since the engine stopped, 0 to 1. */
export const spread = (hour: number) => (hour < 5 ? 1 : smooth(18.5, 24, hour));

/** How much of that gas has cooled and falls back to the galaxy with a dim red glow of its
 * own, once nothing heats it any more, until the engine wakes again. */
export const cooled = (hour: number) =>
  hour < 12 ? 1 - smooth(4.4, 6.8, hour) : smooth(18.6, 21.8, hour);

/** How many of the stars along the near lobe have been born, 0 to 1. The blue ones die young. */
export const born = (hour: number) =>
  hour < REST
    ? 0.3 * (1 - smooth(0, REST, hour))
    : smooth(10.8, 14.4, hour) * (1 - 0.7 * smooth(18.5, 24, hour));

/** How strongly the cluster's gas ripples from the engine's last work. */
export const ripples = (hour: number) =>
  0.25 + 0.75 * rise(hour, REST, 14.5, 19.5) * (1 - rise(hour, 12, 23, 5));
