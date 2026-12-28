import { lump } from "./newworlds-grain.ts";
import type { Plate } from "./newworlds-worlds.ts";
import { smooth } from "./scene-noise.ts";
import type { Steps } from "./steps.ts";

export interface Rock {
  x: number;
  y: number;
  /** In pixels, to its mean surface. */
  size: number;
  /** How far it is from round, 0 to 1. */
  lumpy: number;
  turned: number;
  seed: number;
  /** How far the star is on our side of it, -1 to 1. */
  day: number;
}

const ROWS = 4;
/** The most its surface can stand above its mean one. */
const HIGHEST = 0.42;
const RIMS = 0.09;
/** Bowls that others have struck in it: how many, and how deep for their width. */
const BOWLS = 9;

/** How far a boulder of this size reaches at the most, in pixels. */
export const reachOf = (size: number, lumpy: number) => size * (1 + RIMS + HIGHEST * lumpy) + 2;

/** Draws a boulder: a solid shape followed from the eye to where a sight meets it, so that
 * its edge and its slopes are the same ground. */
export function* drawRock(
  { width, height, light, warm }: Plate,
  star: { x: number; y: number },
  { x: cx, y: cy, size, lumpy, turned, seed, day: ours }: Rock,
): Steps<void> {
  if (size < 0.4) return;
  const [sx, sy] = [star.x - cx, cy - star.y];
  const far = Math.hypot(sx, sy);
  const aside = Math.sqrt(1 - ours * ours);
  const [lx, ly, lz] = [(sx / far) * aside, (sy / far) * aside, ours];
  const [ct, st] = [Math.cos(turned), Math.sin(turned)];
  const bowls = Array.from({ length: BOWLS }, (_, k) => {
    const [a, b] = [lump(seed * 9 + k * 1.7, 3, 7) * 5, lump(seed * 5 + k * 2.3, 11, 5) * 1.3];
    const flat = Math.sqrt(Math.max(0, 1 - Math.min(1, b * b)));
    return {
      x: Math.cos(a) * flat,
      y: Math.max(-1, Math.min(1, b)),
      z: Math.sin(a) * flat,
      wide: 0.16 + 0.34 * Math.abs(lump(k * 3.1 + seed, 17, 9)),
    };
  });
  /** How high the ground is, as a share of its size, toward a place about it. */
  const ground = (x: number, y: number, z: number, finely: number) => {
    const by = 1 / Math.sqrt(x * x + y * y + z * z);
    const px = (x * ct - z * st) * by;
    const py = y * by;
    const pz = (x * st + z * ct) * by;
    // Longer one way than the others, and broken off flat here and there.
    let high =
      0.13 * px * px - 0.12 * pz * pz + 0.4 * lump(px * 1.1 + seed, py * 1.1 + seed * 3, pz * 1.1);
    high += 0.15 * lump(px * 2.6 + seed * 5, py * 2.6, pz * 2.6 + 9);
    // Its great lumps sink into a ball as it gains weight; the scars on it last longer.
    let scars = 0;
    for (const bowl of bowls) {
      const ox = px - bowl.x;
      const oy = py - bowl.y;
      const oz = pz - bowl.z;
      const far2 = (ox * ox + oy * oy + oz * oz) / (bowl.wide * bowl.wide);
      if (far2 > 2.2) continue;
      const off = Math.sqrt(far2);
      scars +=
        bowl.wide *
        (off < 1 ? 0.32 * (off * off - 0.8) : 0.06 * Math.exp(-(((off - 1) / 0.2) ** 2)));
    }
    if (finely > 0)
      scars +=
        0.045 * lump(px * 6 + seed, py * 6 + 5, pz * 6) +
        0.017 * lump(px * 13, py * 13 + seed, pz * 13 + 3);
    if (finely > 1)
      scars +=
        0.007 * lump(px * 27 + 7, py * 27, pz * 27) + 0.0028 * lump(px * 55, py * 55 + 7, pz * 55);
    return 1 + Math.min(HIGHEST, high) * lumpy + scars * Math.max(0.5, lumpy);
  };
  const finely = size > 26 ? 2 : size > 7 ? 1 : 0;
  const reach = reachOf(size, lumpy);
  for (let y = Math.max(0, Math.floor(cy - reach)); y < Math.min(height, cy + reach); y++) {
    if (y % ROWS === 0) yield;
    for (let x = Math.max(0, Math.floor(cx - reach)); x < Math.min(width, cx + reach); x++) {
      const [ux, uy] = [(x + 0.5 - cx) / size, (cy - y - 0.5) / size];
      const most = (1 + RIMS + HIGHEST * lumpy) ** 2 - ux * ux - uy * uy;
      if (most <= 0) continue;
      let z = Math.sqrt(most);
      let least = 9;
      let nearest = z;
      let met = false;
      for (let step = 0; step < 70 && z > -0.9; step++) {
        const gap = Math.sqrt(ux * ux + uy * uy + z * z) - ground(ux, uy, z, 0);
        if (gap < least) [least, nearest] = [gap, z];
        if (gap < 0.006) {
          met = true;
          break;
        }
        z -= Math.max(0.006, gap * 0.62);
      }
      const soft = met ? 1 : Math.max(0, 1 - least * size * 1.2);
      if (soft <= 0) continue;
      if (!met) z = nearest;
      const by = Math.max(0.012, 1.1 / size);
      const at0 = Math.sqrt(ux * ux + uy * uy + z * z) - ground(ux, uy, z, finely);
      const slope = (dx: number, dy: number, dz: number) =>
        Math.sqrt((ux + dx) ** 2 + (uy + dy) ** 2 + (z + dz) ** 2) -
        ground(ux + dx, uy + dy, z + dz, finely) -
        at0;
      let [nx, ny, nz] = [slope(by, 0, 0), slope(0, by, 0), slope(0, 0, by)];
      const long = 1 / Math.max(1e-6, Math.hypot(nx, ny, nz));
      [nx, ny, nz] = [nx * long, ny * long, nz * long];
      const bare = nx * lx + ny * ly + nz * lz;
      const mottled = 1 + 0.22 * lump(ux * 5 + seed, uy * 5, z * 5 + turned) * lumpy;
      const sun = smooth(-0.02, 0.75, bare) * 0.98 * mottled;
      // Its night is lit by the disc: from below by the cold sea, and from behind by the
      // bright wall round the star, which only what turns toward the edge can see.
      const below = Math.max(0, 0.32 - 0.68 * ny + 0.22 * nx) ** 1.3;
      const edge = Math.max(0, 1 - Math.max(0, nz)) ** 2;
      const cold = (0.03 + 0.2 * below + 0.07 * edge) * mottled;
      const warmer = 0.09 * smooth(-0.55, 0.2, bare) * mottled;
      const at = y * width + x;
      const [sum, warmth] = [sun + cold + warmer, sun * 0.56 + cold * 0.24 + warmer * 0.6];
      light[at] = (light[at] as number) * (1 - soft) + sum * soft;
      warm[at] = (warm[at] as number) * (1 - soft) + warmth * soft;
    }
  }
}
