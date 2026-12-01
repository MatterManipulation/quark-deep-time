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

/** Value noise that repeats every `period` units in x and y. */
export function tileNoise(x: number, y: number, seed: number, period: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const wrap = (n: number) => ((n % period) + period) % period;
  const [x0, x1, y0, y1] = [wrap(ix), wrap(ix + 1), wrap(iy), wrap(iy + 1)];
  const a = scatter(x0, y0, seed);
  const b = scatter(x1, y0, seed);
  const c = scatter(x0, y1, seed);
  const d = scatter(x1, y1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** A square table of layered noise that tiles, `size` cells across, its
 * coarsest layer `period` lattice cells across: drawn once, then read for a
 * pixel with `tiled` at any scale, far cheaper than the noise itself. */
export function noiseTable(
  size: number,
  period: number,
  seed: number,
  octaves = 4,
  ridged = false,
) {
  const table = new Float32Array(size * size);
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      let sum = 0;
      let weight = 0;
      let amplitude = 1;
      for (let octave = 0; octave < octaves; octave++) {
        const p = period << octave;
        const n = tileNoise((i / size) * p, (j / size) * p, seed + octave * 0x9e3779b1, p);
        sum += amplitude * (ridged ? 1 - Math.abs(2 * n - 1) : n);
        weight += amplitude;
        amplitude *= 0.5;
      }
      table[j * size + i] = sum / weight;
    }
  return { size, table };
}

/** A tiling table at (x, y), in tiles: bilinear, wrapping. */
export function tiled(t: { size: number; table: Float32Array }, x: number, y: number): number {
  const { size, table } = t;
  const fx = x * size;
  const fy = y * size;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const tx = fx - ix;
  const ty = fy - iy;
  const x0 = ((ix % size) + size) % size;
  const y0 = ((iy % size) + size) % size;
  const x1 = x0 + 1 === size ? 0 : x0 + 1;
  const y1 = y0 + 1 === size ? 0 : y0 + 1;
  const a = table[y0 * size + x0] as number;
  const b = table[y0 * size + x1] as number;
  const c = table[y1 * size + x0] as number;
  const d = table[y1 * size + x1] as number;
  return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
}
