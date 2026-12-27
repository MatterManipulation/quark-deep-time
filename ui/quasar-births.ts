import { pixelArt } from "@matter/ui";
import type { Way } from "./quasar-view.ts";
import { noise, smooth } from "./scene-noise.ts";

const { seeded } = pixelArt;

/** Where the near lobe runs into a cloud of cold gas: how far along the jet and how far
 * aside, in shares of the lobe's fullest reach, and how the cloud's struck side lies. */
const CLOUD = { along: 0.47, aside: 0.115, long: 0.24, lean: -0.12 } as const;

/** One bright young star cluster: how far along the near jet and aside of it, in shares of
 * its fullest reach, and when in the birth it lights up, 0 to 1. */
interface Birth {
  along: number;
  aside: number;
  bright: number;
  when: number;
}

/** How many knots of new stars there are, and how many stars. */
const [KNOTS, STARS] = [26, 900] as const;

/** The stars born where the lobe squeezes the cloud, as beside Centaurus A's jet: knots of
 * blue strung unevenly along the struck side, each trailing off the way it was blown. */
export function birthsOf(): Birth[] {
  const next = seeded(0x4c0b);
  const bell = () => next() + next() + next() - 1.5;
  const knots = Array.from({ length: KNOTS }, () => {
    // They crowd toward the end that was struck first.
    const along = 2 * next() ** 1.35 - 1;
    const bow = 0.05 * along * along + 0.05 * (noise(along * 3 + 20, 7, 256, 127) - 0.5);
    const off = 0.075 * next() ** 2.5;
    return {
      along,
      off: off + bow,
      rich: 0.15 + next() ** 2.2,
      wide: 0.004 + 0.011 * next() ** 2,
      trails: 0.02 + 0.07 * next() ** 2,
    };
  });
  const births: Birth[] = [];
  for (const { along, off, rich, wide, trails } of knots) {
    for (let n = Math.round((STARS * rich) / KNOTS); n > 0; n--) {
      const far = trails * next() ** 2.4;
      const a = CLOUD.along + CLOUD.long * 0.5 * along + bell() * wide * 1.5 + (off + far) * 0.7;
      const b = CLOUD.aside + CLOUD.lean * CLOUD.long * 0.5 * along + bell() * wide + off + far;
      births.push({
        along: a,
        aside: b,
        bright: 0.12 + 1.5 * next() ** 9,
        when: Math.min(0.88, 0.5 * (along * 0.5 + 0.5) + 3 * far + 0.14 * next()),
      });
    }
  }
  return births;
}

/** Where one of them is, once the lobe that made it lies along `way`. */
export function bornAt({ dx, dy, aside: across, toward, reach }: Way, { along, aside }: Birth) {
  const [a, b] = [along * reach, aside * reach];
  return { x: a * dx * across - b * dy, y: a * dy * across + b * dx, z: a * toward };
}

/** How bright one of them is when so many are born. */
export const lights = ({ bright, when }: Birth, born: number) =>
  bright * smooth(when, when + 0.12, born) * Math.min(1, born * 1.4);
