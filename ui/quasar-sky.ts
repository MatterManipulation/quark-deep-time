import { pixelArt } from "@matter/ui";
import type { View } from "./quasar-view.ts";
import { noise, smooth } from "./scene-noise.ts";
import type { Steps } from "./steps.ts";

const { seeded } = pixelArt;

/** What is so far away that it never moves, wherever the eye goes: the galaxies far behind
 * the cluster, and stars of its own that are adrift before them. */
export interface Sky {
  /** Old stars' light, young stars' light, and white light. */
  star: Float32Array;
  young: Float32Array;
  white: Float32Array;
  /** All its stars and its galaxies, for what lives in them. */
  stars: Lamp[];
  isles: (Lamp & { r: number })[];
}
/** A light in the sky: its pixel, how bright it is and whose light it has. */
export interface Lamp {
  x: number;
  y: number;
  bright: number;
  kind: "star" | "young" | "white";
}

/** The rows at the top that nothing bright stands in: the window's buttons are there. */
export const QUIET = 16;

export interface Island {
  /** The radius that holds half its light, how flat it looks and how it leans. */
  r: number;
  flat: number;
  lean: number;
  /** An old ball of stars, or a young disc with arms. */
  young: boolean;
  bright: number;
  seed: number;
}

/** The larger galaxies of the cluster, about its great one: where, aside and down from its
 * heart and behind it, how large in its half-light radii, and how flat. */
export const MEMBERS: readonly (Island & { x: number; y: number; z: number })[] = [
  { x: -14.5, y: -21, z: 26, r: 0.55, flat: 0.72, lean: 0.5, young: false, bright: 0.95, seed: 1 },
  { x: 20, y: 8.5, z: 9, r: 0.66, flat: 0.32, lean: -0.42, young: true, bright: 1, seed: 2 },
  { x: 10.5, y: 15, z: 24, r: 0.36, flat: 0.86, lean: 1.2, young: false, bright: 0.9, seed: 3 },
  { x: -7, y: -30, z: 40, r: 0.42, flat: 0.55, lean: -0.9, young: false, bright: 0.75, seed: 4 },
  { x: 31, y: -2, z: 38, r: 0.36, flat: 0.8, lean: 0.3, young: false, bright: 0.8, seed: 5 },
  { x: 24, y: 21, z: 33, r: 0.4, flat: 0.2, lean: 0.8, young: true, bright: 0.8, seed: 6 },
  { x: -28, y: -8, z: 36, r: 0.38, flat: 0.9, lean: 0, young: false, bright: 0.7, seed: 7 },
  { x: -1, y: 17, z: 30, r: 0.24, flat: 0.6, lean: 2, young: false, bright: 0.75, seed: 8 },
  { x: 7.5, y: 6.5, z: 14, r: 0.17, flat: 0.75, lean: 0.4, young: false, bright: 0.85, seed: 9 },
  { x: -9, y: -6.5, z: 11, r: 0.15, flat: 0.6, lean: 0.9, young: false, bright: 0.85, seed: 10 },
];

