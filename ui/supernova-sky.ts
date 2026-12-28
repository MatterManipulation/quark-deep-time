import { pixelArt } from "@matter/ui";
import { smooth, sweep } from "./scene-noise.ts";
import type { Steps } from "./steps.ts";
import { BLUE, EMBER, GOLD, KINDS, SEA } from "./supernova-sheet.ts";
import type { Star } from "./supernova-stars.ts";

/** One star to this many pixels. */
const APART = 240;

export interface Sky {
  light: Float32Array;
  stars: Star[];
}

/** The sky behind: stars, and the faint light of the galaxy it all happens in. */
export function* skyInSteps(width: number, height: number): Steps<Sky> {
  const sky = new Float32Array(width * height * KINDS);
  const unit = Math.sqrt(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [u, v] = [(x / unit) * 2.2, (y / unit) * 2.2];
      const band = smooth(
        1.1,
        0,
        Math.abs(v * 0.86 + u * 0.5 - 1.7 + 0.5 * (sweep(u, v, 3, 3) - 0.5)),
      );
      const cloud = sweep(u * 2.2, v * 2.2 + 5, 5, 9);
      const glow = band * smooth(0.36, 0.72, cloud) * 0.05;
      const at = (y * width + x) * KINDS;
      sky[at + SEA] = glow;
    }
    yield;
  }
  const next = pixelArt.seeded(0x5e11a);
  const add = (x: number, y: number, kind: number, light: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const at = (Math.floor(y) * width + Math.floor(x)) * KINDS + kind;
    sky[at] = (sky[at] as number) + light;
  };
  const stars: Star[] = [];
  const many = Math.round((width * height) / APART);
  for (let k = 0; k < many; k++) {
    const [x, y, size, hue] = [next() * width, next() * height, next(), next()];
    const kind = hue < 0.5 ? BLUE : hue < 0.62 ? SEA : hue < 0.92 ? GOLD : EMBER;
    const bright = 0.12 + 1.5 * size ** 9;
    add(x, y, kind, bright);
    stars.push({ x, y, kind, bright });
    if (size < 0.965) continue;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      add(x + dx, y + dy, kind, bright * 0.42);
      if (size > 0.985) add(x + dx * 2, y + dy * 2, kind, bright * 0.16);
    }
  }
  return { light: sky, stars };
}
