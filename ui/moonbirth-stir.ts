import { pixelArt } from "@matter/ui";

/** A smooth, uneven field that repeats: so many places across, and so many to a swell of it. */
const FIELD = 256;
const SWELL = 16;
/** Bends a line of the field so many times on its way. */
const bends = (along: number, times: number) =>
  (26 / times) * Math.sin((along / FIELD) * 2 * Math.PI * times + times);
const field = (() => {
  const map = new Int8Array(FIELD * FIELD);
  const next = pixelArt.seeded(0x3e77);
  const sizes = [SWELL, SWELL / 2] as const;
  const own = sizes.map((size) => Float32Array.from({ length: (FIELD / size) ** 2 }, next));
  for (let y = 0; y < FIELD; y++)
    for (let x = 0; x < FIELD; x++) {
      let sum = 0;
      for (const [o, size] of sizes.entries()) {
        const cells = FIELD / size;
        // Bent, or the rows it is made in would show.
        const u = (x + bends(y, 3) + bends(y, 7) + FIELD) / size;
        const v = (y + bends(x, 4) + bends(x, 9) + FIELD) / size;
        const [i, j] = [Math.floor(u), Math.floor(v)];
        const [p, q] = [u - i, v - j];
        const [a, b] = [p * p * (3 - 2 * p), q * q * (3 - 2 * q)];
        const at = (m: number, n: number) =>
          (own[o] as Float32Array)[(n % cells) * cells + (m % cells)] as number;
        const top = at(i, j) + (at(i + 1, j) - at(i, j)) * a;
        const low = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * a;
        sum += (o ? 0.32 : 0.68) * (top + (low - top) * b - 0.5);
      }
      map[y * FIELD + x] = Math.max(-127, Math.min(127, Math.round(sum * 330)));
    }
  return map;
})();

/** How far light swells and sinks by it, for a full swing of the field and of the pixel. */
const [UP, DOWN] = [1.25 / 127 / 255, 0.85 / 127 / 255];

/** How a pixel's light stirs, in one number: its place in the field, how fast the field goes by
 * there (128 is not at all, and 64 more is a place a tick), and how much it swings, 0 to 1. */
export const stirring = (u: number, v: number, pace: number, much: number): number =>
  ((Math.floor(u) & 255) << 24) |
  ((Math.floor(v) & 255) << 16) |
  (Math.max(0, Math.min(255, Math.round(128 + pace))) << 8) |
  Math.round(255 * Math.max(0, Math.min(1, much)));

/** What a row of the picture says of itself, for the life in it. */
export interface Marks {
  /** By `stirring`; 0 where nothing stirs. */
  stir: Int32Array;
  /** How thick clouds of water lie, and how the Sun shines back from the sea, 0 to 1. */
  cloud: Float32Array;
  shine: Float32Array;
  /** How much lives in the sea that glows by night. */
  lives: Float32Array;
}

/** The field as it goes by: two of it pass through each other, so that it swells and fades more
 * than it travels. */
export function createField() {
  const [goes, back, sinks] = [new Int32Array(256), new Int32Array(256), new Int32Array(256)];
  return {
    /** Goes to a tick. */
    at(tick: number) {
      for (let k = 0; k < 256; k++) {
        const far = (tick * (k - 128)) / 64;
        goes[k] = Math.floor(far) % FIELD;
        back[k] = Math.floor(97 - far * 0.38) % FIELD;
        sinks[k] = Math.floor(41 + Math.abs(far) * 0.23) % FIELD;
      }
    },
    /** How many times its own light a pixel has, in so many steps to one. */
    gain(stir: number, steps: number): number {
      const pace = (stir >> 8) & 255;
      const u = stir >> 24;
      const row = stir >> 16;
      const a = field[((row & 255) << 8) | ((u + (goes[pace] as number)) & 255)] as number;
      const b = field[
        (((row + (sinks[pace] as number)) & 255) << 8) | ((u + (back[pace] as number)) & 255)
      ] as number;
      const swings = (0.62 * a + 0.38 * b) * (stir & 255);
      return (steps * (1 + swings * (swings > 0 ? UP : DOWN)) + 0.5) | 0;
    },
  };
}