/** Draws a galaxy `r` pixels large: `put` gets the light of its old stars and of its young. */
export function lay(
  { width, height }: { width: number; height: number },
  { x, y, r }: { x: number; y: number; r: number },
  { flat, lean, young, bright, seed }: Island,
  put: (at: number, star: number, young: number) => void,
) {
  const [c, s] = [Math.cos(lean), Math.sin(lean)];
  const reach = Math.ceil(r * (young ? 3.4 : 6)) + 1;
  const calm = y < QUIET ? 0.4 : 1;
  const [top, foot] = [Math.max(0, Math.floor(y - reach)), Math.min(height, y + reach)];
  const [left, right] = [Math.max(0, Math.floor(x - reach)), Math.min(width, x + reach)];
  for (let j = top; j < foot; j++)
    for (let i = left; i < right; i++) {
      const [dx, dy] = [i + 0.5 - x, j + 0.5 - y];
      const [a, b] = [dx * c + dy * s, (dy * c - dx * s) / flat];
      const far = Math.hypot(a, b) / r;
      if (!young) {
        if (far < 6)
          put(
            j * width + i,
            bright * calm * 0.42 * Math.exp(-3.2 * ((far + 0.02) ** 0.5 - 1)) * smooth(6, 3, far),
            0,
          );
        continue;
      }
      if (far > 3.4) continue;
      const turn = Math.atan2(b, a);
      // Too small to show its arms, it is all one glow.
      const large = smooth(3, 6, r);
      const arms =
        1 + large * (0.75 * Math.cos(2 * turn - 5.2 * Math.log(far + 0.2) + seed) - 0.45);
      const mottle = 1 + large * (noise((a / r) * 4 + 90, (b / r) * 4 + 90, 256, 63) - 0.5);
      const disc = Math.exp(-1.5 * far) * Math.max(0.12, arms) * mottle * smooth(3.4, 2, far);
      const heart = Math.exp(-((far / 0.32) ** 1.3));
      put(j * width + i, bright * calm * (0.95 * heart + 0.16 * disc), bright * calm * 0.62 * disc);
    }
}

/** The galaxies far behind come in groups, and most are tiny. */
function* scatter(view: View, sky: Sky): Steps<void> {
  const { width, height } = view;
  const next = seeded(0x71c3);
  for (let n = Math.round((width * height) / 2000); n > 0; n--) {
    if (n % 12 === 0) yield;
    const [x, y, keep] = [next() * width, next() * height, next()];
    const crowd = smooth(0.35, 0.7, noise(x / 70 + 3, y / 70 + 3, 256, 61));
    const size = next();
    const [flat, lean, young, seed] = [0.22 + 0.7 * next(), next() * Math.PI, next(), next()];
    if (keep > 0.3 + 0.7 * crowd) continue;
    const r = 0.55 + 0.5 * size + 2.3 * size ** 9;
    const one = { r, flat, lean, young: young > 0.52, bright: 0.12 + 0.75 * next() ** 2.4, seed };
    sky.isles.push({ x, y, r, bright: one.bright, kind: one.young ? "young" : "star" });
    lay(view, { x, y, r }, one, (at, star, blue) => {
      sky.star[at] = (sky.star[at] as number) + star;
      sky.young[at] = (sky.young[at] as number) + blue;
    });
  }
}

/** Stars that some old collision threw out of their galaxies. */
function strew({ width, height }: View, sky: Sky) {
  const next = seeded(0x2e91);
  for (let n = Math.round((width * height) / 1500); n > 0; n--) {
    const [x, y] = [Math.floor(next() * width), Math.floor(next() * height)];
    const [size, warm] = [next(), next()];
    if (y < QUIET && size > 0.6) continue;
    const bright = Math.min(2.1, 0.05 * (1 - 0.9995 * size) ** -0.62);
    const kind = warm < 0.42 ? "star" : warm < 0.68 ? "young" : "white";
    const list = sky[kind];
    sky.stars.push({ x: x + 0.5, y: y + 0.5, bright, kind });
    const put = (dx: number, dy: number, by: number) => {
      const [i, j] = [x + dx, y + dy];
      if (i < 0 || j < 0 || i >= width || j >= height) return;
      list[j * width + i] = (list[j * width + i] as number) + by;
    };
    put(0, 0, bright);
    if (bright < 0.75) continue;
    // A telescope's mirror gives the brightest a small cross.
    const long = bright > 1.9 ? 4 : bright > 1.3 ? 2 : 1;
    for (let k = 1; k <= long; k++)
      for (const [dx, dy] of [
        [k, 0],
        [-k, 0],
        [0, k],
        [0, -k],
      ] as const)
        put(dx, dy, (bright * 0.34) / k ** 1.5);
  }
}

export function* skyOf(view: View): Steps<Sky> {
  const make = () => new Float32Array(view.width * view.height);
  const sky: Sky = { star: make(), young: make(), white: make(), stars: [], isles: [] };
  yield* scatter(view, sky);
  strew(view, sky);
  return sky;
}
