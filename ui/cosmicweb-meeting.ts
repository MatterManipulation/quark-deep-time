import type { Way } from "./cosmicweb-eye.ts";
import { GRID, PARCELS, SIZE } from "./cosmicweb-gravity.ts";
import { nearer } from "./cosmicweb-halos.ts";
import { noise, once, smooth } from "./scene-noise.ts";
import type { Steps } from "./steps.ts";

/** Two clusters of this universe fall towards each other all day. The matter of their hearts
 * began within so far of these two places. */
const BEGAN: readonly Way[] = [
  [50.6, 26.9, 44.4],
  [45.6, 18.1, 41.9],
];
const WITHIN = 3;
/** Which parcels began there. */
const hearts = once(() =>
  BEGAN.map((place) => {
    const wide = SIZE / GRID;
    const parcels: number[] = [];
    const [x0, y0, z0] = place.map((c) => Math.floor((c - WITHIN) / wide)) as [
      number,
      number,
      number,
    ];
    const across = Math.ceil((2 * WITHIN) / wide) + 1;
    for (let z = z0; z < z0 + across; z++)
      for (let y = y0; y < y0 + across; y++)
        for (let x = x0; x < x0 + across; x++) {
          const off = [x, y, z].map((k, axis) => (k + 0.5) * wide - (place[axis] as number));
          if (Math.hypot(...off) < WITHIN) parcels.push((z * GRID + y) * GRID + x);
        }
    return parcels;
  }),
);
/** Where both hearts are, in the middle of what began there. */
export const heartsOf = (at: Float32Array): readonly Way[] =>
  hearts().map((parcels, k) => {
    const from = BEGAN[k] as Way;
    return from.map((c, axis) => {
      const off = parcels.map((i) => nearer((at[i * 3 + axis] as number) - c));
      return c + (off.sort((a, b) => a - b)[off.length >> 1] as number);
    }) as unknown as Way;
  });

/** Where they meet, and the way the lighter one falls. */
const MEET: Way = [46.9, 26.4, 42.7];
const FALLS: Way = [0.66, 0.41, -0.63];

/** How the gas that is struck between them shines at an hour: how brightly, 0 to 1, and how
 * far out its front has run, in millions of parsecs over h. */
export interface Shock {
  much: number;
  out: number;
}
/** How many times brighter the front makes gas, and how much of that is left aside of the
 * way they fall; how many times brighter all is where they struck, and how far about. */
const FRONT = { much: 40, aside: 0.35 } as const;
const HEART = { much: 9, wide: 1.1 } as const;
/** How far ahead of the front gas begins to shine, and how far behind it dies down. */
const [RISES, TRAILS] = [0.35, 0.8] as const;
/** How far strands are ahead of one another or behind, and how unevenly they shine. */
const [TORN, UNEVEN] = [1.3, 0.75] as const;

/** How many times brighter each parcel's gas is for being struck as two clusters fall
 * through each other, as in the Bullet cluster (Markevitch and others 2002), or nothing at
 * another hour. A front runs out both ways along the thread they fell down. It has no shape
 * of its own: strand by strand, gas shines up as it passes. */
export function* struckBy({ much, out }: Shock, at: Float32Array): Steps<Float32Array | undefined> {
  if (much <= 0) return undefined;
  const struck = new Float32Array(PARCELS);
  const reach = out + RISES * 2 + TORN;
  const [mx, my, mz] = MEET;
  const [fx, fy, fz] = FALLS;
  for (let i = 0; i < PARCELS; i++) {
    if (i % 16384 === 0) yield;
    const x = nearer((at[i * 3] as number) - mx);
    if (Math.abs(x) > reach) continue;
    const y = nearer((at[i * 3 + 1] as number) - my);
    const z = nearer((at[i * 3 + 2] as number) - mz);
    const far = Math.sqrt(x * x + y * y + z * z);
    if (far > reach) continue;
    // What began side by side is a strand, and is struck alike.
    const [a, b, c] = [i % GRID, Math.floor(i / GRID) % GRID, Math.floor(i / GRID ** 2)];
    const strand = noise((a + c * 0.7) * 0.31, (b - c * 0.6) * 0.31, 256, 61);
    const past = out + (strand - 0.5) * TORN - far;
    const front = past < 0 ? Math.exp(-((past / RISES) ** 2)) : Math.exp(-past / TRAILS);
    const along = ((x * fx + y * fy + z * fz) / (far + 0.3)) ** 2;
    const own = noise((a - c * 0.5) * 0.47 + 50, (b + c * 0.8) * 0.47, 256, 67);
    struck[i] =
      much *
      (1 - UNEVEN + UNEVEN * 2 * smooth(0.35, 0.8, own)) *
      (FRONT.much * front * (FRONT.aside + (1 - FRONT.aside) * along) +
        HEART.much * Math.exp(-((far / HEART.wide) ** 2)));
  }
  return struck;
}
