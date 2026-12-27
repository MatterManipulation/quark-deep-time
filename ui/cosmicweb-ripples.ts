import { pixelArt } from "@matter/ui";
import { COSMOS } from "./cosmicweb-growth.ts";
import type { Waves, wavesOf } from "./cosmicweb-waves.ts";
import type { Steps } from "./steps.ts";

/** How strong a ripple of wavenumber `k` left the first 380,000 years, by Eisenstein and
 * Hu's fit without its small wiggles (1998). */
function left(k: number) {
  const { matter, h } = COSMOS;
  const [om, ob] = [matter * h * h, 0.0224];
  const share = ob / om;
  const sound = (44.5 * Math.log(9.83 / om)) / Math.sqrt(1 + 10 * ob ** 0.75);
  const alpha = 1 - 0.328 * Math.log(431 * om) * share + 0.38 * Math.log(22.3 * om) * share * share;
  const shape = matter * h * (alpha + (1 - alpha) / (1 + (0.43 * k * h * sound) ** 4));
  const q = (k * (2.7255 / 2.7) ** 2) / shape;
  const l = Math.log(2 * Math.E + 1.8 * q);
  return l / (l + (14.2 + 731 / (1 + 62.5 * q)) * q * q);
}
const power = (k: number) => k ** COSMOS.tilt * left(k) ** 2;
/** What makes `power` as strong as it was measured. */
const STRENGTH = (() => {
  let sum = 0;
  const step = 0.01;
  for (let l = Math.log(1e-4); l < Math.log(50); l += step) {
    const k = Math.exp(l);
    const x = 8 * k;
    const ball = (3 * (Math.sin(x) - x * Math.cos(x))) / x ** 3;
    sum += (power(k) * ball * ball * k ** 3 * step) / (2 * Math.PI * Math.PI);
  }
  return COSMOS.sigma8 ** 2 / sum;
})();

/** What the universe began with, on a grid of `n`³ places in a cube `size` across that
 * comes round: ripples of the true strengths at random, as strong as they would be today
 * had they only grown. Ripples past `longest` and under `shortest` are left out. */
export interface Ripples {
  /** How much denser than the mean each place is. */
  dense: Float32Array;
  /** How far, and which way, each place's matter is drawn, x, y and z apart. */
  drawn: readonly [Float32Array, Float32Array, Float32Array];
}

export function* ripplesOf(
  waves: ReturnType<typeof wavesOf>,
  n: number,
  size: number,
  seed: number,
  longest = Number.POSITIVE_INFINITY,
  shortest = 0,
): Steps<Ripples> {
  const next = pixelArt.seeded(seed);
  const cells = n ** 3;
  const field = new Float32Array(cells);
  for (let i = 0; i < cells; i += 2) {
    const far = Math.sqrt(-2 * Math.log(1 - next()));
    const turn = 2 * Math.PI * next();
    field[i] = far * Math.cos(turn);
    field[i + 1] = far * Math.sin(turn);
    if (i % 32768 === 0) yield;
  }
  const white = waves.empty();
  yield* waves.toWaves(field, white);
  const unit = (2 * Math.PI) / size;
  /** The waves with each made `of(k along x, y, z, k²)` as strong, turned a quarter if the
   * field is a slope. */
  function* shaped(of: (x: number, y: number, z: number, kk: number) => number, slope: boolean) {
    const waved: Waves = waves.empty();
    for (let z = 0, i = 0; z < n; z++) {
      if (z % 8 === 0) yield;
      for (let y = 0; y < n; y++)
        for (let x = 0; x < waves.half; x++, i++) {
          const kx = x * unit;
          const ky = (y > n / 2 ? y - n : y) * unit;
          const kz = (z > n / 2 ? z - n : z) * unit;
          const kk = kx * kx + ky * ky + kz * kz;
          if (kk <= ((2 * Math.PI) / longest) ** 2 || x === n / 2 || y === n / 2 || z === n / 2)
            continue;
          const much = (of(kx, ky, kz, kk) * Math.exp((-kk * shortest * shortest) / 40)) / cells;
          const re = (white.re[i] as number) * much;
          const im = (white.im[i] as number) * much;
          waved.re[i] = slope ? -im : re;
          waved.im[i] = slope ? re : im;
        }
    }
    yield;
    const made = new Float32Array(cells);
    yield* waves.toField(waved, made);
    return made;
  }
  const strengths = new Float64Array(3 * (n / 2) ** 2 + 1);
  const strength = (kk: number) => {
    const key = Math.round(kk / (unit * unit));
    const known = strengths[key] as number;
    if (known > 0) return known;
    const s = Math.sqrt((STRENGTH * power(Math.sqrt(kk)) * cells) / size ** 3);
    strengths[key] = s;
    return s;
  };
  return {
    dense: yield* shaped((_x, _y, _z, kk) => strength(kk), false),
    drawn: [
      yield* shaped((x, _y, _z, kk) => (strength(kk) * x) / kk, true),
      yield* shaped((_x, y, _z, kk) => (strength(kk) * y) / kk, true),
      yield* shaped((_x, _y, z, kk) => (strength(kk) * z) / kk, true),
    ],
  };
}
