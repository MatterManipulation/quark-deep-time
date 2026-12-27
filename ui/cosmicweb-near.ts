import { HOME } from "./cosmicweb-day.ts";
import { dot, type Eye, eyeOf, type Way } from "./cosmicweb-eye.ts";
import type { Close } from "./cosmicweb-galaxies.ts";
import type { Glow } from "./cosmicweb-glow.ts";
import { layered, noise, smooth } from "./scene-noise.ts";
import { type Kept, keep, type Steps } from "./steps.ts";

/** The shapes galaxies come in. */
export type Shape = "grand" | "barred" | "ragged" | "edge" | "round" | "torn";

/** A galaxy's light as a square plate from -1 to 1 both ways: of a disc as it lies, and of
 * the others as they look. Young stars, then old. */
export interface Plate {
  side: number;
  young: Float32Array;
  old: Float32Array;
  /** Whether it is a disc that can be seen from any side, with a round heart. */
  disc: boolean;
}
/** Plates of each shape, from fine to coarse, each made once a galaxy asks for it. */
export type Plates = Record<Shape, readonly { side: number; plate: Kept<Plate> }[]>;

const TURN = 2 * Math.PI;
/** Plates of each shape, each half as fine as the one before, for smaller and farther. */
const SIDES = [224, 64, 20] as const;

/** Light of young and old stars at a place in a plate, about 0 to 1. */
type Light = (x: number, y: number) => readonly [young: number, old: number];

/** A disc whose arms trail in `arms` winding lines, opening by `opens`. */
function spiral(arms: number, opens: number, tidy: number, bar: number, seed: number): Light {
  return (x, y) => {
    const r = Math.hypot(x, y);
    if (r >= 1) return [0, 0];
    const wander = (layered(x * 3 + 9, y * 3 + 9, 256, 3, seed) - 0.5) * (1.55 - tidy) * 4;
    const wound = Math.log(Math.max(r, 0.02) / 0.1) / opens;
    const phase = arms * (Math.atan2(y, x) + wound) + wander;
    const off = phase - TURN * Math.round(phase / TURN);
    const clumps = layered(x * 11 + 40, y * 11 + 40, 256, 3, seed + 5);
    const wide = (0.62 + 0.9 * (1 - tidy)) * (0.7 + 0.7 * r);
    // Arms fork into spurs further out, and no stretch of one is as bright as the next.
    const uneven = 0.45 + 1.1 * layered(x * 4 + 20, y * 4 + 20, 256, 2, seed + 13);
    const spur =
      Math.max(0, Math.sin(phase * 1.5 + 4 * r + wander)) ** 2 * clumps * smooth(0.25, 0.55, r);
    const arm = Math.exp(-((off / wide) ** 2)) * uneven + 0.4 * spur * uneven;
    // Dust gathers along the inner edge of an arm, in shreds.
    const shreds = layered(x * 15 + 80, y * 15 + 80, 256, 3, seed + 9);
    const lane = Math.exp(-(((off + 0.95) / 0.42) ** 2)) * smooth(0.3, 0.62, shreds);
    const dust = 1 - 0.8 * lane * smooth(0.06, 0.2, r) * (1 - smooth(0.6, 0.95, r));
    const fades = 1 - smooth(0.62, 1, r + 0.22 * (clumps - 0.5));
    const knots = smooth(0.56, 0.8, noise(x * 26 + 100, y * 26 + 100, 256, seed + 3));
    // Between the arms the disc still glows, with stars that have drifted out of them.
    const veil = 0.3 + 0.5 * clumps;
    const young =
      (arm * (0.4 + 1.6 * clumps ** 2 + 2.4 * knots * clumps) + 0.46 * veil) *
      1.9 *
      Math.exp(-r * 2.1) *
      smooth(0.06 + bar * 0.3, 0.3 + bar * 0.4, r) *
      fades;
    const along = bar > 0 ? Math.exp(-((x / (bar * 0.9)) ** 4) - (y / 0.07) ** 2) * 0.75 : 0;
    const old = (0.95 * Math.exp(-r * 4.2) * (0.7 + 0.5 * arm) + along) * fades;
    return [young * dust * 0.68, old * dust * 0.85];
  };
}

