import type { Steps } from "./steps.ts";

/** A picture of something out there, finer than the stage ever needs it, and the same at
 * half the size, a quarter and so on, for when it is far away. */
export interface Plate {
  /** How many numbers a place has. */
  parts: number;
  /** How many places a length of 1 has, at its finest. */
  fine: number;
  levels: { wide: number; high: number; data: Float32Array }[];
}

export function* plateOf(
  data: Float32Array,
  wide: number,
  high: number,
  { parts, fine }: { parts: number; fine: number },
): Steps<Plate> {
  const levels = [{ wide, high, data }];
  for (let last = levels[0]; last && Math.min(last.wide, last.high) > 24; last = levels.at(-1)) {
    const [w, h] = [last.wide >> 1, last.high >> 1];
    const half = new Float32Array(w * h * parts);
    for (let y = 0; y < h; y++) {
      if (y % 64 === 0) yield;
      for (let x = 0; x < w; x++)
        for (let c = 0; c < parts; c++) {
          const at = (y * 2 * last.wide + x * 2) * parts + c;
          const under = at + last.wide * parts;
          half[(y * w + x) * parts + c] =
            ((last.data[at] as number) +
              (last.data[at + parts] as number) +
              (last.data[under] as number) +
              (last.data[under + parts] as number)) /
            4;
        }
    }
    levels.push({ wide: w, high: h, data: half });
  }
  return { parts, fine, levels };
}

/** The size of a plate to look at when a length of 1 is `unit` pixels, and how many places
 * a length of 1 has there. */
export function levelFor({ fine, levels }: Plate, unit: number) {
  const n = Math.min(levels.length - 1, Math.max(0, Math.round(Math.log2(fine / unit) - 0.25)));
  const level = levels[n] as Plate["levels"][number];
  return { ...level, per: fine / 2 ** n };
}
