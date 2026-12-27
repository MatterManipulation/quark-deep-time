import type { Plate } from "./newworlds-worlds.ts";
import type { Steps } from "./steps.ts";

/** Something close by that turns while the rest of the picture stands: a part of the stage,
 * what lies behind it there, and how to draw it over that as it is at a tick. */
export interface Near {
  left: number;
  top: number;
  behind: Plate;
  /** Its last drawing, over what is behind it. */
  made: Plate;
  draw(into: Plate, tick: number): Steps<void>;
}

/** Takes the part of the picture `reach` round a place, before the thing there is drawn. */
export function nearOf(
  { width, height, light, warm }: Plate,
  at: { x: number; y: number },
  reach: number,
  drawn: (left: number, top: number) => Near["draw"],
): Near | undefined {
  const [left, top] = [at.x, at.y].map((v) => Math.max(0, Math.floor(v - reach))) as [
    number,
    number,
  ];
  const wide = Math.min(width, Math.ceil(at.x + reach)) - left;
  const high = Math.min(height, Math.ceil(at.y + reach)) - top;
  if (wide <= 0 || high <= 0) return undefined;
  const plateOf = (): Plate => ({
    width: wide,
    height: high,
    light: new Float32Array(wide * high),
    warm: new Float32Array(wide * high),
  });
  const behind = plateOf();
  for (let y = 0; y < high; y++) {
    const from = (top + y) * width + left;
    behind.light.set(light.subarray(from, from + wide), y * wide);
    behind.warm.set(warm.subarray(from, from + wide), y * wide);
  }
  return { left, top, behind, made: plateOf(), draw: drawn(left, top) };
}

/** Draws it anew, but not yet in the picture. */
export function* turnNear({ behind, made, draw }: Near, tick: number): Steps<void> {
  made.light.set(behind.light);
  made.warm.set(behind.warm);
  yield* draw(made, tick);
}

/** Lays its last drawing in the picture, and marks the places it has covered in `hides`, by
 * which of the near things it is, from 1. They are laid in turn, as one may lie over another. */
export function placeNear(
  { left, top, behind, made }: Near,
  { width, light, warm }: Plate,
  hides: Uint8Array,
  which: number,
) {
  for (let y = 0; y < made.height; y++)
    for (let x = 0; x < made.width; x++) {
      const own = y * made.width + x;
      const at = (top + y) * width + left + x;
      if (made.light[own] !== behind.light[own]) hides[at] = which;
      // Where another is now, what is behind this one is out of date.
      if (hides[at] !== which) continue;
      light[at] = made.light[own] as number;
      warm[at] = made.warm[own] as number;
    }
}