const LIGHTS: Record<Shape, Light> = {
  grand: spiral(2, 0.32, 0.95, 0, 11),
  barred: spiral(2, 0.36, 0.8, 0.36, 23),
  ragged: spiral(4, 0.42, 0.35, 0, 37),
  /** A disc seen from its side, thin, with its dust lying across it. */
  edge: (x, y) => {
    const bend = 0.012 * Math.sin(x * 5);
    const h = Math.abs(y - bend);
    const long = Math.exp(-Math.abs(x) * 3) * (1 - smooth(0.7, 1, Math.abs(x)));
    const shreds = layered(x * 14 + 30, y * 40 + 30, 256, 3, 51);
    const lane =
      Math.exp(-((h / (0.022 + 0.02 * shreds)) ** 2)) * (1 - smooth(0.5, 0.8, Math.abs(x)));
    const heart = 0.95 * Math.exp(-Math.hypot(x, (y - bend) * 1.5) / 0.085);
    const dust = 1 - 0.82 * lane * smooth(0.25, 0.5, shreds + 0.15);
    return [
      1.5 * long * Math.exp(-h / 0.035) * smooth(0.12, 0.35, Math.abs(x)) * dust,
      (1.1 * long * Math.exp(-h / 0.05) + 1.3 * heart) * dust,
    ];
  },
  /** Old stars and nothing else, thinning out without an edge. */
  round: (x, y) => {
    const r = Math.hypot(x, y / 0.78);
    return [0, 1.5 * Math.exp(-5.2 * r ** 0.55) * 1.6 * (1 - smooth(0.6, 1, r))];
  },
  /** A small one, pulled out of shape, its newborn stars in patches. */
  torn: (x, y) => {
    const r = Math.hypot(x * 1.2, y * 1.9);
    const patches = layered(x * 5 + 60, y * 5 + 60, 256, 4, 71);
    const along = Math.exp(-((x / 0.42) ** 2) - ((y + 0.08) / 0.12) ** 2);
    const fades = 1 - smooth(0.35, 0.95, r + 0.7 * (0.5 - patches));
    return [
      fades * Math.exp(-r * 1.6) * (0.2 + 2.4 * smooth(0.45, 0.8, patches)),
      fades * (0.4 * along + 0.16 * Math.exp(-r * 3)),
    ];
  },
};

function* plateOf(shape: Shape, side: number): Steps<Plate> {
  const light = LIGHTS[shape];
  const young = new Float32Array(side * side);
  const old = new Float32Array(side * side);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const [a, b] = light(((x + 0.5) / side) * 2 - 1, ((y + 0.5) / side) * 2 - 1);
      young[y * side + x] = a;
      old[y * side + x] = b;
    }
    if (y % 6 === 0) yield;
  }
  return { side, young, old, disc: ["grand", "barred", "ragged"].includes(shape) };
}
export const platesOf = () =>
  Object.fromEntries(
    Object.keys(LIGHTS).map((shape) => [
      shape,
      SIDES.map((side) => ({ side, plate: keep(() => plateOf(shape as Shape, side)) })),
    ]),
  ) as unknown as Plates;

/** The plate of a shape that is fine enough for a galaxy so large. */
const fitting = (plates: Plates, shape: Shape, radius: number): Steps<Plate> =>
  (
    plates[shape].find(({ side }) => side < radius * 3) ??
    (plates[shape].at(-1) as Plates[Shape][number])
  ).plate.steps();
/** How a galaxy is turned: which way its long side points, and how far it is tilted from
 * lying flat before the eye, in radians. */
export interface Pose {
  roll: number;
  tilt: number;
}

/** Draws a galaxy `radius` pixels in size about (`x`, `y`) among the stars of a picture
 * `width` across. */
function drawGalaxy(
  { side, young, old, disc }: Plate,
  { roll, tilt }: Pose,
  x: number,
  y: number,
  radius: number,
  { light, warm }: Glow,
  width: number,
  much = 1,
) {
  const height = light.length / width;
  const flat = disc ? Math.max(0.12, Math.cos(tilt)) : 1;
  const [cos, sin] = [Math.cos(roll), Math.sin(roll)];
  const from = Math.max(0, Math.floor(y - radius));
  const to = Math.min(height - 1, Math.ceil(y + radius));
  const left = Math.max(0, Math.floor(x - radius));
  const right = Math.min(width - 1, Math.ceil(x + radius));
  // A tilted disc is seen through more of itself.
  const deep = 1 / Math.sqrt(flat);
  for (let j = from; j <= to; j++)
    for (let i = left; i <= right; i++) {
      const dx = (i + 0.5 - x) / radius;
      const dy = (j + 0.5 - y) / radius;
      const along = dx * cos + dy * sin;
      const over = dy * cos - dx * sin;
      const px = (along + 1) * 0.5 * side - 0.5;
      const py = (over / flat + 1) * 0.5 * side - 0.5;
      let fresh = 0;
      let aged = 0;
      if (px >= 0 && py >= 0 && px < side - 1 && py < side - 1) {
        const x0 = Math.floor(px);
        const y0 = Math.floor(py);
        const [u, v] = [px - x0, py - y0];
        const at = y0 * side + x0;
        const mixed = (of: Float32Array) =>
          ((of[at] as number) * (1 - u) + (of[at + 1] as number) * u) * (1 - v) +
          ((of[at + side] as number) * (1 - u) + (of[at + side + 1] as number) * u) * v;
        fresh = mixed(young) * deep;
        aged = mixed(old) * deep;
      }
      // Its heart is a ball, so it stays round, dimmed where the near half's dust crosses it.
      if (disc) {
        const ball = Math.hypot(along, over / Math.max(flat, 0.7));
        aged +=
          1.25 * Math.exp(-ball / 0.055) * (over > 0 ? 1 - 0.45 * tilt * smooth(0, 0.05, over) : 1);
      }
      fresh *= much;
      aged *= much;
      const all = fresh + aged;
      if (all < 0.004) continue;
      const o = j * width + i;
      light[o] = (light[o] as number) + all;
      warm[o] = (warm[o] as number) + aged;
    }
}

