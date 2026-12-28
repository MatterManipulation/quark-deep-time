import { pixelArt } from "@matter/ui";
import { once } from "./scene-noise.ts";

const SIDE = 32;
const MASK = SIDE - 1;
const grains = once(() => {
  const next = pixelArt.seeded(77);
  return Float32Array.from({ length: SIDE ** 3 }, () => next() * 2 - 1);
});
/** Smooth noise in a block of space, -1 to 1. Written out flat: worlds ask for it millions
 * of times. */
export function lump(x: number, y: number, z: number): number {
  const grid = grains();
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const tx = x - xi;
  const ty = y - yi;
  const tz = z - zi;
  const fx = tx * tx * (3 - 2 * tx);
  const fy = ty * ty * (3 - 2 * ty);
  const fz = tz * tz * (3 - 2 * tz);
  const x0 = xi & MASK;
  const x1 = (xi + 1) & MASK;
  const y0 = (yi & MASK) * SIDE;
  const y1 = ((yi + 1) & MASK) * SIDE;
  const z0 = (zi & MASK) * SIDE * SIDE;
  const z1 = ((zi + 1) & MASK) * SIDE * SIDE;
  const a = grid[z0 + y0 + x0] as number;
  const b = grid[z0 + y1 + x0] as number;
  const c = grid[z1 + y0 + x0] as number;
  const d = grid[z1 + y1 + x0] as number;
  const ab = a + ((grid[z0 + y0 + x1] as number) - a) * fx;
  const bb = b + ((grid[z0 + y1 + x1] as number) - b) * fx;
  const cb = c + ((grid[z1 + y0 + x1] as number) - c) * fx;
  const db = d + ((grid[z1 + y1 + x1] as number) - d) * fx;
  const near = ab + (bb - ab) * fy;
  return near + (cb + (db - cb) * fy - near) * fz;
}
