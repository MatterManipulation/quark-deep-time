import { distance } from "./andromeda-model.ts";
import { apart, middleOf, TIDE, TRIANGULUM } from "./andromeda-tide.ts";
import { smooth } from "./noise.ts";

type Vector = readonly [number, number, number];
/** Where a galaxy lies in the picture: its middle, in half widths of the
 * stage, and how many of those a kiloparsec spans. */
export interface Place {
  x: number;
  y: number;
  scale: number;
}
export interface View {
  /** The picture's axes in the encounter's: right, up and toward us. */
  right: Vector;
  up: Vector;
  toward: Vector;
  m31: Place;
  milkyWay: Place;
  /** Half the stage's width, in kiloparsecs, at Andromeda. */
  half: number;
}

const lerp = (from: number, to: number, by: number) => from + (to - from) * by;
const RADIANS = Math.PI / 180;
/** Andromeda's bright disc, half its length, in kiloparsecs. */
export const RADIUS = 21;
/** How much of the stage's half width that spans today, and at most. */
export const [TODAY, FILLED] = [0.6, 1.32];

/** A smooth path through points, straight between them but eased. */
const path = (points: readonly (readonly [number, number])[]) => (time: number) => {
  let last = points[0] as readonly [number, number];
  if (time <= last[0]) return last[1];
  for (const point of points) {
    if (time <= point[0]) return lerp(last[1], point[1], smooth(last[0], point[0], time));
    last = point;
  }
  return last[1];
};
/** How far apart Andromeda and we are, at any time. */
export const gap = (time: number) => (time < TIDE ? distance(time) : apart(time));

/** How far we are flung out, and half the stage then, in kiloparsecs. */
const wide = path([
  [3.86, 0],
  [4.12, 1],
  [30, 1],
]);
const outside = path([
  [3.86, 30],
  [4.1, 52],
  [4.6, 68],
  [4.9, 66],
  [5.4, 44],
  [5.9, 36],
  [7, 40],
  [24, 42],
]);
/** How far round and up we have swung, in degrees, so both discs open to us,
 * and how far our own level has rolled, so the two stay across the stage. */
const round = path([
  [3.84, 0],
  [4.4, -80],
  [24, -80],
]);
const above = path([
  [3.8, 0],
  [4.25, 60],
  [5.1, 122],
  [24, 122],
]);
const roll = path([
  [4, 0],
  [4.4, 8],
  [4.6, -14],
  [4.85, -44],
  [5.1, -62],
  [5.3, -82],
  [24, -82],
]);
/** How far round the new galaxy the Sun has drifted since, in degrees, about the
 * line Triangulum fell in along: so its shells stay side on to us. */
const drift = path([
  [8, 0],
  [24, 75],
]);
/** Turns a direction by `angle` about that line. */
const turnedBy = (angle: number) => {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const [x, y, z] = TRIANGULUM.toward;
  return ([a, b, d]: Vector): Vector => {
    const along = (a * x + b * y + d * z) * (1 - c);
    return [
      a * c + (y * d - z * b) * s + x * along,
      b * c + (z * a - x * d) * s + y * along,
      d * c + (x * b - y * a) * s + z * along,
    ];
  };
};
/** Our own disc from within: how much nearer it lies. */
const near = path([
  [3.6, 3.4],
  [3.9, 2.4],
  [4.2, 1],
  [30, 1],
]);

export function viewAt(time: number): View {
  const [turn, lift, level] = [round(time) * RADIANS, above(time) * RADIANS, roll(time) * RADIANS];
  const [c, s, cb, sb] = [Math.cos(turn), Math.sin(turn), Math.cos(lift), Math.sin(lift)];
  const [cr, sr] = [Math.cos(level), Math.sin(level)];
  const level0: Vector = [c, 0, s];
  const over: Vector = [s * sb, cb, -c * sb];
  const blend = (p: number, q: number): Vector => [
    level0[0] * p + over[0] * q,
    level0[1] * p + over[1] * q,
    level0[2] * p + over[2] * q,
  ];
  const about = turnedBy(drift(time) * RADIANS);
  const [right, up] = [about(blend(cr, -sr)), about(blend(sr, cr))];
  // While it falls toward us it grows as it really would, until it fills the stage.
  const grown = (TODAY * 770) / gap(Math.min(time, 3.87));
  const across = (grown ** -5 + FILLED ** -5) ** -0.2;
  const out = wide(time);
  const half = Math.exp(lerp(Math.log(RADIUS / across), Math.log(outside(time)), out));
  const seen = (v: Vector) =>
    [
      (v[0] * right[0] + v[1] * right[1] + v[2] * right[2]) / half,
      (v[0] * up[0] + v[1] * up[1] + v[2] * up[2]) / half,
    ] as const;
  const [a, b] = [seen(middleOf("m31", time)), seen(middleOf("milkyWay", time))];
  const far = near(time);
  return {
    right,
    up,
    toward: about([-s * cb, sb, c * cb]),
    half,
    m31: { x: lerp(0, a[0], out), y: lerp(0, a[1], out), scale: 1 / half },
    milkyWay: {
      x: lerp(lerp(2.2, 0.74, smooth(3.35, 3.85, time)), b[0], out),
      y: lerp(0.1, b[1], out),
      scale: far / half,
    },
  };
}
