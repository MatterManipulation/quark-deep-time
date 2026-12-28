import type { Kind } from "./newworlds-day.ts";
import { lump } from "./newworlds-grain.ts";
import { weatherAt, windsAt } from "./newworlds-weather.ts";
import { smooth } from "./scene-noise.ts";
import type { Steps } from "./steps.ts";

/** The light of the picture being gathered: how much at each pixel, and how much times how
 * warm. */
export interface Plate {
  width: number;
  height: number;
  light: Float32Array;
  warm: Float32Array;
}

/** How many rows of a world are drawn before a breath. */
const ROWS = 6;
export interface Body {
  x: number;
  y: number;
  /** In pixels. */
  size: number;
  /** How far from round it is, how much of it is molten, and how much air it has. */
  lumpy: number;
  hot: number;
  air: number;
  /** How far a first great storm has grown in that air. */
  storm?: number;
  /** How far it has turned, in radians, and which one it is. */
  turned: number;
  seed: number;
  /** How warm the light it gives back is. */
  hue: number;
  /** How much of it is seen, 0 to 1. */
  there: number;
  /** How far the star is on our side of it, -1 to 1: how much of its day we see. */
  day: number;
  /** Whether it is all gas. */
  banded?: boolean;
  /** When it is seen: its clouds drift, and what is molten churns. */
  tick?: number;
}
/** How long molten rock takes to churn once round, in ticks. */
const CHURNS = 19000;

/** Draws a solid world lit by the star at `star`, which is farther off than it: what faces
 * us is mostly its night. */
export function* drawBody(plate: Plate, star: { x: number; y: number }, body: Body): Steps<void> {
  const { width, height, light, warm } = plate;
  const {
    x: cx,
    y: cy,
    size,
    lumpy,
    hot,
    air,
    turned,
    seed,
    hue,
    there,
    day: ours,
    banded,
    storm = 0,
    tick = 0,
  } = body;
  if (size < 0.4 || there <= 0) return;
  const reach = size * (1.02 + 0.62 * lumpy + 0.2 * air) + 2;
  const [sx, sy] = [star.x - cx, cy - star.y];
  const far = Math.hypot(sx, sy);
  const aside = Math.sqrt(1 - ours * ours);
  const [lx, ly, lz] = [(sx / far) * aside, (sy / far) * aside, ours];
  const [ct, st] = [Math.cos(turned), Math.sin(turned)];
  const winds = windsAt(tick);
  const churned = ((tick % CHURNS) / CHURNS) * Math.PI * 2;
  const [cc, sc] = [Math.cos(churned), Math.sin(churned)];
  for (let y = Math.max(0, Math.floor(cy - reach)); y < Math.min(height, cy + reach); y++) {
    if (y % ROWS === 0) yield;
    for (let x = Math.max(0, Math.floor(cx - reach)); x < Math.min(width, cx + reach); x++) {
      const [ux, uy] = [(x + 0.5 - cx) / size, (cy - y - 0.5) / size];
      const out = Math.hypot(ux, uy);
      const at = y * width + x;
      const side =
        1 +
        lumpy *
          0.62 *
          lump(
            (ux / (out + 1e-6)) * 1.3 + seed * 3.1 + turned * 0.35,
            (uy / (out + 1e-6)) * 1.3 + seed,
            seed * 1.7,
          );
      if (out >= side) {
        if (air <= 0 || out > 1.13) continue;
        // The air beyond the edge, lit from behind, blue and thin.
        const toward = (ux * lx + uy * ly) / out;
        const glow = air * Math.exp(-(out - 1) * 34) * smooth(-0.35, 0.75, toward) * 1.5;
        light[at] = (light[at] as number) + glow;
        warm[at] = (warm[at] as number) + glow * (0.27 + 0.14 * smooth(0.5, 1, toward));
        continue;
      }
      const [nx, ny] = [ux / side, uy / side];
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      const [px, pz] = [nx * ct - nz * st, nx * st + nz * ct];
      const of = (by: number, dx = 0, dy = 0) =>
        lump(px * by + dx + seed * 7, ny * by + dy + seed * 3, pz * by + seed * 5);
      const coarse = size > 5 ? of(2.1) : 0;
      const rough = size > 9 ? of(5.3) * 0.5 + of(11) * 0.28 : 0;
      // The ground's own slopes, by how it changes a little toward the star.
      const slope = (by: number) => of(by) - of(by, lx * 0.4, ly * 0.4);
      const tip =
        size > 5
          ? (0.5 + 1.1 * lumpy) * (slope(3.1) + 0.6 * slope(8.2)) +
            (size > 30 ? lumpy * (0.75 * slope(17) + 0.6 * slope(37)) : 0)
          : 0;
      const bare = nx * lx + ny * ly + nz * lz;
      const day = smooth(-0.04 - 0.1 * air, 0.62, bare + tip * (1 - 0.8 * air) * 0.55);
      const edge = 1 - nz;
      let own = day * (0.78 + 0.2 * coarse + (0.22 + 0.3 * lumpy) * rough);
      let tone = hue + 0.05 * coarse;
      if (air > 0) {
        // Its night hides the weather.
        const [full, shade] =
          day > 0 ? weatherAt(px, ny, pz, storm, size > 60 ? 5 : 3, winds) : [0, 0];
        // Low sun lights the air itself, a little red.
        const low = smooth(0.5, 0.05, bare) * 0.12;
        own += (day * full - own) * air;
        tone += (shade + low - tone) * air;
        const rim =
          air * Math.exp(-(1 - out) * 16) * smooth(-0.3, 0.7, (nx * lx + ny * ly) / (out + 1e-6));
        tone = (own * tone + rim * 0.9 * 0.28) / (own + rim * 0.9 + 1e-6);
        own += rim * 0.9;
      }
      // What the disc sends up, a cold breath on the night side.
      const dusk = 0.035 + 0.075 * edge * edge * smooth(0.6, -0.8, ny) + 0.02 * coarse;
      let sum = own + dusk;
      let warmth = own * tone + dusk * 0.2;
      if (hot > 0) {
        const bend = of(1.7, 9) * 0.7;
        if (banded) {
          // A giant still glows with the heat of its gathering, through bands of cloud.
          const band =
            lump(3 + 0.3 * px, ny * 5.2 + bend * 0.5 + 4, 0.3 * pz) +
            0.5 * lump(px * 1.6, ny * 13 + bend, pz * 1.6);
          const melt = hot * (0.62 + 0.24 * band) * (0.16 + 0.84 * nz ** 0.8);
          sum += melt;
          warmth += melt * (0.95 - 0.2 * smooth(-0.3, 0.9, band + 0.5 * nz) * nz);
        } else {
          // Seas of molten rock show between rafts of crust, brightest where they well up.
          const deep =
            0.8 * of(2.3, bend * 1.6 + 1.5 * cc, bend + 1.5 * sc) +
            0.6 * of(4.7, bend * 2 - 3 * sc, 3 * cc) +
            0.36 * of(10, bend - 6 * cc, 6 * sc) +
            0.24 * of(21, 12 * sc, 12 * cc) +
            0.15 * of(43);
          const rises = smooth(0.05 - 0.3 * hot, 1.15 - 0.3 * hot, deep);
          const seam =
            smooth(0.07, 0, Math.abs(deep + 0.22)) * 0.22 * smooth(-0.2, 0.4, of(1.9, 5));
          const melt = hot * (0.03 + 1.7 * rises ** 1.6 + seam) * (0.55 + 0.45 * nz);
          sum += melt;
          warmth += melt * (0.99 - 0.29 * Math.min(1, rises * 1.3));
        }
      }
      const soft = Math.min(1, (side - out) * size + 0.35) * there;
      light[at] = (light[at] as number) * (1 - soft) + sum * soft;
      warm[at] = (warm[at] as number) * (1 - soft) + warmth * soft;
    }
  }
}