/** A galaxy of the small group the day comes to rest among: where it stands from there, to
 * the right, up and ahead, and its radius, in millions of parsecs over h. */
interface Neighbour extends Pose {
  shape: Shape;
  at: readonly [number, number, number];
  radius: number;
}
/** A group like our own, as far apart and as large as ours are: two great spirals, a lesser
 * one, and small ones about them. */
const NEIGHBOURS: readonly Neighbour[] = [
  { shape: "grand", at: [0.05, -0.034, 0.142], radius: 0.026, roll: -0.5, tilt: 0.95 },
  { shape: "torn", at: [0.018, -0.052, 0.15], radius: 0.0052, roll: 0.7, tilt: 0 },
  { shape: "torn", at: [0.03, -0.066, 0.17], radius: 0.0032, roll: 2.1, tilt: 0 },
  { shape: "barred", at: [-0.112, 0.06, 0.28], radius: 0.032, roll: 0.62, tilt: 1.22 },
  { shape: "ragged", at: [-0.082, 0.128, 0.37], radius: 0.0125, roll: 1.3, tilt: 0.7 },
  { shape: "round", at: [-0.128, 0.047, 0.335], radius: 0.0042, roll: 0.3, tilt: 0 },
  { shape: "round", at: [-0.178, 0.086, 0.35], radius: 0.0026, roll: 1.1, tilt: 0 },
  { shape: "edge", at: [0.36, 0.12, 0.78], radius: 0.022, roll: -0.9, tilt: 0 },
  { shape: "round", at: [-0.42, -0.31, 0.95], radius: 0.03, roll: 0.9, tilt: 0 },
  { shape: "torn", at: [0.012, 0.024, 0.42], radius: 0.0028, roll: 0.2, tilt: 0 },
];

/** Lights the group among the stars an eye sees from `from`, a place from the great
 * cluster, on a stage of `width` × `height`. */
export function* lightNeighbours(
  plates: Plates,
  from: Way,
  leans: number,
  eye: Eye,
  stars: Glow,
  width: number,
  height: number,
): Steps<void> {
  const rest = eyeOf(HOME, [0, 0, 0], 0, width, height, 1);
  // On an upright stage they stand closer together.
  const apart = Math.min(1, (width / height) * 1.2);
  for (const { shape, at, radius, roll, tilt } of NEIGHBOURS) {
    const [across, up, ahead] = [at[0] * apart, at[1], at[2]];
    const off = HOME.map(
      (home, k) =>
        home -
        (from[k] as number) +
        across * (rest.right[k] as number) +
        up * (rest.up[k] as number) +
        ahead * (rest.ahead[k] as number),
    ) as unknown as Way;
    const depth = dot(off, eye.ahead);
    const scale = eye.focal / depth;
    if (depth < 0.02 || radius * scale < 0.7) continue;
    const x = width / 2 + dot(off, eye.right) * scale;
    const y = height / 2 - dot(off, eye.up) * scale;
    const plate = yield* fitting(plates, shape, radius * scale);
    drawGalaxy(plate, { roll: roll + leans, tilt }, x, y, radius * scale, stars, width);
    yield;
  }
}

/** Lights the galaxies of a thread that passes close by. */
export function* lightClose(
  plates: Plates,
  close: readonly Close[],
  stars: Glow,
  width: number,
): Steps<void> {
  for (const [k, { x, y, radius, turn, old, which, much }] of close.entries()) {
    const shape =
      old > 0.75 ? "round" : (["grand", "barred", "ragged", "torn"] as const)[which % 4];
    if (shape) {
      const pose = { roll: turn, tilt: 0.3 + ((which * 0.618) % 1) };
      const wide = radius * (shape === "round" ? 1.5 : 1);
      const plate = yield* fitting(plates, shape, wide);
      drawGalaxy(plate, pose, x, y, wide, stars, width, much);
    }
    if (k % 16 === 0) yield;
  }
}
