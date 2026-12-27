import { smooth } from "./scene-noise.ts";
import type { Moment } from "./supernova-day.ts";
import { noise3, slope } from "./supernova-noise.ts";
import { BLUE, KINDS, type Lens, type Level, type Light, SEA } from "./supernova-sheet.ts";

/** How far the pulsar's wind fills the blast, in the blast's radii. */
const FILLS = 0.74;
/** Which way the pulsar's axis leans on the stage, in radians, and how flat the rings
 * that its wind makes round that are seen. */
const AXIS = 0.62;
const FLAT = 0.46;
/** How many ticks its wisps take to run outward by one of their own widths. */
const RUNS = 300;

/** The blue heart of the blast, on rows `from` to `to` of the second level: the wind of the
 * pulsar, shining by its magnetism. It is a haze drawn out into fibres, with wisps close
 * round the pulsar that run outward. */
export function shineHeart(
  from: number,
  to: number,
  { heart, blast }: Moment,
  tick: number,
  { x: middle, y: level, turn }: Lens,
  unit: number,
  { levels }: Light,
) {
  const { wide, by, light } = levels[1] as Level;
  const size = blast * unit * FILLS;
  const [ca, sa] = [Math.cos(AXIS), Math.sin(AXIS)];
  const run = (tick % (RUNS * 256)) / RUNS;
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
      const cloud = noise3(u * 2.1 + 0.7 * v, v * 2.3 - 0.6 * u, 0.9 * u + 0.8 * v + 1.7, 151);
      const fibres =
        noise3(u * 3.6 + v * 5 + cloud, v * 9 - u * 2 + cloud, 2 * u - 4 * v, 152) +
        0.6 * noise3(u * 9 + v * 11, v * 21 - u * 4 + 2 * cloud, 5 * u - 9 * v, 153);
      const haze = (1 - far) ** 1.3 * (0.75 + 0.9 * cloud + 0.42 * fibres);
      // Close in, wisps stand where the wind is held up, never quite round.
      const ring = Math.sqrt(u * u + (v / FLAT) ** 2);
      const lean = Math.atan2(v / FLAT, u);
      const wisps =
        smooth(
          0.05,
          0.42,
          noise3(Math.cos(lean) * 0.8 + ring * 3, Math.sin(lean) * 0.8, ring * 17 - run, 154),
        ) *
        smooth(0.42, 0.1, ring) *
        smooth(0.03, 0.08, ring) *
        (0.6 + 0.4 * Math.cos(lean - 2.2));
      const core = Math.exp(-far * 6.5);
      const gives = heart * Math.max(0, 1.15 * haze + 0.9 * core + wisps);
      const at = (row * wide + k) * KINDS;
      const pale = Math.min(0.85, 0.32 + core + 0.7 * wisps);
      light[at + BLUE] = (light[at + BLUE] as number) + gives * pale;
      light[at + SEA] = (light[at + SEA] as number) + gives * (1 - pale);
    }
}
