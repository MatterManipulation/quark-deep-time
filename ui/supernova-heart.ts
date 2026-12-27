import { smooth } from "./scene-noise.ts";
import type { Moment } from "./supernova-day.ts";
import { noise3, slope, value3 } from "./supernova-noise.ts";
import { BLUE, KINDS, type Lens, type Level, type Light, SEA } from "./supernova-sheet.ts";

/** How far the pulsar's wind fills the blast, in the blast's radii. */
const FILLS = 0.74;
/** Which way the pulsar's axis leans on the stage, in radians, and how flat the rings
 * that its wind makes round that are seen. */
const AXIS = 0.62;
const FLAT = 0.46;
/** How many ticks its wisps take to run outward by about one of their own widths. */
const RUNS = 95;
/** How far out they are seen, in shares of the whole, and how much brighter they are than the haze. */
const REACH = 0.42;
const WISPS = 1.1;
const NEARER = [Math.cos(2.2), Math.sin(2.2)] as const;

/** The blue heart of the blast, on rows `from` to `to` of the second level: the wind of the
 * pulsar, shining by its magnetism. It is a haze drawn out into fibres. */
export function shineHeart(
  from: number,
  to: number,
  { heart, blast }: Moment,
  { x: middle, y: level, turn }: Lens,
  unit: number,
  { levels }: Light,
) {
  const { wide, by, light } = levels[1] as Level;
  const size = blast * unit * FILLS;
  const [ca, sa] = [Math.cos(AXIS), Math.sin(AXIS)];
  for (let row = from; row < to; row++)
    for (let k = 0; k < wide; k++) {
      const x = (k * by - middle) / size;
      const y = (row * by - level) / size;
      if (x * x + y * y > 1.7) continue;
      noise3(x * 1.7 + turn, y * 1.7, 3.3, 150);
      let bx = x + 0.07 * (slope[0] as number);
      let by2 = y + 0.07 * (slope[1] as number);
      noise3(bx * 4.3, by2 * 4.3, 1.1, 155);
      bx += 0.03 * (slope[0] as number);
      by2 += 0.03 * (slope[1] as number);
      // Longer along the pulsar's ring than along its axis, as the Crab is.
      const u = bx * ca + by2 * sa;
      const v = by2 * ca - bx * sa;
      const far = Math.sqrt(u * u * 0.8 + v * v * 1.25);
      if (far > 1) continue;
      const cloud = value3(u * 2.1 + 0.7 * v, v * 2.3 - 0.6 * u, 0.9 * u + 0.8 * v + 1.7, 151);
      const fibres =
        value3(u * 3.6 + v * 5 + cloud, v * 9 - u * 2 + cloud, 2 * u - 4 * v, 152) +
        0.6 * value3(u * 9 + v * 11, v * 21 - u * 4 + 2 * cloud, 5 * u - 9 * v, 153);
      const haze = (1 - far) ** 1.3 * (0.75 + 0.9 * cloud + 0.42 * fibres);
      const core = Math.exp(-far * 6.5);
      const gives = heart * Math.max(0, 1.15 * haze + 0.9 * core);
      const at = (row * wide + k) * KINDS;
      const pale = Math.min(0.85, 0.32 + core);
      light[at + BLUE] = (light[at + BLUE] as number) + gives * pale;
      light[at + SEA] = (light[at + SEA] as number) + gives * (1 - pale);
    }
}

/** The wisps close round the pulsar, where its wind is held up: never quite round, and running
 * outward all the time. */
export interface Wind {
  /** The box they lie in, in pixels. */
  left: number;
  right: number;
  top: number;
  foot: number;
  /** Whether any may come by a pixel. */
  reaches(x: number, y: number): boolean;
  /** How much brighter they make a pixel in it, by a share of its light. */
  at(x: number, y: number, tick: number): number;
}

export function windOf(
  { heart, blast }: Moment,
  { x: middle, y: level }: Lens,
  unit: number,
): Wind {
  const size = blast * unit * FILLS;
  const [ca, sa] = [Math.cos(AXIS), Math.sin(AXIS)];
  const far = heart > 0.05 ? size * REACH : 0;
  const much = WISPS * smooth(0.05, 0.5, heart);
  const placeOf = (px: number, py: number): [u: number, v: number] => {
    const [x, y] = [(px - middle) / size, (py - level) / size];
    return [x * ca + y * sa, (y * ca - x * sa) / FLAT];
  };
  return {
    left: Math.floor(middle - far),
    right: Math.ceil(middle + far),
    top: Math.floor(level - far),
    foot: Math.ceil(level + far),
    reaches(px, py) {
      const [u, v] = placeOf(px, py);
      return u * u + v * v < REACH * REACH;
    },
    at(px, py, tick) {
      if (much === 0) return 0;
      const [u, v] = placeOf(px, py);
      const ring = Math.sqrt(u * u + v * v);
      if (ring > REACH || ring < 0.03) return 0;
      const [cos, sin] = [u / ring, v / ring];
      // Torn into short arcs, some farther out than others: never a ring.
      const bent = ring * (1 + 0.55 * value3(u * 5.5, v * 5.5, tick / (RUNS * 9), 156));
      const own = value3(cos * 1.7 + ring * 3, sin * 1.7, bent * 15 - tick / RUNS, 154);
      // Brighter on the side that comes toward us.
      const side = 0.6 + 0.4 * (cos * NEARER[0] + sin * NEARER[1]);
      return (
        much * smooth(0.04, 0.42, own) * smooth(REACH, 0.1, ring) * smooth(0.03, 0.08, ring) * side
      );
    },
  };
}
