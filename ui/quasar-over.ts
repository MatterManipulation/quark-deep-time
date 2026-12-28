import type { Color } from "./quasar-inks.ts";

/** How many numbers a pixel's light has: three colours, and how much dust is before it. */
export const PARTS = 4;

/** A change of light too small to see. */
export const UNSEEN = 0.004;

/** What one thing that lives has laid over the picture, until it is cleared and laid anew. */
export interface Patch {
  clear(): void;
  add(at: number, much: number, color: Color): void;
  /** Lights a point between four pixels, so that it glides. */
  drop(x: number, y: number, much: number, color: Color): void;
  /** Gives a pixel so much more of the light it has, or less. */
  gain(at: number, much: number): void;
  /** Puts so much dust before a pixel. */
  shade(at: number, much: number): void;
}

/** What lives in the picture, laid over it: only the pixels it changes are painted. */
export interface Over {
  /** The light of the picture as it is painted now, and what is laid over it, `PARTS`
   * numbers a pixel. */
  base: Float32Array;
  extra: Float32Array;
  patch(): Patch;
  /** Takes each pixel that has changed by what can be seen since it was last taken. */
  settle(paint?: (at: number) => void): void;
}

export function overOf(width: number, height: number, dark: boolean): Over {
  const size = width * height;
  const base = new Float32Array(size * PARTS);
  const extra = new Float32Array(size * PARTS);
  /** How much light lay on each pixel in all when it was last taken. */
  const taken = new Float32Array(size);
  /** The pixels that have changed, and the turn each last did in. */
  const changed: number[] = [];
  const turns = new Uint32Array(size);
  let turn = 1;
  const lay = (at: number, r: number, g: number, b: number, dust: number) => {
    const o = at * PARTS;
    extra[o] = (extra[o] as number) + r;
    extra[o + 1] = (extra[o + 1] as number) + g;
    extra[o + 2] = (extra[o + 2] as number) + b;
    extra[o + 3] = (extra[o + 3] as number) + dust;
    if (turns[at] === turn) return;
    turns[at] = turn;
    changed.push(at);
  };
  const patch = (): Patch => {
    /** Which pixels it lies on, and what each has got, `PARTS` numbers a pixel: the first
     * `many` of the lists, which are kept, since it is laid anew so often. */
    const pixels: number[] = [];
    const light: number[] = [];
    let many = 0;
    const put = (at: number, r: number, g: number, b: number, dust: number) => {
      const n = many * PARTS;
      pixels[many++] = at;
      light[n] = r;
      light[n + 1] = g;
      light[n + 2] = b;
      light[n + 3] = dust;
      lay(at, r, g, b, dust);
    };
    const add: Patch["add"] = (at, much, color) =>
      put(at, much * color[0], much * color[1], much * color[2], 0);
    const gain: Patch["gain"] = (at, much) => {
      const o = at * PARTS;
      const [r, g, b] = [base[o] as number, base[o + 1] as number, base[o + 2] as number];
      put(at, much * r, much * g, much * b, 0);
    };
    return {
      clear() {
        for (let k = 0; k < many; k++) {
          const n = k * PARTS;
          const [r, g, b] = [light[n] as number, light[n + 1] as number, light[n + 2] as number];
          lay(pixels[k] as number, -r, -g, -b, -(light[n + 3] as number));
        }
        many = 0;
      },
      add,
      drop(x, y, much, color) {
        const i = Math.floor(x - 0.5);
        const j = Math.floor(y - 0.5);
        if (i < 0 || j < 0 || i >= width - 1 || j >= height - 1) return;
        const fx = x - 0.5 - i;
        const fy = y - 0.5 - j;
        const at = j * width + i;
        add(at, much * (1 - fx) * (1 - fy), color);
        add(at + 1, much * fx * (1 - fy), color);
        add(at + width, much * (1 - fx) * fy, color);
        add(at + width + 1, much * fx * fy, color);
      },
      gain,
      shade(at, much) {
        // On paper dust is an ink of its own.
        if (!dark) return put(at, 0, 0, 0, much * 0.7);
        const o = at * PARTS;
        const [r, g, b] = [base[o] as number, base[o + 1] as number, base[o + 2] as number];
        // It stops blue light before red.
        put(at, -0.66 * much * r, -0.86 * much * g, -much * b, 0);
      },
    };
  };
  return {
    base,
    extra,
    patch,
    settle(paint) {
      for (const at of changed) {
        const o = at * PARTS;
        // Its dust counts too, and more dust is less light.
        const now =
          (extra[o] as number) +
          (extra[o + 1] as number) +
          (extra[o + 2] as number) -
          (extra[o + 3] as number);
        if (paint && Math.abs(now - (taken[at] as number)) < UNSEEN) continue;
        taken[at] = now;
        paint?.(at);
      }
      changed.length = 0;
      turn++;
    },
  };
}
