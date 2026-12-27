import { pixelArt } from "@matter/ui";
import type { Moment } from "./quasar-lobes.ts";
import type { Eye, View, Way } from "./quasar-view.ts";
import { layered, noise, smooth } from "./scene-noise.ts";

const { hash } = pixelArt;

/** How much of a lobe's length its jet is seen along, when it has just broken out and once
 * the lobe is large: farther out it is lost in the lobe. */
const SEEN = { young: 1, grown: 0.6 } as const;
/** How many knots a jet has, and how many ticks one takes from the heart to its end. */
const KNOTS = { many: 13, runs: 3600 } as const;

/** The haze about a jet is laid once in so many steps along it. */
const HAZE = 4;

/** Where a lobe lies along its jet now: how far from the heart its gas begins, and its front. */
export interface Span {
  base: number;
  front: number;
}

/** How far a jet strays aside at a share of its lobe's length. */
function strays(path: readonly number[], along: number): number {
  const at = Math.min(path.length - 1.001, Math.max(0, along * 20));
  const k = Math.floor(at);
  return (path[k] as number) + ((path[k + 1] as number) - (path[k] as number)) * (at - k);
}

/** Draws one jet: a rope of gas at nearly the speed of light, wound of a few strands, uneven
 * and knotted where it shocks. `from` is how far its tail has come, once it has stopped.
 * `put` gets each bit of its light, and how far from the heart it is. */
export function lightJet(
  { width, height, lens }: View,
  { cx, cy, away }: Eye,
  { dx, dy, aside: across, toward }: Way,
  { base, front }: Span,
  [a, b, by]: readonly [Moment, Moment, number],
  {
    seed,
    bright,
    mirror,
    from,
    tick,
  }: { seed: number; bright: number; mirror: 1 | -1; from: number; tick: number },
  put: (at: number, much: number, far: number) => void,
) {
  const long = front - base;
  const grown = smooth(1.5, 7, front);
  const end = base + (SEEN.young + (SEEN.grown - SEEN.young) * grown) * long;
  const start = Math.max(0.03, from * front);
  if (bright <= 0 || end <= start) return;
  const run = (tick % KNOTS.runs) / KNOTS.runs;
  const knots = Array.from({ length: KNOTS.many }, (_, k) => {
    // They stand unevenly, and drift outward; each is lost at the end and starts again.
    const at = (hash(k, seed) * 0.6 + k / KNOTS.many + run) % 1;
    return {
      at: at ** 1.25,
      strong: (0.35 + 2.2 * hash(k, seed + 5) ** 3) * smooth(0, 0.08, at) * smooth(1, 0.8, at),
      wide: 0.007 + 0.018 * hash(k, seed + 9),
    };
  });
  let turns = 0;
  for (let s = start; s < end; ) {
    const near = away - s * toward;
    // It has gone past us.
    if (near < away * 0.12) return;
    const scale = lens / near;
    const share = s / end;
    const along = (s - base) / long;
    const off =
      mirror *
        long *
        (strays(a.path, along) * (1 - by) + strays(b.path, along) * by) *
        smooth(-0.1, 0.12, along) +
      // It begins to swing, more the farther it has come.
      0.9 * share * (0.12 + share) * (layered(share * 4.2 + seed, 1, 256, 3, 101) - 0.5);
    let much = 0.3 + 1.1 * noise(share * 21 + seed * 3, 2, 256, 103) ** 4;
    for (const { at, strong, wide } of knots) {
      // Steep in front, where the gas piles up, and drawn out behind.
      const apart = (share - at) / (wide * (share > at ? 0.5 : 1.9));
      if (apart * apart < 7) much += strong * Math.exp(-apart * apart);
    }
    much *= bright * smooth(0, 0.04, share) * (1 - smooth(0.6, 1, share)) * 1.35;
    const wide = (0.007 + 0.03 * s ** 0.7) * scale;
    const step = Math.max(0.5, Math.min(1.5, wide * 0.22)) / (scale * across);
    const [px, py] = [cx + dx * s * across * scale, cy + dy * s * across * scale];
    // Strands wind round it, each lit where it comes to the front, with a haze about them.
    const turn = 2.6 * Math.log(s + 0.05) * 3 + 2.4 * noise(s * 2 + seed, 4, 256, 105);
    for (let strand = 0; strand < 4; strand++) {
      const hazy = strand === 3;
      // The haze is so wide that a few places along it are enough.
      if (hazy && turns++ % HAZE !== 0) continue;
      const round = turn + strand * 2.3 + seed;
      const out = hazy ? 0 : Math.sin(round) * wide * 0.62;
      const lit = hazy ? 0.32 * HAZE : 0.36 + 0.3 * Math.cos(round);
      const own = Math.max(0.6, hazy ? wide : wide * 0.3);
      // As thin as a pixel it is as bright, and no brighter than so.
      const bit = (much * lit * step * scale * across) / (own * (hazy ? 1.1 : 0.75) + 0.35);
      const [x, y] = [px - dy * (off * scale + out), py + dx * (off * scale + out)];
      const reach = Math.ceil(own * 1.9);
      for (let j = Math.floor(y) - reach; j <= y + reach; j++)
        for (let i = Math.floor(x) - reach; i <= x + reach; i++) {
          if (i < 0 || j < 0 || i >= width || j >= height) continue;
          const far = ((i + 0.5 - x) ** 2 + (j + 0.5 - y) ** 2) / (own * own);
          if (far < 3.6) put(j * width + i, bit * Math.exp(-far), s);
        }
    }
    s += step;
  }
}
