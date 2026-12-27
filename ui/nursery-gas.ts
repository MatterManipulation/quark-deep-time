/** Noise that looks like gas: billows with no grid to them, strands, and slow eddies that
 * draw clouds out into silk. */
import { pixelArt } from "@matter/ui";

/** Work that stops for breath every millisecond or so, so that it can be spread out. */
export type Steps<T> = Generator<void, T>;

/** Which way the ground slopes at each corner of a grid of cells, and how those are dealt out. */
const SLOPES = (() => {
  const next = pixelArt.seeded(0x6e35);
  const deal = Uint8Array.from({ length: 512 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [deal[i], deal[j]] = [deal[j] as number, deal[i] as number];
  }
  // Twice over, so that a place in it and a step from there never run off its end.
  deal.copyWithin(256, 0, 256);
  const steep = (turn: (angle: number) => number) =>
    Float32Array.from({ length: 256 }, (_, i) => turn((i / 128) * Math.PI) * 0.78);
  return { deal, x: steep(Math.cos), y: steep(Math.sin) };
})();
const eased = (f: number) => f * f * f * (f * (f * 6 - 15) + 10);
/** Smooth noise from slopes rather than heights, so that no grid shows in it: about 0.5,
 * and mostly within 0 to 1. */
function billow(x: number, y: number, seed: number): number {
  const { deal, x: sx, y: sy } = SLOPES;
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  const fx = x - cx;
  const fy = y - cy;
  const row = (deal[(cy + seed) & 255] as number) + (cx & 255);
  const under = (deal[(cy + 1 + seed) & 255] as number) + (cx & 255);
  const a = deal[row] as number;
  const b = deal[row + 1] as number;
  const c = deal[under] as number;
  const d = deal[under + 1] as number;
  const u = eased(fx);
  const left = (sx[a] as number) * fx + (sy[a] as number) * fy;
  const right = (sx[b] as number) * (fx - 1) + (sy[b] as number) * fy;
  const footLeft = (sx[c] as number) * fx + (sy[c] as number) * (fy - 1);
  const footRight = (sx[d] as number) * (fx - 1) + (sy[d] as number) * (fy - 1);
  const top = left + (right - left) * u;
  return 0.5 + top + (footLeft + (footRight - footLeft) * u - top) * eased(fy);
}
/** Octaves of it, each half as strong, twice as fine and turned from the last. */
export function billows(x: number, y: number, octaves: number, seed: number): number {
  let u = x + 64;
  let v = y + 64;
  let sum = 0;
  let size = 1;
  for (let octave = 0; octave < octaves; octave++) {
    sum += size * billow(u, v, seed + octave * 7);
    size /= 2;
    const across = (u * 0.8 - v * 0.6) * 2.03 + 17;
    v = (u * 0.6 + v * 0.8) * 2.03 + 5;
    u = across;
  }
  return sum / (2 - 2 * size);
}
/** Round heaps with creases between them, as cumulus has: 0 in a crease, and mostly under 1. */
export function heaps(x: number, y: number, octaves: number, seed: number): number {
  let u = x + 64;
  let v = y + 64;
  let sum = 0;
  let size = 1;
  let all = 0;
  for (let octave = 0; octave < octaves; octave++) {
    const n = billow(u, v, seed + octave * 7) - 0.5;
    // The creases are rounded a little, or they would look cut with a knife.
    sum += size * (Math.sqrt(n * n + 0.0016) - 0.04) * 2.6;
    all += size;
    size *= 0.36;
    const across = (u * 0.8 - v * 0.6) * 2.13 + 17;
    v = (u * 0.6 + v * 0.8) * 2.13 + 5;
    u = across;
  }
  return sum / all;
}
/** Bright strands that branch, each finer than the one it leaves. */
export function strands(x: number, y: number, octaves: number, seed: number): number {
  let u = x + 64;
  let v = y + 64;
  let sum = 0;
  let size = 0.6;
  let weight = 1;
  for (let octave = 0; octave < octaves; octave++) {
    const line = Math.max(0, 1 - Math.abs(billow(u, v, seed + octave * 7) - 0.5) * 2.6);
    const bright = line * line * weight;
    weight = Math.min(1, bright * 1.9);
    sum += bright * size;
    size *= 0.62;
    const across = (u * 0.8 - v * 0.6) * 2.05 + 17;
    v = (u * 0.6 + v * 0.8) * 2.05 + 5;
    u = across;
  }
  return sum;
}

/** Slow fields worked out together every few pixels of a stage, and straight between. What
 * they are at a place is good until the next is asked for. */
export function* coarse(
  width: number,
  height: number,
  step: number,
  fields: number,
  make: (x: number, y: number, into: Float32Array) => void,
): Steps<(x: number, y: number) => Float32Array> {
  const wide = Math.ceil(width / step) + 2;
  const high = Math.ceil(height / step) + 2;
  const row = wide * fields;
  const values = new Float32Array(row * high);
  const at = new Float32Array(fields);
  for (let y = 0, i = 0; y < high; y++) {
    for (let x = 0; x < wide; x++, i += fields) {
      make(x * step, y * step, at);
      values.set(at, i);
    }
    yield;
  }
  return (x, y) => {
    const cx = Math.floor(x / step);
    const cy = Math.floor(y / step);
    const fx = x / step - cx;
    const fy = y / step - cy;
    for (let n = 0, i = cy * row + cx * fields; n < fields; n++, i++) {
      const a = values[i] as number;
      const c = values[i + row] as number;
      const top = a + ((values[i + fields] as number) - a) * fx;
      at[n] = top + (c + ((values[i + row + fields] as number) - c) * fx - top) * fy;
    }
    return at;
  };
}

/** How far apart two places are that tell which way an eddy turns. */
const NEAR = 0.05;
/** Where the gas at each place came from, across and down: it was carried `turns` steps
 * round slow eddies `size` cells to a length, `by` lengths at a step where they are fast. */
export function eddies({
  size,
  turns,
  by,
  seed,
}: {
  size: number;
  turns: number;
  by: number;
  seed: number;
}): (u: number, v: number) => readonly [across: number, down: number] {
  const still = (x: number, y: number) => billows(x, y, 2, seed);
  return (across, down) => {
    let [u, v] = [across, down];
    for (let n = 0; n < turns; n++) {
      const [cx, cy] = [u * size, v * size];
      u += ((still(cx, cy + NEAR) - still(cx, cy - NEAR)) / (2 * NEAR)) * by;
      v += ((still(cx - NEAR, cy) - still(cx + NEAR, cy)) / (2 * NEAR)) * by;
    }
    return [u, v];
  };
}
