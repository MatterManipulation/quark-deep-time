import { pixelArt } from "@matter/ui";
import type { Plate } from "./newworlds-worlds.ts";
import { smooth } from "./scene-noise.ts";
import { type Kept, keep, type Steps } from "./steps.ts";

const TILE = 512;

/** Cloud drawn out by the shear, folded, and rolled up into an eddy here and there. */
function* foldedOf(): Steps<Float32Array> {
  const next = pixelArt.seeded(1609);
  const octaves = [3, 6, 12, 24, 48].map((cells) => ({
    cells,
    grid: Float32Array.from({ length: cells * cells }, () => next() * 2 - 1),
  }));
  const layer = (k: number, x: number, y: number) => {
    const { cells, grid } = octaves[k] as (typeof octaves)[number];
    const [gx, gy] = [(x / TILE) * cells, (y / TILE) * cells];
    const [xi, yi] = [Math.floor(gx), Math.floor(gy)];
    const [tx, ty] = [gx - xi, gy - yi];
    const [sx, sy] = [tx * tx * (3 - 2 * tx), ty * ty * (3 - 2 * ty)];
    const wrap = (n: number) => ((n % cells) + cells) % cells;
    const [x0, x1, y0, y1] = [wrap(xi), wrap(xi + 1), wrap(yi) * cells, wrap(yi + 1) * cells];
    const a = (grid[y0 + x0] as number) * (1 - sx) + (grid[y0 + x1] as number) * sx;
    const b = (grid[y1 + x0] as number) * (1 - sx) + (grid[y1 + x1] as number) * sx;
    return a * (1 - sy) + b * sy;
  };
  const eddies = Array.from({ length: 6 }, () => ({
    x: next() * TILE,
    y: next() * TILE,
    size: 22 + 38 * next(),
    turns: 2.4 + 2.2 * next(),
  }));
  const near = (off: number) => off - TILE * Math.round(off / TILE);
  const high = new Float32Array(TILE * TILE);
  for (let y = 0; y < TILE; y++) {
    if (y % 2 === 0) yield;
    for (let x = 0; x < TILE; x++) {
      let [px, py] = [x, y];
      for (const eddy of eddies) {
        const [ox, oy] = [near(x - eddy.x), near(y - eddy.y)];
        const far = (ox * ox + oy * oy * 2.2) / (eddy.size * eddy.size);
        if (far > 6) continue;
        const by = eddy.turns * Math.exp(-far * 1.3);
        const [c, s] = [Math.cos(by) - 1, Math.sin(by)];
        px += ox * c - oy * s;
        py += ox * s + oy * c;
      }
      const fold = 46 * layer(0, px + 90, py + 30) + 20 * layer(1, px + 7, py + 200);
      const [fx, fy] = [px + fold * 0.6, py + fold];
      const curl = 16 * layer(2, fx + 50, fy);
      high[y * TILE + x] =
        layer(0, fx, fy) +
        0.7 * layer(1, fx, fy + curl) +
        0.5 * layer(2, fx + curl, fy + curl) +
        0.32 * layer(3, fx + curl, fy + curl) +
        0.17 * layer(4, fx, fy + curl);
    }
  }
  let sum = 0;
  for (const value of high) sum += value * value;
  const by = 1 / Math.sqrt(sum / high.length);
  return high.map((value) => value * by);
}
export const folded: Kept<Float32Array> = keep(foldedOf);

/** The long shadow of something near, thrown outward from the star through the haze. */
export function castShadow(
  { width, height, light, warm }: Plate,
  star: { x: number; y: number },
  { x: cx, y: cy, size }: { x: number; y: number; size: number },
  long: number,
  much: number,
) {
  if (size < 1 || much <= 0) return;
  const far = Math.hypot(cx - star.x, cy - star.y);
  const [ax, ay] = [(cx - star.x) / far, (cy - star.y) / far];
  const reach = size * long;
  const [x0, x1] = [Math.min(0, ax * reach) - size * 1.4, Math.max(0, ax * reach) + size * 1.4];
  const [y0, y1] = [Math.min(0, ay * reach) - size * 1.4, Math.max(0, ay * reach) + size * 1.4];
  for (let y = Math.max(0, Math.floor(cy + y0)); y < Math.min(height, cy + y1); y++)
    for (let x = Math.max(0, Math.floor(cx + x0)); x < Math.min(width, cx + x1); x++) {
      const [ox, oy] = [x + 0.5 - cx, y + 0.5 - cy];
      const along = (ox * ax + oy * ay) / reach;
      if (along < 0 || along > 1) continue;
      const off = Math.abs(ox * ay - oy * ax) / size;
      // It narrows, for the star is wide, and its edge softens as it goes.
      const soft = 0.12 + 0.75 * along;
      const dark = much * (1 - along) ** 1.2 * smooth(1.02 + soft * 0.4, 0.92 - soft, off);
      if (dark <= 0) continue;
      const at = y * width + x;
      light[at] = (light[at] as number) * (1 - dark);
      warm[at] = (warm[at] as number) * (1 - dark);
    }
}
