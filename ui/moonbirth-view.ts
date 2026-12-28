import type { Moment } from "./moonbirth-story.ts";
import { smooth } from "./scene-noise.ts";

export type Vector = readonly [number, number, number];
/** Three rows of three: a turn from one way of looking to another. */
export type Turn = readonly [Vector, Vector, Vector];

export const clamp = (value: number) => Math.max(0, Math.min(1, value));
export const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vector, b: Vector): Vector => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit = (a: Vector): Vector => {
  const far = Math.hypot(...a);
  return [a[0] / far, a[1] / far, a[2] / far];
};
export const turned = (m: Turn, v: Vector): Vector => [dot(m[0], v), dot(m[1], v), dot(m[2], v)];
/** `m` after `n`. */
export const after = (m: Turn, n: Turn): Turn => {
  const column = (k: number): Vector => [n[0][k] as number, n[1][k] as number, n[2][k] as number];
  const row = (r: Vector): Vector => [dot(r, column(0)), dot(r, column(1)), dot(r, column(2))];
  return [row(m[0]), row(m[1]), row(m[2])];
};
export const back = (m: Turn): Turn => [
  [m[0][0], m[1][0], m[2][0]],
  [m[0][1], m[1][1], m[2][1]],
  [m[0][2], m[1][2], m[2][2]],
];

/** The angle of a direction as a share of a turn, near enough for a texture. */
export function angle(x: number, y: number): number {
  const a = Math.abs(x);
  const b = Math.abs(y);
  const t = Math.min(a, b) / (Math.max(a, b) + 1e-9);
  const s = t * t;
  const eighth = (((-0.0464964749 * s + 0.15931422) * s - 0.327622764) * s * t + t) / (2 * Math.PI);
  const quarter = b > a ? 0.25 - eighth : eighth;
  const half = x < 0 ? 0.5 - quarter : quarter;
  return y < 0 ? 1 - half : half;
}

/** How the eye sees: a place in space, the Earth's middle at 0 and the disc's pole along the
 * third axis, is turned by `turn` and moved by `earth`, and then lies right, up and away. */
export interface View {
  width: number;
  height: number;
  /** Pixels a radian. */
  lens: number;
  turn: Turn;
  earth: Vector;
}

/** Looks at the Earth as a moment has it. */
export function viewOf(width: number, height: number, small: boolean, moment: Moment): View {
  const { hour, size, across, down, far, above, tilt } = moment;
  // On a tall stage the eye goes a little farther round, or the Moon would stand past its edge.
  const round = moment.round - (small ? 0.24 * smooth(11.5, 13, hour) * smooth(24, 18, hour) : 0);
  const away: Vector = [
    Math.cos(round) * Math.cos(above),
    Math.sin(round) * Math.cos(above),
    -Math.sin(above),
  ];
  const right0 = unit(cross(away, [0, 0, 1]));
  const up0 = cross(right0, away);
  const [c, s] = [Math.cos(tilt), Math.sin(tilt)];
  const lean = (a: number, b: number): Vector => [
    a * right0[0] + b * up0[0],
    a * right0[1] + b * up0[1],
    a * right0[2] + b * up0[2],
  ];
  // On a tall stage it steps back too, or what comes would be past the edge until it strikes.
  const back = small ? smooth(6.4, 8.2, hour) * smooth(10.3, 9.3, hour) : 0;
  const span = small ? width * 1.28 * (1 - 0.2 * back) : Math.min(height, width * 0.8);
  const lens = size * span * Math.sqrt(far * far - 1);
  const [x, y] = [
    (across - 0.11 * back - 0.5) * width,
    (0.5 - (small ? 0.5 + (down - 0.5) * 0.8 : down)) * height,
  ];
  return {
    width,
    height,
    lens,
    turn: [lean(c, s), lean(-s, c), away],
    earth: [(x / lens) * far, (y / lens) * far, far],
  };
}
