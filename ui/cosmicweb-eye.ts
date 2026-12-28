import { GRID, SIZE } from "./cosmicweb-gravity.ts";
import { smooth } from "./scene-noise.ts";

export type Way = readonly [x: number, y: number, z: number];

/** Where the picture is seen from, and which way. */
export interface Eye {
  place: Way;
  right: Way;
  up: Way;
  ahead: Way;
  /** How many pixels something as wide as it is far takes. */
  focal: number;
  /** The middle of the picture. */
  middle: readonly [number, number];
  near: number;
  far: number;
  /** How far off what it looks at is. */
  long: number;
  /** How near a depth is to that of what the eye looks at, 0 to 1. */
  keen(depth: number): number;
  /** How much of its light comes through from so far. Thin gas about the eye is left out, but
   * not a thread so dense, from 0 to 1. */
  dims(depth: number, dense: number): number;
  /** The copies of the cube that are in sight: it comes round for ever. */
  copies: readonly Way[];
}

/** How brightly what passes close by shines, beside what is looked at. */
const NEAR = 3.2;
/** How far outside the picture something may lie and still reach into it. */
export const ROOM = (2.5 * SIZE) / GRID;

export const dot = (a: Way, b: Way) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = ([a, b, c]: Way, [d, e, f]: Way): Way => [
  b * f - c * e,
  c * d - a * f,
  a * e - b * d,
];
const unit = (way: Way): Way => {
  const long = Math.hypot(...way);
  return way.map((part) => part / long) as unknown as Way;
};

/** An eye at `place` looking at `to`, leaning `roll` radians. */
export function eyeOf(
  place: Way,
  to: Way,
  roll: number,
  width: number,
  height: number,
  zoom: number,
): Eye {
  const long = Math.hypot(to[0] - place[0], to[1] - place[1], to[2] - place[2]);
  const ahead = unit([to[0] - place[0], to[1] - place[1], to[2] - place[2]]);
  const side = unit(cross(ahead, [0, 0, 1]));
  const over = cross(side, ahead);
  const [c, s] = [Math.cos(roll), Math.sin(roll)];
  const right = side.map((part, k) => part * c + (over[k] as number) * s) as unknown as Way;
  const up = over.map((part, k) => part * c - (side[k] as number) * s) as unknown as Way;
  const focal = zoom * Math.sqrt(width * height);
  const far = 105;
  const reach = [-1, 0, 1, 2, -2];
  const middle = [width / 2, height / 2] as const;
  const copies = reach
    .flatMap((x) => reach.flatMap((y) => reach.map((z) => [x * SIZE, y * SIZE, z * SIZE] as Way)))
    .filter((at) => {
      // Whether any of the cube is in sight: before the eye, not too far, and within each
      // side of the picture, with room for what is wide.
      const [wide, high] = [middle[0] / focal, middle[1] / focal];
      const within = (way: Way, room: number) =>
        dot(at, way) + (SIZE / 2) * way.reduce((sum, part) => sum + Math.abs(part), 0) > -room;
      const inward = (way: Way, much: number, side: number) =>
        ahead.map((part, k) => part * much + (way[k] as number) * side) as unknown as Way;
      return (
        within(ahead, 0) &&
        within(ahead.map((part) => -part) as unknown as Way, far) &&
        [1, -1].every(
          (side) => within(inward(right, wide, side), ROOM) && within(inward(up, high, side), ROOM),
        )
      );
    });
  const keen = (depth: number) => Math.exp(-(((depth - long) / 15) ** 2));
  return {
    place,
    right,
    up,
    ahead,
    focal,
    middle,
    near: 1.5,
    far,
    long,
    copies,
    keen,
    dims: (depth, dense) => {
      const close = dense * smooth(1.6, 4, depth) * (1 - smooth(10, 16, depth));
      const rest = smooth(4, 19, depth) * (0.12 + 0.88 * keen(depth));
      return Math.exp(-depth / 45) * Math.min(1, (far - depth) / 25) * Math.max(close * NEAR, rest);
    },
  };
}
