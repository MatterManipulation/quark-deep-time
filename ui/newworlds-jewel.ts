import { lump } from "./newworlds-grain.ts";
import type { Plate } from "./newworlds-worlds.ts";
import { smooth } from "./scene-noise.ts";
import { keep, type Steps } from "./steps.ts";

/** A giant still gathering, and the small disc round it in which moons form. */
export interface Jewel {
  x: number;
  y: number;
  /** How far its disc reaches, in pixels, and how big the giant is against that. */
  size: number;
  giant: number;
  /** How far we look down on it, as the sine of the angle, and how it leans on the stage. */
  tilt: number;
  roll: number;
  /** Which way the star is: right, up on the stage and away from us. */
  star: readonly [number, number, number];
  much: number;
  /** How far the disc and its moon have gone round, in radians. */
  turned: number;
}

/** How far the lane of its moon is out, how wide it is, and where the disc begins and, but
 * for a torn edge, ends. */
const LANE = { out: 0.6, wide: 0.075 } as const;
const BEGINS = 0.2;
const ENDS = 1.02;
/** How thick it is for its distance out, and how much of what is behind it hides. */
const THICK = 0.06;
const HIDES = 2.6;
/** A sight gathers its light from this many places on its way through. */
const LAYERS = 10;
const ROWS = 3;

/** Its billows, by how far out and how far round: how high they stand and how much dust is
 * in them. They turn with it, so one map of them does. */
const RINGS = 112;
const TURNS = 384;
const REACH = 1.35;
function* billowsOf(grain: number): Steps<Float32Array> {
  const map = new Float32Array((RINGS + 2) * (TURNS + 1) * 2);
  for (let ring = 0; ring < RINGS + 2; ring++) {
    if (ring % 4 === 0) yield;
    const out = Math.max(0.02, (ring / RINGS) * REACH);
    for (let t = 0; t <= TURNS; t++) {
      const turn = (t / TURNS) * Math.PI * 2;
      const wound = turn - 3.4 * Math.log(out);
      const of = (rings: number, rounds: number, seed: number) =>
        lump(out * rings + seed, Math.cos(wound) * rounds + 40, Math.sin(wound) * rounds + 40);
      const broad = of(6, 1.7, 0);
      // Drawn out along its turning, as the great disc's are: lanes, then billows on them.
      const lanes =
        0.55 * of(12, 2.6, 5) +
        grain * (0.5 * of(17, 9, 9) + 0.4 * of(22, 17, 3)) * smooth(1.2, 0.5, out);
      const torn =
        0.13 * lump(Math.cos(turn) * 2 + 9, Math.sin(turn) * 2 + 9, 3) + 0.08 * of(8, 4, 2);
      const lane = Math.exp(-(((out + 0.5 * torn - LANE.out) / LANE.wide) ** 2));
      const arms = Math.cos(2 * wound + 1.3 * broad);
      const there =
        smooth(BEGINS * 0.85, BEGINS * 1.25, out + 0.2 * torn) *
        smooth(ENDS + 0.24, ENDS - 0.36, out + 1.4 * torn - 0.09 * arms) *
        (1 - 0.8 * lane);
      const at = (ring * (TURNS + 1) + t) * 2;
      map[at] = Math.max(0.1, 0.55 + 0.22 * broad + 0.42 * lanes + 0.12 * arms);
      map[at + 1] = there * Math.exp(2 * lanes + 0.6 * broad);
    }
  }
  return map;
}
/** A small one has no room for grain, which would only be dashes. */
const BILLOWS = { large: keep(() => billowsOf(1)), small: keep(() => billowsOf(0.2)) } as const;
const SMALL = 32;
/** What the map holds at a place, laid in `into`. */
const read = (map: Float32Array, out: number, turn: number, into: [number, number]) => {
  const ring = Math.min(RINGS, (out / REACH) * RINGS);
  const round = turn / (Math.PI * 2);
  const t = (round - Math.floor(round)) * TURNS;
  const [ri, ti] = [Math.floor(ring), Math.min(TURNS - 1, Math.floor(t))];
  const [fr, ft] = [ring - ri, t - ti];
  const at = (ri * (TURNS + 1) + ti) * 2;
  const next = at + (TURNS + 1) * 2;
  for (const what of [0, 1] as const) {
    const a = (map[at + what] as number) * (1 - ft) + (map[at + 2 + what] as number) * ft;
    const b = (map[next + what] as number) * (1 - ft) + (map[next + 2 + what] as number) * ft;
    into[what] = a * (1 - fr) + b * fr;
  }
};

