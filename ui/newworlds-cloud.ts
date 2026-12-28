import { pixelArt } from "@matter/ui";
import { GATHERS } from "./newworlds-march.ts";
import type { Eye } from "./newworlds-view.ts";
import { type Kept, keep } from "./steps.ts";

const SIDE = 64;
const MASK = SIDE - 1;
/** Uneven density that repeats every `SIDE` places each way, 0 mean and about 1 deep. */
export const lumps: Kept<Float32Array> = keep(function* () {
  const next = pixelArt.seeded(4600);
  const out = new Float32Array(SIDE ** 3);
  for (const [cells, size] of [
    [4, 1],
    [8, 0.62],
    [16, 0.4],
    [32, 0.24],
  ] as const) {
    const grid = Float32Array.from({ length: cells ** 3 }, () => next() * 2 - 1);
    const own = (x: number, y: number, z: number) =>
      grid[((z % cells) * cells + (y % cells)) * cells + (x % cells)] as number;
    const step = SIDE / cells;
    const ease = Float32Array.from({ length: step }, (_, k) => {
      const t = k / step;
      return t * t * (3 - 2 * t);
    });
    for (let z = 0; z < SIDE; z++) {
      yield;
      for (let y = 0; y < SIDE; y++)
        for (let x = 0; x < SIDE; x++) {
          const [xi, yi, zi] = [Math.floor(x / step), Math.floor(y / step), Math.floor(z / step)];
          const [fx, fy, fz] = [ease[x % step], ease[y % step], ease[z % step]] as [
            number,
            number,
            number,
          ];
          const line = (j: number, k: number) =>
            own(xi, yi + j, zi + k) * (1 - fx) + own(xi + 1, yi + j, zi + k) * fx;
          const sheet = (k: number) => line(0, k) * (1 - fy) + line(1, k) * fy;
          const at = (z * SIDE + y) * SIDE + x;
          out[at] = (out[at] as number) + size * (sheet(0) * (1 - fz) + sheet(1) * fz);
        }
    }
  }
  const deep = Math.sqrt(out.reduce((sum, value) => sum + value * value, 0) / out.length);
  return out.map((value) => value / deep);
});
const lump = (tile: Float32Array, x: number, y: number, z: number) => {
  const [xi, yi, zi] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const [fx, fy, fz] = [x - xi, y - yi, z - zi];
  const [x0, x1] = [xi & MASK, (xi + 1) & MASK];
  const [y0, y1] = [(yi & MASK) * SIDE, ((yi + 1) & MASK) * SIDE];
  const [z0, z1] = [(zi & MASK) * SIDE * SIDE, ((zi + 1) & MASK) * SIDE * SIDE];
  const a = (tile[z0 + y0 + x0] as number) * (1 - fx) + (tile[z0 + y0 + x1] as number) * fx;
  const b = (tile[z0 + y1 + x0] as number) * (1 - fx) + (tile[z0 + y1 + x1] as number) * fx;
  const c = (tile[z1 + y0 + x0] as number) * (1 - fx) + (tile[z1 + y0 + x1] as number) * fx;
  const d = (tile[z1 + y1 + x0] as number) * (1 - fx) + (tile[z1 + y1 + x1] as number) * fx;
  return (a * (1 - fy) + b * fy) * (1 - fz) + (c * (1 - fy) + d * fy) * fz;
};

/** How far the cloud reaches, in outer radii of the disc to come. */
const WIDE = 5;
const STEPS = 32;

export interface CloudState {
  /** How much of it is left, how bright the star in it is, and how far the winds from its
   * poles have opened it. */
  much: number;
  star: number;
  opened: number;
  /** How torn it is, 0 to 1, and how much brighter its rim is than close by: far off, that
   * is all that tells it from the dark. */
  torn: number;
  rim: number;
}

