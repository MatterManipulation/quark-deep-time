import { pixelArt } from "@matter/ui";
import type { Steps } from "./steps.ts";

/** How strong the first light's spots are, from two pixels across, each twice the one before:
 * strongest near a degree, as sound left them, with swells of every size beyond. */
const SPOTS = [0.3, 0.62, 0.95, 0.7, 0.55, 0.5, 0.5, 0.5] as const;
/** The sky comes round after so many pixels. */
const SIDE = 1024;

/** The first light: how much warmer or colder than the mean it is at a pixel, in units of
 * its usual difference, with the sky turned by so many radians. */
export type Sky = (x: number, y: number) => number;

/** The sky of the first light, `turned` about a point a little off the picture's middle. */
export function* firstLightOf(): Steps<(width: number, height: number, turned: number) => Sky> {
  const next = pixelArt.seeded(0xc3b);
  let side = SIDE >> SPOTS.length;
  let field = new Float32Array(side * side);
  for (const much of [...SPOTS].reverse()) {
    for (let i = 0; i < field.length; i++) {
      field[i] = (field[i] as number) + (next() + next() + next() - 1.5) * 2 * much;
      if (i % 65536 === 0) yield;
    }
    yield;
    // Each cell gives a share to the four about it, 1 3 3 1 both ways.
    const finer = new Float32Array(side * side * 4);
    for (let y = 0; y < side * 2; y++) {
      const y0 = (((y - 1) >> 1) + side) % side;
      const y1 = (y0 + 1) % side;
      const v = y % 2 === 0 ? 0.75 : 0.25;
      for (let x = 0; x < side * 2; x++) {
        const x0 = (((x - 1) >> 1) + side) % side;
        const x1 = (x0 + 1) % side;
        const u = x % 2 === 0 ? 0.75 : 0.25;
        finer[y * side * 2 + x] =
          ((field[y0 * side + x0] as number) * (1 - u) + (field[y0 * side + x1] as number) * u) *
            (1 - v) +
          ((field[y1 * side + x0] as number) * (1 - u) + (field[y1 * side + x1] as number) * u) * v;
      }
      if (y % 64 === 0) yield;
    }
    field = finer;
    side *= 2;
  }
  let sum = 0;
  for (let i = 0; i < field.length; i += 7) sum += (field[i] as number) ** 2;
  const usual = Math.sqrt((sum * 7) / field.length);
  const wrap = SIDE - 1;
  return (width, height, turned) => {
    const [cos, sin] = [Math.cos(turned), Math.sin(turned)];
    const [cx, cy] = [width * 0.62, height * 0.4];
    return (x, y) => {
      const px = (x - cx) * cos - (y - cy) * sin + SIDE / 2;
      const py = (x - cx) * sin + (y - cy) * cos + SIDE / 2;
      const x0 = Math.floor(px);
      const y0 = Math.floor(py);
      const [u, v] = [px - x0, py - y0];
      const above = (y0 & wrap) * SIDE;
      const below = ((y0 + 1) & wrap) * SIDE;
      const [a, b] = [x0 & wrap, (x0 + 1) & wrap];
      return (
        (((field[above + a] as number) * (1 - u) + (field[above + b] as number) * u) * (1 - v) +
          ((field[below + a] as number) * (1 - u) + (field[below + b] as number) * u) * v) /
        usual
      );
    };
  };
}
