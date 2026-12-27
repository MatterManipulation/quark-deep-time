import { pixelArt } from "@matter/ui";
import type { Inks } from "./moonbirth-inks.ts";
import { grained } from "./moonbirth-maps.ts";
import type { Moment } from "./moonbirth-story.ts";

const { seeded } = pixelArt;

/** One star to so many pixels. */
const APART = 620;
/** Pixels the stars go by as the eye turns by a radian. */
const SWEEP = 360;
/** Which way the dust lies, in radians. */
const LIES = 0.62;
/** Every so many pixels the glow is worked out, and drawn out between. */
const APACE = 4;

/** Behind it all: stars, which it tells of, and the dust that still filled the space between the worlds then, which
 * glows about the Sun in a long wedge as what is left of it does after dusk today. */
export function createSky(inks: Inks, width: number, height: number) {
  const { air, sun, star } = inks.lights;
  const next = seeded(0x57a2);
  const round = Math.ceil((2 * Math.PI * SWEEP) / width) * width;
  const stars: { x: number; own: number; bright: number; color: readonly number[] }[][] =
    Array.from({ length: height }, () => []);
  for (let n = 0; n < (round * height) / APART; n++) {
    const warm = next();
    stars[Math.floor(next() * height)]?.push({
      x: next() * round,
      own: n,
      bright: 0.05 + 0.8 * next() ** 9,
      color: warm > 0.75 ? sun : warm < 0.2 ? air : star,
    });
  }
  const [bx, by] = [-Math.sin(LIES), Math.cos(LIES)];
  return function row(
    light: Float32Array,
    y: number,
    now: Moment,
    glows: (x: number, star: number, bright: number, color: readonly number[]) => void,
  ) {
    const [sx, sy, sz] = now.sun;
    const v = (height / 2 - y) / height;
    // Fire near by drowns the faintest light.
    const dims = 1 - 0.55 * now.vapour;
    const glowAt = (x: number) => {
      const u = (x - width / 2) / height;
      const near = Math.min(1, (u * sx + v * sy + sz) / Math.sqrt(u * u + v * v + 1));
      const from = Math.sqrt(2 - 2 * near);
      const off = Math.abs((u - sx) * bx + (v - sy) * by);
      const band = 0.2 * Math.exp(-off / (0.16 + 0.16 * from)) + 0.075;
      return dims * band * Math.exp(-from * 1.1) * (1 + 0.12 * grained(x >> 2, y >> 2));
    };
    const warmth = Math.exp(-1.6 * Math.sqrt(2 - 2 * Math.min(1, sz)));
    let ahead = glowAt(0);
    for (let x = 0; x < width; x += APACE) {
      const glow = ahead;
      ahead = glowAt(x + APACE);
      const end = Math.min(width, x + APACE);
      for (let i = x; i < end; i++) {
        const own = glow + ((ahead - glow) * (i - x)) / APACE;
        light[i * 3] = own * (air[0] + (sun[0] - air[0]) * warmth);
        light[i * 3 + 1] = own * (air[1] + (sun[1] - air[1]) * warmth);
        light[i * 3 + 2] = own * (air[2] + (sun[2] - air[2]) * warmth);
      }
    }
    const turned = ((now.round * SWEEP) % round) + round;
    for (const { x, own, bright, color } of stars[y] ?? []) {
      const i = Math.floor((x + turned) % round);
      if (i >= width) continue;
      const seen = bright * (1 - 0.5 * now.vapour);
      glows(i, own, seen, color);
      for (let k = 0; k < 3; k++)
        light[i * 3 + k] = (light[i * 3 + k] as number) + seen * (color[k] as number);
    }
  };
}