/** Adds a soft light. */
export function drawGlow(
  { width, height, light, warm }: Plate,
  cx: number,
  cy: number,
  size: number,
  much: number,
  hue: number,
) {
  const reach = size * 5;
  for (let y = Math.max(0, Math.floor(cy - reach)); y < Math.min(height, cy + reach); y++)
    for (let x = Math.max(0, Math.floor(cx - reach)); x < Math.min(width, cx + reach); x++) {
      const far = ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2) / (size * size);
      if (far > 25) continue;
      const gives = (much * (1 - far / 25) ** 2) / (1 + far * 1.4);
      const at = y * width + x;
      light[at] = (light[at] as number) + gives;
      warm[at] = (warm[at] as number) + gives * hue;
    }
}

/** How warm each kind of world's light is. */
export const HUES: Record<Kind, number> = { ember: 0.86, gold: 0.64, ice: 0.3, rock: 0.56 };

/** The few boulders that drift near us: where, how big against the stage, how lumpy. */
export const STREWN = [
  { x: 0.93, y: 0.95, size: 0.15, seed: 3.2, goes: 0.1 },
  { x: 0.74, y: 0.86, size: 0.028, seed: 4.6, goes: 0.35 },
  { x: 0.79, y: 0.78, size: 0.011, seed: 5.9, goes: 0.6 },
  { x: 0.67, y: 0.8, size: 0.006, seed: 7.4, goes: 0.8 },
  { x: 0.11, y: 0.66, size: 0.014, seed: 8.8, goes: 0.5 },
  { x: 0.045, y: 0.71, size: 0.005, seed: 10.1, goes: 0.9 },
] as const;
