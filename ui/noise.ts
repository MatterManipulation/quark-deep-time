/** Value noise that never repeats, and the layered, warped and ridged forms
 * of it that give gas its clumps and dust its filaments. Each is the same
 * every time for the same seed, and fast enough to ask per pixel. */

/** A stable 0–1 value for a lattice point. */
function lattice(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iy, 0x165667b1) ^ seed;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise, 0–1, varying over about one unit. */
export function noise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = lattice(ix, iy, seed);
  const b = lattice(ix + 1, iy, seed);
  const c = lattice(ix, iy + 1, seed);
  const d = lattice(ix + 1, iy + 1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** Noise in `octaves` layers, each twice as fine and half as strong, turned
 * a little from the last so no grid shows: 0–1, mostly near the middle. */
export function fbm(x: number, y: number, seed: number, octaves = 4): number {
  let sum = 0;
  let weight = 0;
  let amplitude = 1;
  let [u, v] = [x, y];
  for (let octave = 0; octave < octaves; octave++) {
    sum += amplitude * noise(u, v, seed + octave * 0x9e3779b1);
    weight += amplitude;
    amplitude *= 0.5;
    // Twice as fine, turned about 37°, and moved off the last lattice.
    [u, v] = [u * 1.6 - v * 1.2 + 17.3, u * 1.2 + v * 1.6 - 9.1];
  }
  return sum / weight;
}

/** `fbm` with its input pushed about by more of it: soft shapes turn into
 * wisps, curls and drawn-out clouds. `warp` is how far, in units. */
export function warped(x: number, y: number, seed: number, warp = 1.4, octaves = 4): number {
  const qx = fbm(x + 1.7, y + 9.2, seed ^ 0x5bd1e995, 3) - 0.5;
  const qy = fbm(x + 8.3, y + 2.8, seed ^ 0x1b873593, 3) - 0.5;
  return fbm(x + warp * 2 * qx, y + warp * 2 * qy, seed, octaves);
}

/** Thin bright ridges where noise crosses its middle, in a warped field:
 * filaments, 0–1, with `sharpness` thinning them. */
export function filaments(x: number, y: number, seed: number, sharpness = 3): number {
  const n = warped(x, y, seed, 1.1, 4);
  return (1 - Math.abs(2 * n - 1)) ** sharpness;
}

/** 0 below `from`, 1 above `to`, smooth between. */
export function smooth(from: number, to: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

/** A stable 0–1 hash of two integers and a seed, for scattering stars. */
export const scatter = lattice;