/** Follows the sights of rows `from` to `to` through the cloud the star forms in. */
export function cloudRows(
  eye: Eye,
  cell: number,
  across: number,
  from: number,
  to: number,
  { much, star, opened, torn, rim }: CloudState,
  tick: number,
  into: Float32Array,
) {
  const tile = lumps.get();
  const [ex, ey, ez] = [eye.from.x, eye.from.y, eye.from.z];
  const { on, right, up, lens } = eye;
  const near = ex * ex + ey * ey + ez * ez - WIDE * WIDE;
  const drift = (tick % 640000) / 10000;
  // Far off it is our own star that lights the rim, from the other side.
  const faces = -0.6 + 1.5 * Math.min(1, (rim - 1) / 2);
  for (let row = from; row < to; row++)
    for (let column = 0; column < across; column++) {
      const px = (column + 0.5) * cell - eye.star.x;
      const py = eye.star.y - (row + 0.5) * cell;
      const x0 = on[0] * lens + right[0] * px + up[0] * py;
      const y0 = on[1] * lens + right[1] * px + up[1] * py;
      const z0 = on[2] * lens + right[2] * px + up[2] * py;
      const long = Math.sqrt(x0 * x0 + y0 * y0 + z0 * z0);
      const [dx, dy, dz] = [x0 / long, y0 / long, z0 / long];
      const put = (row * across + column) * GATHERS;
      let light = 0;
      let warm = 0;
      let left = 1;
      const b = ex * dx + ey * dy + ez * dz;
      const root = b * b - near;
      if (root > 0 && much > 0.002) {
        const half = Math.sqrt(root);
        const start = Math.max(0.02, -b - half);
        const end = -b + half;
        const jitter = pixelArt.threshold(column, row);
        // Steps are short near the star, where all happens, and long at the cloud's edge.
        const [ta, tb] = [Math.asinh((start + b) * 2.2), Math.asinh((end + b) * 2.2)];
        const each = (tb - ta) / STEPS;
        let was = start;
        for (let k = 0; k < STEPS; k++) {
          const s = Math.sinh(ta + (k + jitter) * each) / 2.2 - b;
          const ds = s - was;
          was = s;
          const [x, y, z] = [ex + dx * s, ey + dy * s, ez + dz * s];
          const round2 = x * x + y * y;
          const r = Math.sqrt(round2 + z * z);
          if (r > WIDE) continue;
          const wide = Math.sqrt(round2);
          const high = Math.abs(z);
          const big = lump(tile, x * 9 + 20, y * 9 + drift, z * 8);
          const small = lump(tile, x * 31, y * 31 + 9, z * 24 - drift * 2);
          // The winds from the poles have blown an hourglass clear.
          const wall =
            opened > 0
              ? wide + 0.03 - opened * 0.52 * (high + 0.02) ** 0.72 * (1 + 0.2 * big + 0.08 * small)
              : 1;
          const inside = Math.min(1, Math.max(0, 0.5 + wall / (0.05 + 0.08 * high)));
          // Its edge is ragged, as nothing but its own weight holds it, and before it falls
          // in it is no ball but a torn, drawn-out thing.
          const huge = torn > 0 ? torn * lump(tile, x * 3.1 + 7, y * 3.1 + drift + 40, z * 4.3) : 0;
          const deepIn = Math.min(
            1,
            Math.max(
              0,
              (1 -
                (r / WIDE) *
                  (1.12 +
                    0.3 * torn +
                    0.62 * huge +
                    (0.3 + 0.2 * torn) * big +
                    (0.09 + 0.1 * torn) * small)) *
                (3.4 + 1.3 * (rim - 1)),
            ),
          );
          const flat = 0.45 + 0.9 * Math.exp(-4 * (z / (r + 0.05)) ** 2);
          const dense =
            much *
            Math.exp(1.05 * big + 0.5 * small) *
            (2.3 / (r + 0.3) ** 0.85) *
            flat *
            deepIn *
            (0.05 + 0.95 * inside);
          const thick = dense * ds * 0.62;
          if (thick < 1e-4) continue;
          const into2 = Math.max(0, wall);
          const shade = opened > 0 ? 3 * into2 + 0.5 * r : 2.1 * r;
          const sun =
            (star * Math.exp(-shade * Math.min(1, much * 1.3)) * 2.3) / (r * r + 0.05) ** 0.55;
          // Older stars light its rim from one side; its heart is the darkest place there is.
          const toward = (y * right[1] * faces + z * 0.9 + x * 0.2) / r;
          // Far off the light is at its outline: the face it turns to us stays dark.
          const outline =
            1 / rim + (rim * 1.5 - 0.5 - 1 / rim) * Math.max(0, 1 - Math.abs(x / r) * 1.3);
          const cold =
            1.7 * outline * much * Math.exp(-4.2 * deepIn) * Math.max(0.15, 0.6 + 0.6 * toward) +
            0.012;
          const gone = Math.exp(-thick);
          const gives = left * (1 - gone);
          const hue = Math.min(
            0.95,
            Math.max(
              0.2,
              0.68 +
                0.3 * Math.min(1, shade * 0.4) -
                0.3 * Math.min(1.4, r * 0.55) +
                0.07 * big -
                (0.16 * z) / (r + 0.4),
            ),
          );
          light += gives * (sun + cold);
          warm += gives * (sun * hue + cold * (0.1 + 0.12 * deepIn + 0.075 * (rim - 1)));
          left *= gone;
          if (left < 0.01) break;
        }
      }
      into[put] = light;
      into[put + 1] = warm;
      into[put + 2] = left;
    }
}
