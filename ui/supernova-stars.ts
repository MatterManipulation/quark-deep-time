import { pixelArt } from "@matter/ui";
import { smooth } from "./scene-noise.ts";
import type { Glints } from "./supernova-glints.ts";
import { EMBER, GOLD, KINDS, type Level, type Light } from "./supernova-sheet.ts";

const { hash } = pixelArt;

/** A star of the sky behind. */
export interface Star {
  x: number;
  y: number;
  kind: number;
  bright: number;
}
/** What may hide one: a ball, by its middle and radius in pixels. */
export interface Ball {
  x: number;
  y: number;
  radius: number;
}

/** From one glow of a star to its next, and how long one lasts, in ticks: the least, and how
 * much more it may be. */
const RESTS = [150, 420] as const;
const LASTS = [22, 38] as const;
/** The share of its times that a star glows. */
const OFTEN = 0.75;
/** Gas as bright as this drowns them. */
const DROWNS = 0.9;

/** Now and then a giant dies far away: about how many ticks apart, how long it takes to flare
 * up and to fade, and how bright each pixel along its four rays is. */
const FAR = { rests: 1500, flares: 18, fades: 190, rays: [2.6, 0.95, 0.42, 0.16] } as const;

const RAYS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

/** Stars that glow a little now and then, each in its own time. */
export function starsOf(stars: readonly Star[], width: number) {
  const all = stars.map((star, k) => ({
    ...star,
    x: Math.floor(star.x),
    y: Math.floor(star.y),
    rests: RESTS[0] + RESTS[1] * hash(k, 211),
    beat: hash(k, 212),
  }));
  return ({ levels }: Light, tick: number, ball: Ball, glints: Glints) => {
    const { wide, light } = levels[0] as Level;
    /** How well a star is seen through what lies before it. */
    const seen = ({ x, y }: { x: number; y: number }) => {
      if (Math.hypot(x - ball.x, y - ball.y) < ball.radius) return 0;
      // Beside it, for its own light is not in its way.
      const from = (y * wide + (x + 3 < width ? x + 3 : x - 3)) * KINDS;
      let sum = 0;
      for (let kind = 0; kind < KINDS; kind++) sum += light[from + kind] as number;
      return Math.max(0, 1 - sum / DROWNS);
    };
    for (let k = 0; k < all.length; k++) {
      const star = all[k] as (typeof all)[number];
      const time = tick / star.rests + star.beat;
      const nth = Math.floor(time);
      const seed = nth % 65536;
      const lasts = LASTS[0] + LASTS[1] * hash(k, seed + 7);
      const since = (time - nth) * star.rests - (star.rests - lasts) * hash(k, seed + 3);
      if (since <= 0 || since >= lasts || hash(k, seed) > OFTEN) continue;
      const at = since / lasts;
      const rises = smooth(0, 0.4, at) * smooth(1, 0.4, at);
      // Many faint, and a few strong.
      const strong = hash(k, seed + 11) ** 3;
      const gives = rises * (0.16 + 0.35 * star.bright + 0.95 * strong) * seen(star);
      if (gives < 0.01) continue;
      glints.add(star.x, star.y, star.kind, gives);
      if (gives < 0.4) continue;
      for (const [dx, dy] of RAYS)
        glints.add(star.x + dx, star.y + dy, star.kind, (gives - 0.4) * 0.5);
    }
    const nth = Math.floor(tick / FAR.rests);
    const seed = nth % 65536;
    const lasts = FAR.flares + FAR.fades;
    const since = tick - nth * FAR.rests - (FAR.rests - lasts) * hash(seed, 221);
    if (since <= 0 || since >= lasts) return;
    // The first of a few places where it can be seen.
    for (let k = 0; k < 12; k++) {
      const star = all[Math.floor(hash(seed, 222 + k) * all.length)];
      if (!star || seen(star) < 0.8) continue;
      const faded = Math.max(0, since - FAR.flares) / FAR.fades;
      const gives = smooth(0, FAR.flares, since) * (1 - faded) ** 2;
      const redder = smooth(0.1, 0.7, faded);
      for (const [far, own] of FAR.rays.entries())
        for (const [dx, dy] of far === 0 ? [[0, 0] as const] : RAYS) {
          const [x, y] = [star.x + dx * far, star.y + dy * far];
          glints.add(x, y, GOLD, gives * own * (1 - 0.7 * redder));
          glints.add(x, y, EMBER, gives * own * 0.7 * redder);
        }
      return;
    }
  };
}
