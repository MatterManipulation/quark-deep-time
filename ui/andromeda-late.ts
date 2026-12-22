import type { Plate } from "./andromeda-paint.ts";
import type { Vector } from "./andromeda-tide.ts";
import { sweep } from "./grain.ts";
import { smooth } from "./noise.ts";

/** How strongly a web of threads shows at (`u`, `v`), 0–1. */
const webAt = (u: number, v: number, seed: number) =>
  smooth(0.72, 0.97, 1 - Math.abs(2 * sweep(u, v, 5, seed) - 1));

/** A disc as it lies on the stage: its middle, how many art pixels a kiloparsec
 * spans, and its own axes and normal as the stage sees them: across, down and
 * toward us. */
export interface Lying {
  x: number;
  y: number;
  scale: number;
  a: Vector;
  b: Vector;
  n: Vector;
}

/** The last gas about the new heart: at first one warped band of dust, as
 * Centaurus A wears it, with a few stars still being born along its rim; and as it
 * `settled`, 0–1, a flat disc with a clean edge and a clear middle. */
export function* drawDust(
  plate: Plate,
  width: number,
  height: number,
  disc: Lying,
  { reach, settled, dust, born }: { reach: number; settled: number; dust: number; born: number },
): Generator<void, void> {
  const { x: cx, y: cy, scale, a, b, n } = disc;
  // Seen on its edge it still has some depth.
  const steep = (n[2] < 0 ? -1 : 1) * Math.max(0.26, Math.abs(n[2]));
  const span = reach * scale * 1.25;
  const [x0, x1] = [Math.max(0, Math.floor(cx - span)), Math.min(width - 1, Math.ceil(cx + span))];
  const [y0, y1] = [Math.max(0, Math.floor(cy - span)), Math.min(height - 1, Math.ceil(cy + span))];
  // The way it lies across the stage, and the way it is thin.
  const long = Math.hypot(n[0], n[1]) + 1e-6;
  const [tx, ty] = [-n[1] / long, n[0] / long];
  // Its own unrest dies away as it settles; the pixel it is seen at stays as large.
  const wild = 1 - settled;
  const edge = Math.max(0.05, 1.2 / (reach * scale));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0, i = y * width + x0; x <= x1; x++, i++) {
      const [px, py] = [(x + 0.5 - cx) / scale / reach, (y + 0.5 - cy) / scale / reach];
      if (px * px + py * py > 1.5) continue;
      const [lean, off] = [px * tx + py * ty, py * tx - px * ty];
      const bend = sweep(lean * 2.2 + 7, off * 2.2, 4, 101) - 0.5;
      const curl = sweep(lean * 5 + 3, off * 6 + 9, 4, 103) - 0.5;
      // Its rim leans one way on one side and the other on the other, an S, and
      // nothing about it is straight.
      const sway = wild * (0.3 * lean * Math.abs(lean) + 0.2 * bend + 0.09 * curl);
      const [dx, dy] = [px + ty * sway, py - tx * sway];
      const dz = -(dx * n[0] + dy * n[1]) / steep;
      const [u, v] = [dx * a[0] + dy * a[1] + dz * a[2], dx * b[0] + dy * b[1] + dz * b[2]];
      const r = Math.sqrt(u * u + v * v);
      if (r > 1.3) continue;
      const lumps = smooth(0.4, 0.68, sweep(lean * 9 + curl * 2, off * 17 - curl * 2, 5, 107));
      let lies = 0;
      if (wild > 0) {
        const web = webAt(lean * 10 + curl * 4, off * 18 + bend * 5 + 40, 109);
        const band = smooth(0, 0.35, r + 0.2 * bend) * (1 - smooth(0.4, 1.15, r + 0.8 * bend));
        lies = wild * band * (0.2 + 0.85 * lumps + 0.4 * web);
      }
      if (settled > 0) {
        // Mottled still, its clouds drawn out round it by its own turning, its rim soft.
        const wound = -2.6 * Math.log(r + 0.25);
        const [c, w] = [Math.cos(wound), Math.sin(wound)];
        const clouds = sweep((u * c + v * w) * 5 + 9, (v * c - u * w) * 5, 4, 157);
        const out = r + 0.36 * (clouds - 0.5);
        const flat = smooth(0.08, 0.55, out) * (1 - smooth(0.66, 1 + edge, out));
        // Its far side has the heart's light before it.
        const near = 0.45 + 0.55 * smooth(-0.35, 0.3, dz);
        lies += settled * flat * near * (0.3 + 0.35 * r + 1.1 * smooth(0.36, 0.66, clouds));
      }
      plate.dust[i] = (plate.dust[i] as number) + dust * lies;
      if (born < 0.02) continue;
      const rim = born * Math.exp(-(((r - 0.72 - 0.2 * bend) / 0.13) ** 2));
      plate.young[i] =
        (plate.young[i] as number) +
        rim * (0.1 + 0.5 * smooth(0.6, 0.8, sweep(lean * 30, off * 40, 2, 113)));
      plate.gas[i] =
        (plate.gas[i] as number) +
        rim * 0.8 * smooth(0.68, 0.8, sweep(lean * 27 + 9, off * 36, 2, 127));
    }
    if (y % 12 === 11) yield;
  }
}
