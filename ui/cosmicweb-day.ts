import type { Way } from "./cosmicweb-eye.ts";
import type { Shock } from "./cosmicweb-meeting.ts";
import { smooth } from "./scene-noise.ts";

/** A moment of the day: what the universe is like at an hour, and where it is seen from. */
interface Key {
  hour: number;
  /** How far ripples have grown, 1 today. */
  grown: number;
  /** Where the eye is, from the great cluster, in millions of parsecs over h. */
  from: Way;
  /** What it looks at. */
  to: Way;
  roll: number;
  zoom: number;
}
/** Where the day comes to rest: among a small group of galaxies on the great thread. */
export const HOME: Way = [0, 24.5, -14.5];
/** A place so far short of it, on the way to the great cluster. */
const before = (far: number): Way => [0, HOME[1] * (1 + far / 28.5), HOME[2] * (1 + far / 28.5)];

/** The day tells 13.8 billion years and a future, but not evenly: the first billion lasts
 * until the morning, and today comes at half past three. The two great clusters that have
 * drawn nearer all day fall through each other at five, some five billion years on, and the
 * evening hardly moves. */
const KEYS: readonly Key[] = [
  { hour: 0, grown: 0.02, from: [-50, -6, 16], to: [0, 0, 0], roll: 0.1, zoom: 0.9 },
  { hour: 3, grown: 0.105, from: [-49, -4, 15], to: [0, 0, 0], roll: 0.1, zoom: 0.9 },
  { hour: 6, grown: 0.155, from: [-46, 0, 12], to: [0, 0, 0], roll: 0.06, zoom: 0.9 },
  { hour: 8, grown: 0.24, from: [-42, 2, 9], to: [0, 0, 0], roll: 0.03, zoom: 0.9 },
  { hour: 10, grown: 0.42, from: [-37, 1, 7], to: [0, 1, -1], roll: 0, zoom: 0.9 },
  { hour: 12, grown: 0.6, from: [-29, 1, 3], to: [0, 1, -1], roll: -0.02, zoom: 0.9 },
  { hour: 14, grown: 0.82, from: [-23, 6, 0], to: [0, 1, -1], roll: -0.04, zoom: 0.9 },
  { hour: 15.5, grown: 1, from: [-16.5, 17.5, -5.5], to: [0, 0, 0], roll: -0.06, zoom: 0.92 },
  { hour: 16.3, grown: 1.095, from: [-9.5, 22.4, -8], to: [-0.7, 0, 0.5], roll: -0.06, zoom: 1 },
  { hour: 17, grown: 1.18, from: [-4.6, 25.1, -9.8], to: [-1, 0, 0.7], roll: -0.06, zoom: 1.06 },
  { hour: 17.9, grown: 1.202, from: before(2.6), to: [-0.8, 0, 0.6], roll: -0.05, zoom: 1.02 },
  { hour: 18.5, grown: 1.206, from: before(0.55), to: [-0.5, 0, 0.4], roll: -0.04, zoom: 0.96 },
  { hour: 19, grown: 1.208, from: before(0.1), to: [-0.3, 0, 0.2], roll: -0.03, zoom: 0.93 },
  { hour: 19.7, grown: 1.21, from: before(0.02), to: [0, 0, 0], roll: -0.02, zoom: 0.92 },
  { hour: 22, grown: 1.214, from: HOME, to: [0, 0, 0], roll: 0, zoom: 1 },
  { hour: 24, grown: 1.219, from: before(-0.02), to: [0, 0, 0], roll: 0.02, zoom: 1.7 },
];

/** A value that runs through the keys without a corner. */
function through(hour: number, of: (key: Key) => number): number {
  const last = KEYS.length - 1;
  let k = 1;
  while (k < last && (KEYS[k] as Key).hour < hour) k++;
  const at = (n: number) => KEYS[Math.min(last, Math.max(0, n))] as Key;
  const [a, b, c, d] = [at(k - 2), at(k - 1), at(k), at(k + 1)];
  const span = c.hour - b.hour;
  const t = (hour - b.hour) / span;
  const slope = (from: Key, to: Key) =>
    ((of(to) - of(from)) / Math.max(1e-6, to.hour - from.hour)) * span;
  const [m0, m1] = [slope(a, c), slope(b, d)];
  return (
    of(b) * (1 + 2 * t) * (1 - t) ** 2 +
    m0 * t * (1 - t) ** 2 +
    of(c) * t * t * (3 - 2 * t) +
    m1 * t * t * (t - 1)
  );
}

export interface Moment {
  grown: number;
  from: Way;
  to: Way;
  roll: number;
  zoom: number;
  /** How strongly the first light glows, 0 to 1: all there is at midnight. */
  glows: number;
  /** How far its sky has turned, in radians. */
  turned: number;
  /** How much of the fog of unlit gas is there. */
  fogs: number;
  /** How much of it the first stars have cleared, 0 to 1. */
  cleared: number;
  /** How much of their light its stars give. */
  shines: number;
  /** How much of its light its gas gives: until the first stars warm it, little. */
  gathers: number;
  /** How young the web is, 0 to 1: at first its threads hardly stand out. */
  young: number;
  /** How much brighter the picture is taken, while the web is thin. */
  lifted: number;
  /** The gas that is struck as the two clusters meet. */
  shock: Shock;
}

export function momentAt(hour: number): Moment {
  const way = (of: (key: Key) => Way): Way => [
    through(hour, (key) => of(key)[0]),
    through(hour, (key) => of(key)[1]),
    through(hour, (key) => of(key)[2]),
  ];
  // Hours from midnight, which has the same picture on either side.
  const night = hour > 12 ? hour - 24 : hour;
  const fades = 1 - smooth(21.4, 23.6, hour);
  return {
    grown: through(hour, (key) => key.grown),
    from: way((key) => key.from),
    to: way((key) => key.to),
    roll: through(hour, (key) => key.roll),
    zoom: through(hour, (key) => key.zoom),
    glows: smooth(-1.9, -0.1, night) * (1 - smooth(0.2, 4.8, night)),
    turned: night * 0.3,
    fogs: smooth(3, 5, hour) * (1 - smooth(8.4, 9.4, hour)),
    cleared: Math.max(0, (hour - 4.2) / 5) ** 2.3,
    gathers: (0.5 + 0.5 * smooth(6.5, 9, hour)) * smooth(1.2, 3.8, hour) * fades,
    young: 1 - smooth(3, 9, hour),
    lifted: 1 + 0.3 * (1 - smooth(11, 14, hour)),
    shines: smooth(1.2, 3.8, hour) * fades,
    shock: {
      // What is seen is how many times brighter it gets, so it starts from next to nothing.
      much: smooth(16.4, 17.05, hour) ** 2.5 * (1 - smooth(17.15, 19, hour)) ** 2,
      out: 0.3 + 1.7 * Math.max(0, hour - 16.6),
    },
  };
}
