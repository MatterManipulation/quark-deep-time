import { pixelArt } from "@matter/ui";
import type { Ink } from "./supernova-inks.ts";
import { KINDS, type Level, type Light } from "./supernova-sheet.ts";

/** What shines for a moment over the picture, pixel by pixel. Only the pixels it touches are
 * painted, and painted once more when it has gone. */
export interface Glints {
  /** Makes a pixel brighter by a share of its own light. */
  swell(x: number, y: number, much: number): void;
  /** Adds light of one kind to a pixel. */
  add(x: number, y: number, kind: number, light: number): void;
  /** Paints all of it over the picture in `light`. */
  paint(light: Light): void;
  /** Forgets what was painted, for the whole picture has been painted anew. */
  forget(): void;
}

/** What a glint is kept as: how much its pixel swells, and what is added of each kind. */
const HAS = 1 + KINDS;

export function glintsOf(
  width: number,
  height: number,
  words: Uint32Array,
  ink: Ink,
  glowAt: (x: number, y: number) => number,
): Glints {
  /** Which glint each pixel has, counted from 1. */
  const own = new Uint32Array(width * height);
  let now: number[] = [];
  let before: number[] = [];
  let has = new Float32Array(1024 * HAS);
  const spot = new Float32Array(KINDS);
  /** Where a pixel's glint is kept, or -1 off the stage. */
  const glintAt = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return -1;
    const pixel = y * width + x;
    let nth = own[pixel] as number;
    if (nth === 0) {
      now.push(pixel);
      nth = now.length;
      own[pixel] = nth;
      if (nth * HAS > has.length) {
        const more = new Float32Array(has.length * 2);
        more.set(has);
        has = more;
      }
      has.fill(0, (nth - 1) * HAS, nth * HAS);
    }
    return (nth - 1) * HAS;
  };
  return {
    swell(x, y, much) {
      const at = glintAt(x, y);
      if (at >= 0) has[at] = (has[at] as number) + much;
    },
    add(x, y, kind, light) {
      const at = glintAt(x, y);
      if (at >= 0) has[at + 1 + kind] = (has[at + 1 + kind] as number) + light;
    },
    paint({ levels }) {
      const { wide, light } = levels[0] as Level;
      for (const pixel of before) {
        if (own[pixel] !== 0) continue;
        const [x, y] = [pixel % width, Math.floor(pixel / width)];
        words[pixel] = ink(light, (y * wide + x) * KINDS, pixelArt.threshold(x, y), glowAt(x, y));
      }
      for (let nth = 0; nth < now.length; nth++) {
        const pixel = now[nth] as number;
        const [x, y] = [pixel % width, Math.floor(pixel / width)];
        const from = (y * wide + x) * KINDS;
        const at = nth * HAS;
        const more = glowAt(x, y) * (1 + (has[at] as number));
        for (let kind = 0; kind < KINDS; kind++)
          spot[kind] = (light[from + kind] as number) * more + (has[at + 1 + kind] as number);
        words[pixel] = ink(spot, 0, pixelArt.threshold(x, y), 1);
        own[pixel] = 0;
      }
      [before, now] = [now, before];
      now.length = 0;
    },
    forget() {
      before.length = 0;
    },
  };
}
