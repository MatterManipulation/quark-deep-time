import { pixelArt } from "@matter/ui";
import { CELL, CELLS, MIDDLE } from "./island-land.ts";
import type { Light } from "./island-light.ts";
import { read } from "./island-reef.ts";
import type { Eye, Place, Seen } from "./island-view.ts";
import { smooth } from "./scene-noise.ts";

const { threshold } = pixelArt;
const lerp = (from: number, to: number, by: number) => from + (to - from) * by;

/** How much the light comes from before the eye, 0–1: then edges burn and leaves and water
 * let it through. */
export const backlit = ({ sun, day }: Light) =>
  smooth(0.25, 0.7, sun[2]) * smooth(-0.02, 0.1, sun[1]) * smooth(0, 0.3, day);

/** How coarse the rays are worked out, in art pixels, and in how many looks along the way. */
const [COARSE, LOOKS] = [3, 26];
/** How far before and behind the island's middle its damp air lies, and how high, in
 * kilometres. */
const [BEFORE, BEHIND, DEEP] = [4.5, 4, 2];

/** Lets the sun in between the peaks, in rows `from` to `to`: the damp air of the valleys
 * takes light only where the sun clears the ridges, which is over `roof`. Rays are seen where
 * most of the air about them is in shadow, below `eaves`. */
export function paintRays(
  rgb: Float32Array,
  from: number,
  to: number,
  { width, height, horizon, focal, ahead, up }: Eye,
  { far }: Seen,
  { back, aside }: Place,
  roof: Float32Array,
  eaves: Float32Array,
  light: Light,
) {
  const strong = backlit(light);
  if (strong <= 0) return;
  const { beam, sun } = light;
  const bearing = Math.atan2(sun[0], sun[2]);
  const wide = Math.ceil(width / COARSE) + 2;
  const first = Math.floor(from / COARSE);
  const last = Math.ceil(to / COARSE) + 1;
  const air = new Float32Array(wide * (last - first + 1));
  const start = Math.max(1, back - BEFORE);
  for (let b = first; b <= last; b++)
    for (let a = 0; a < wide; a++) {
      const [x, y] = [Math.min(width - 1, a * COARSE), Math.min(height - 1, b * COARSE)];
      const across = (x + 0.5 - ahead) / focal;
      const slope = (horizon - y - 0.5) / focal;
      const ends = far[y * width + x] as number;
      const end = Math.min(back + BEHIND, ends > 0 ? ends : slope < 0 ? -up / slope : 1e3);
      if (end <= start) continue;
      const step = (end - start) / LOOKS;
      let sum = 0;
      for (let n = 0; n < LOOKS; n++) {
        const z = start + (n + threshold(a, b)) * step;
        const high = up + slope * z;
        if (high > DEEP) continue;
        const k = (across * z - aside) / CELL + MIDDLE;
        const j = (z - back) / CELL + MIDDLE;
        if (k < 1 || j < 1 || k >= CELLS - 2 || j >= CELLS - 2) continue;
        const over = high - read(roof, k, j);
        const under = read(eaves, k, j) - high;
        // The farther light has come from its gap, the wider it spreads and the thinner it is.
        const spread = 0.025 + 0.12 * Math.max(0, under);
        if (over < -spread || under < 0) continue;
        sum += smooth(-spread, spread * 1.3, over) * smooth(0, 0.34, under) * smooth(0, 0.2, high);
      }
      const apart = Math.abs(Math.atan(across) - bearing);
      air[(b - first) * wide + a] = 1.5 * sum * step * (0.7 + 2 * Math.exp(-apart * 2));
    }
  for (let y = from, at = from * width; y < to; y++) {
    const [b, fy] = [Math.floor(y / COARSE) - first, (y % COARSE) / COARSE];
    for (let x = 0; x < width; x++, at++) {
      const [a, fx] = [Math.floor(x / COARSE), (x % COARSE) / COARSE];
      const i = b * wide + a;
      const n = lerp(air[i] as number, air[i + 1] as number, fx);
      const s = lerp(air[i + wide] as number, air[i + wide + 1] as number, fx);
      const by = (1 - Math.exp(-lerp(n, s, fy))) * strong;
      if (by < 0.004) continue;
      for (let c = 0; c < 3; c++)
        rgb[at * 3 + c] = (rgb[at * 3 + c] as number) * (1 - by * 0.4) + (beam[c] as number) * by;
    }
  }
}