/** Draws the disc, the part behind the giant or the part before it. */
export function* drawJewel(plate: Plate, jewel: Jewel, before: boolean): Steps<void> {
  const { width, height, light, warm } = plate;
  const { x: cx, y: cy, size, giant, tilt, roll, star, much, turned } = jewel;
  if (much <= 0.01) return;
  const map = yield* (size < SMALL ? BILLOWS.small : BILLOWS.large).steps();
  const flat = Math.sqrt(1 - tilt * tilt);
  const [c, s] = [Math.cos(roll), Math.sin(roll)];
  // The star's way in the disc's own space: along it, into the stage, and up from it.
  const right = star[0] * c + star[1] * s;
  const up = star[1] * c - star[0] * s;
  const [lx, ly] = [right, up * tilt + star[2] * flat];
  const lies = Math.hypot(lx, ly) + 1e-6;
  const [sx, sy] = [lx / lies, ly / lies];
  const falls = tilt / flat;
  const wide = size * REACH;
  const tall = wide * (tilt + 0.3);
  const here: [number, number] = [0, 0];
  const beyond: [number, number] = [0, 0];
  for (let y = Math.max(0, Math.floor(cy - tall)); y < Math.min(height, cy + tall); y++) {
    if (y % ROWS === 0) yield;
    for (let x = Math.max(0, Math.floor(cx - wide)); x < Math.min(width, cx + wide); x++) {
      const [px, py] = [(x + 0.5 - cx) / size, (cy - y - 0.5) / size];
      const u = px * c + py * s;
      // Where the sight meets the disc's middle: it comes from before it and above.
      const middle = (py * c - px * s) / tilt;
      if (middle < 0 !== before) continue;
      const far = Math.hypot(u, middle);
      if (far > REACH + 0.2) continue;
      let [gives, warmth, left] = [0, 0, 1];
      const deep = THICK * Math.min(1.1, far + 0.1) * 1.5;
      const long = (HIDES * 2) / LAYERS;
      // Neighbours start at other depths, or the layers would show as grooves.
      const jitter = (x & 1) * 0.5 + ((x + y) & 1) * 0.25 + 0.125;
      for (let layer = 0; layer < LAYERS; layer++) {
        const high = deep * (1 - (2 * (layer + jitter)) / LAYERS);
        const w = middle - high / falls;
        const out = Math.sqrt(u * u + w * w);
        if (out >= REACH || out < BEGINS * 0.7) continue;
        const turn = Math.atan2(w, u) - turned;
        read(map, out, turn, here);
        const share = high / (THICK * out * here[0] + 1e-6);
        const dense = here[1] * Math.exp(-share * share * 1.1);
        if (dense < 0.01) continue;
        // How its ground rises toward the star.
        const [u2, w2] = [u + sx * 0.035, w + sy * 0.035];
        read(map, Math.sqrt(u2 * u2 + w2 * w2), Math.atan2(w2, u2) - turned, beyond);
        const faces = smooth(-0.4, 0.4, here[0] - beyond[0]);
        // The star grazes its top; behind the giant lies a shadow, straight and long.
        const along = u * sx + w * sy;
        const beside = Math.abs(u * sy - w * sx);
        const shade = along < 0 ? smooth(giant * 0.6, giant * 1.5, beside) : 1;
        const side = 0.5 + 0.6 * smooth(-0.8, 0.8, along / (out + 0.01));
        const top = smooth(-1, 1.1, share);
        // It is thickest and brightest close in, and dim and cool where it ends.
        const inner = Math.exp(-(out - BEGINS) * 3.4);
        const sun = (0.23 + 1.35 * inner) * top * shade * side * (0.2 + 1.3 * faces);
        const ember = 0.75 * Math.exp(-(out - BEGINS) * 6) * (0.35 + 0.65 * shade);
        const cold = 0.05 + 0.05 * top;
        const own = left * (1 - Math.exp(-dense * long));
        gives += own * (sun + ember + cold);
        warmth += own * (sun * (0.25 + 0.42 * Math.sqrt(inner)) + ember * 0.8 + cold * 0.2);
        left *= Math.exp(-dense * long);
        if (left < 0.02) break;
      }
      if (left > 0.995) continue;
      const at = y * width + x;
      const [was, wasWarm] = [light[at] as number, warm[at] as number];
      light[at] = was + (was * left + gives - was) * much;
      warm[at] = wasWarm + (wasWarm * left + warmth - wasWarm) * much;
    }
  }
}

/** Where its moon is on the stage, in pixels from the giant, and whether it is before it. */
export function moonOf({ size, tilt, roll, turned }: Jewel) {
  const at = turned * 0.6 + 0.6;
  const [u, w] = [LANE.out * Math.cos(at), LANE.out * Math.sin(at)];
  const v = w * tilt;
  const [c, s] = [Math.cos(roll), Math.sin(roll)];
  return { x: (u * c - v * s) * size, y: -(u * s + v * c) * size, before: w < 0 };
}
