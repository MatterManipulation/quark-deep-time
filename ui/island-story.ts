import type { Place } from "./island-view.ts";
import { smooth } from "./scene-noise.ts";

/** When what happens on the island happens by the clock, and where the eye is then. The sky
 * keeps the clock's own time; only the islands' age runs unevenly, so that a new one breaks
 * the sea when people are there to see it. */

const lerp = (from: number, to: number, by: number) => from + (to - from) * by;

/** An island's age by the clock, in hours since the midnight before it was born, so it passes
 * 24 on its second day. Fire breaks the sea at 17:00 and builds a cone into the sunset; the
 * mountain grows and greens in the night, is carved by midday, stands in spires in the early
 * afternoon and is down to its reef when the next one stirs. */
const LIFE = [
  [16, -1],
  [17, 0.05],
  [18.7, 2.4],
  [20, 3.7],
  [21.5, 4.4],
  [24, 5],
  [27, 6.1],
  [32, 10.4],
  [36, 13],
  [37, 14.2],
  [38, 16],
  [39, 18.3],
  [39.75, 20],
  [40.6, 21.8],
  [43.25, 24],
] as const;

/** Between each two of them, how fast it ages; and at each, a pace that never turns it back. */
const PACES = LIFE.slice(1).map(([at, age], n) => {
  const [from, was] = LIFE[n] as (typeof LIFE)[number];
  return (age - was) / (at - from);
});
const SLOPES = LIFE.map((_, n) => {
  const [before, after] = [PACES[n - 1], PACES[n]];
  if (before === undefined || after === undefined) return (before ?? after) as number;
  return (2 * before * after) / (before + after);
});
export function ageAt(since: number): number {
  let next = 1;
  while (next < LIFE.length - 1 && since > (LIFE[next] as (typeof LIFE)[number])[0]) next++;
  const [from, a] = LIFE[next - 1] as (typeof LIFE)[number];
  const [to, b] = LIFE[next] as (typeof LIFE)[number];
  const by = Math.min(1, Math.max(0, (since - from) / (to - from)));
  const [out, into] = [SLOPES[next - 1] as number, SLOPES[next] as number].map(
    (slope) => slope * (to - from),
  ) as [number, number];
  const [two, three] = [by * by, by ** 3];
  return (
    a * (2 * three - 3 * two + 1) +
    b * (3 * two - 2 * three) +
    out * (three - 2 * two + by) +
    into * (three - two)
  );
}

/** When the eye leaves the old island for the new, and has come to it, by the clock. */
export const [LEAVES, COMES] = [15.6, 19.3];
/** When the last of the old island is under and the new one's land takes its place. */
const TURNS_TO = 16.7;
/** Where the next island is born, from the last: just out past its reef. */
const NEXT: Place = { back: 16, aside: 0.9 };
/** How far the sea goes before it is the same again, in kilometres. */
export const ROUND = 40;

/** By the hour, from when the eye has come to an island until it has come to the next: how far
 * before the island it is, how far right of it the island lies, how high the eye is, and how
 * far down the stage the horizon lies. It keeps low, so the peaks stand against the sky, rises
 * after noon to look into the lagoon, and sinks again on its way over the reef to the fire: all
 * far too slowly to see. */
const ARRIVED = [7, 0, 0.42, 0.61] as const;
const STANDS = [
  [COMES - 24, ...ARRIVED],
  [-2, 7.2, 0.6, 0.42, 0.62],
  [3.5, 9.4, 1.4, 0.36, 0.65],
  [8, 11, 1.8, 0.34, 0.67],
  [12, 10.8, 1.9, 0.38, 0.66],
  [LEAVES, 10.4, 1.4, 1.3, 0.4],
  [COMES, ARRIVED[0] - NEXT.back, ARRIVED[1] - NEXT.aside, ARRIVED[2], ARRIVED[3]],
] as const;

/** From 0 to 1 at an even pace, but for a soft start and end. */
const SOFT = 0.22;
const glide = (by: number) => {
  const ends = (part: number) => (part * part) / (2 * SOFT * (1 - SOFT));
  if (by < SOFT) return ends(by);
  if (by > 1 - SOFT) return 1 - ends(1 - by);
  return (by - SOFT / 2) / (1 - SOFT);
};

/** What the islands and the eye are at, at one moment. */
export interface Moment {
  /** The land that is seen: how old it is, and where. */
  age: number;
  place: Place;
  /** The reef that is seen, which is the old island's until the eye has left it. */
  reefAge: number;
  reefPlace: Place;
  /** The island being born: how old, below 0 while it is under the sea, and where. */
  bornAge: number;
  bornPlace: Place;
  /** How high the eye is, and how far down the stage the horizon lies. */
  up: number;
  level: number;
  /** How far the eye has come over the sea, in kilometres. */
  gone: number;
  /** How much of the time it takes the eye to come to the new island has passed, 0–1. */
  way: number;
}

export function momentAt(hour: number, small: boolean): Moment {
  const since = hour < COMES ? hour : hour - 24;
  let next = 1;
  while (next < STANDS.length - 1 && since > (STANDS[next] as (typeof STANDS)[number])[0]) next++;
  const [from, ...a] = STANDS[next - 1] as (typeof STANDS)[number];
  const [to, ...b] = STANDS[next] as (typeof STANDS)[number];
  const way = Math.max(0, (since - LEAVES) / (COMES - LEAVES));
  // Between the islands no stretch of the way is faster than it must be.
  const eased = smooth(from, to, since);
  const by = way > 0 ? glide(way) : eased;
  const [back, across, high, low] = a.map((value, n) =>
    lerp(value, b[n] as number, n < 2 ? by : eased),
  ) as [number, number, number, number];
  // On a narrow stage it all stands nearer the middle, and is seen from higher.
  const beside = small ? 0.42 : 1;
  const stand = { back, aside: across * beside };
  const beyond = { back: back + NEXT.back, aside: stand.aside + NEXT.aside * beside };
  const age = ageAt(since + 24);
  const bornAge = ageAt(since > 12 ? since : since + 24);
  const turned = since > TURNS_TO;
  return {
    age: turned ? bornAge : age,
    place: turned ? beyond : stand,
    reefAge: age,
    reefPlace: stand,
    bornAge,
    bornPlace: since > 12 ? beyond : stand,
    up: small ? high * 1.35 : high,
    level: small ? low * 0.72 + 0.18 : low,
    // What the way to the next island is short of a round, the sea drifts by in the day.
    gone: ROUND - back + ((ROUND - NEXT.back) * since) / 24,
    way,
  };
}
