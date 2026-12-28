import { pixelArt } from "@matter/ui";

const next = pixelArt.seeded(0x1987a);
const CELLS = 256;
/** A shuffled list of 0 to 255, twice over. */
const SHUFFLED = (() => {
  const order = Array.from({ length: CELLS }, (_, k) => ({ k, at: next() }))
    .sort((a, b) => a.at - b.at)
    .map(({ k }) => k);
  return Uint8Array.from([...order, ...order]);
})();
/** A direction in space for each corner of the noise. */
const LEANS = (() => {
  const leans = new Float32Array(CELLS * 4);
  for (let k = 0; k < CELLS; k++) {
    const up = 1 - (2 * (k + 0.5)) / CELLS;
    const wide = Math.sqrt(1 - up * up);
    leans.set([wide * Math.cos(k * 2.399963), up, wide * Math.sin(k * 2.399963)], k * 4);
  }
  return leans;
})();

/** How fast the noise last asked for rises along x, y and z. */
export const slope = new Float64Array(3);

/** Smooth noise in space, about -0.7 to 0.7, which leaves its slope in `slope`. */
export function noise3(x: number, y: number, z: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const fx = x - xi;
  const fy = y - yi;
  const fz = z - zi;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const w = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const du = 30 * fx * fx * (fx * (fx - 2) + 1);
  const dv = 30 * fy * fy * (fy * (fy - 2) + 1);
  const dw = 30 * fz * fz * (fz * (fz - 2) + 1);
  let sum = 0;
  let gx = 0;
  let gy = 0;
  let gz = 0;
  for (let cx = 0; cx < 2; cx++) {
    const a = SHUFFLED[(xi + cx + seed * 31) & 255] as number;
    const wx = cx ? u : 1 - u;
    const dx = cx ? du : -du;
    for (let cy = 0; cy < 2; cy++) {
      const b = SHUFFLED[a + ((yi + cy) & 255)] as number;
      const wy = cy ? v : 1 - v;
      const dy = cy ? dv : -dv;
      const flat = wx * wy;
      for (let cz = 0; cz < 2; cz++) {
        const lean = (SHUFFLED[b + ((zi + cz) & 255)] as number) << 2;
        const lx = LEANS[lean] as number;
        const ly = LEANS[lean + 1] as number;
        const lz = LEANS[lean + 2] as number;
        const value = lx * (fx - cx) + ly * (fy - cy) + lz * (fz - cz);
        const wz = cz ? w : 1 - w;
        const much = flat * wz;
        sum += much * value;
        gx += much * lx + dx * wy * wz * value;
        gy += much * ly + wx * dy * wz * value;
        gz += much * lz + flat * (cz ? dw : -dw) * value;
      }
    }
  }
  slope[0] = gx;
  slope[1] = gy;
  slope[2] = gz;
  return sum;
}

const leanOf = (k: number, x: number, y: number, z: number) =>
  (LEANS[k] as number) * x + (LEANS[k + 1] as number) * y + (LEANS[k + 2] as number) * z;

/** The same noise for whoever needs no slope, in half the time. */
export function value3(x: number, y: number, z: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y) & 255;
  const zi = Math.floor(z) & 255;
  const fx = x - xi;
  const fy = y - Math.floor(y);
  const fz = z - Math.floor(z);
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const w = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = SHUFFLED[(xi + seed * 31) & 255] as number;
  const b = SHUFFLED[(xi + 1 + seed * 31) & 255] as number;
  const next = (yi + 1) & 255;
  const deep = (zi + 1) & 255;
  const aa = SHUFFLED[a + yi] as number;
  const ab = SHUFFLED[a + next] as number;
  const ba = SHUFFLED[b + yi] as number;
  const bb = SHUFFLED[b + next] as number;
  const at = (corner: number, z: number) => (SHUFFLED[corner + z] as number) << 2;
  const near =
    (leanOf(at(aa, zi), fx, fy, fz) * (1 - u) + leanOf(at(ba, zi), fx - 1, fy, fz) * u) * (1 - v) +
    (leanOf(at(ab, zi), fx, fy - 1, fz) * (1 - u) + leanOf(at(bb, zi), fx - 1, fy - 1, fz) * u) * v;
  const gz = fz - 1;
  const far =
    (leanOf(at(aa, deep), fx, fy, gz) * (1 - u) + leanOf(at(ba, deep), fx - 1, fy, gz) * u) *
      (1 - v) +
    (leanOf(at(ab, deep), fx, fy - 1, gz) * (1 - u) +
      leanOf(at(bb, deep), fx - 1, fy - 1, gz) * u) *
      v;
  return near * (1 - w) + far * w;
}

/** A turn of space for each of so many noises, three numbers a row. */
const TURNS = 32;
const TURNED = (() => {
  const all = new Float64Array(TURNS * 9);
  for (let k = 0; k < TURNS; k++) {
    // A random quaternion, evenly over all the ways space can be turned.
    const [s, a, b] = [next(), next() * Math.PI * 2, next() * Math.PI * 2];
    const [p, q] = [Math.sqrt(1 - s), Math.sqrt(s)];
    const [x, y, z, w] = [p * Math.sin(a), p * Math.cos(a), q * Math.sin(b), q * Math.cos(b)];
    all.set(
      [
        1 - 2 * (y * y + z * z),
        2 * (x * y - z * w),
        2 * (x * z + y * w),
        2 * (x * y + z * w),
        1 - 2 * (x * x + z * z),
        2 * (y * z - x * w),
        2 * (x * z - y * w),
        2 * (y * z + x * w),
        1 - 2 * (x * x + y * y),
      ],
      k * 9,
    );
  }
  return all;
})();

/** The same noise with its cells turned another way for each seed. Gas carried along its slope
 * gathers at the walls of its cells: were those level and upright, it would show. */
export function turned3(x: number, y: number, z: number, seed: number): number {
  const k = (seed % TURNS) * 9;
  const a = TURNED[k] as number;
  const b = TURNED[k + 1] as number;
  const c = TURNED[k + 2] as number;
  const d = TURNED[k + 3] as number;
  const e = TURNED[k + 4] as number;
  const f = TURNED[k + 5] as number;
  const g = TURNED[k + 6] as number;
  const h = TURNED[k + 7] as number;
  const i = TURNED[k + 8] as number;
  const value = noise3(
    a * x + b * y + c * z + 0.37 * seed,
    d * x + e * y + f * z - 0.61 * seed,
    g * x + h * y + i * z + 0.83 * seed,
    seed,
  );
  const sx = slope[0] as number;
  const sy = slope[1] as number;
  const sz = slope[2] as number;
  slope[0] = a * sx + d * sy + g * sz;
  slope[1] = b * sx + e * sy + h * sz;
  slope[2] = c * sx + f * sy + i * sz;
  return value;
}

/** `turned3` for whoever needs no slope. */
export function turnedValue3(x: number, y: number, z: number, seed: number): number {
  const k = (seed % TURNS) * 9;
  const at = (row: number) =>
    (TURNED[k + row] as number) * x +
    (TURNED[k + row + 1] as number) * y +
    (TURNED[k + row + 2] as number) * z;
  return value3(at(0) + 0.37 * seed, at(3) - 0.61 * seed, at(6) + 0.83 * seed, seed);
}
