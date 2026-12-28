import { pixelArt } from "@matter/ui";

/** 0 below `from`, 1 past `to`, and eased between. */
export const smooth = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

const TABLE = (() => {
  const next = pixelArt.seeded(0x5a7012);
  return Float32Array.from({ length: 65536 }, next);
})();
/** Smooth noise, 0–1, that repeats every `period` cells across (256 at most). */
export function noise(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const x0 = ((xi % period) + period) % period;
  const x1 = x0 + 1 === period ? 0 : x0 + 1;
  const r0 = ((yi * 37 + seed * 91) & 255) << 8;
  const r1 = (((yi + 1) * 37 + seed * 91) & 255) << 8;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = TABLE[r0 + x0] as number;
  const b = TABLE[r1 + x0] as number;
  const top = a + ((TABLE[r0 + x1] as number) - a) * sx;
  const bottom = b + ((TABLE[r1 + x1] as number) - b) * sx;
  return top + (bottom - top) * sy;
}
/** Octaves of it, each half as strong and twice as fine. */
export function layered(
  x: number,
  y: number,
  period: number,
  octaves: number,
  seed: number,
): number {
  let sum = 0;
  let size = 1;
  let total = 0;
  let by = 1;
  for (let octave = 0; octave < octaves; octave++) {
    sum += size * noise(x * by, y * by, Math.min(256, period * by), seed + octave);
    total += size;
    size *= 0.5;
    by *= 2;
  }
  return sum / total;
}
/** The same for the open sky, which never comes round. */
export const sweep = (x: number, y: number, octaves: number, seed: number) =>
  layered(x + 64, y + 64, 256, octaves, seed + 40);

/** Made when it is first asked for, then kept. */
export function once<T>(make: () => T): () => T {
  let made: { value: T } | undefined;
  return () => {
    made ??= { value: make() };
    return made.value;
  };
}
