import { type Plate, plateOf } from "./quasar-plate.ts";
import { layered, noise, smooth } from "./scene-noise.ts";
import type { Steps } from "./steps.ts";

/** Gas far out in and round the galaxy, which only the engine's light sets glowing: how
 * brightly it glows once lit, and how far the light has to come to it and on to us. It lies
 * along the jets, one of which comes our way: the plate holds the plane they lie in. */
const GAS = { along: 6.6, across: 3.6, fine: 84, small: 56 } as const;

/** How wide each of the two cones is that the light comes out in, in radians either side of
 * the jets: dust round the engine stops the rest. */
const CONE = { full: 0.36, none: 0.68 } as const;

/** Gas drawn out of small galaxies that passed: each trail winds out from the heart, from
 * `out` at the angle `at`, by `winds` a radian, and is `wide` across. */
const TRAILS = [
  { at: 0.3, out: 1.35, winds: 0.7, wide: 0.2, bright: 0.3 },
  { at: 0.5, out: 2.9, winds: 0.95, wide: 0.42, bright: 0.85 },
  { at: -0.3, out: 4.6, winds: -0.8, wide: 0.6, bright: 0.55 },
  { at: 3.4, out: 1.5, winds: -0.6, wide: 0.26, bright: 0.6 },
  { at: 3.0, out: 2.9, winds: 0.85, wide: 0.46, bright: 0.85 },
  { at: 3.45, out: 4.7, winds: 0.6, wide: 0.6, bright: 0.6 },
] as const;

const ROUND = 2 * Math.PI;
/** An angle, the shorter way round. */
const turnTo = (angle: number) => angle - ROUND * Math.round(angle / ROUND);

export function* gasOf(small: boolean): Steps<Plate> {
  const per = small ? GAS.small : GAS.fine;
  const [wide, high] = [GAS.along, GAS.across].map((far) => Math.round(far * per) * 2) as [
    number,
    number,
  ];
  const plate = new Float32Array(wide * high * 2);
  for (let y = 0; y < high; y++) {
    if (y % 3 === 0) yield;
    for (let x = 0; x < wide; x++) {
      const [u, v] = [(x + 0.5 - wide / 2) / per, (y + 0.5 - high / 2) / per];
      const far = Math.hypot(u, v);
      const angle = Math.atan2(v, u);
      const off = Math.min(Math.abs(angle), Math.PI - Math.abs(angle));
      if (far > GAS.along || off > CONE.none + 0.25) continue;
      const broad = noise(u * 0.8 + 40, v * 0.8 + 40, 256, 81) - 0.5;
      const cone = smooth(CONE.none, CONE.full, off + 0.5 * broad);
      if (cone === 0) continue;
      const bent = layered(u * 1.3 + 60, v * 1.3 + 60, 256, 3, 87) - 0.5;
      let much = 0;
      for (const { at, out, winds, wide: across, bright } of TRAILS) {
        const turn = turnTo(angle - at);
        if (Math.abs(turn) >= 1.3) continue;
        const from = far - (out + winds * turn + (0.4 + 0.25 * out) * bent);
        much +=
          bright *
          Math.exp(-((from / (across * (1.2 + 1.5 * broad))) ** 2)) *
          smooth(1.3, 0.5, Math.abs(turn));
      }
      const o = (y * wide + x) * 2;
      plate[o + 1] = far * (1 + 0.5 * broad) + 0.25 * noise(u * 5 + 9, v * 5 + 9, 256, 83);
      const inner = 0.25 * Math.exp(-far / 1.4);
      if (much + inner < 0.02) continue;
      // Threads and knots: where two folds of the noise meet, a thread; finer ones on it.
      const [p, q] = [u * 2.4 + bent * 1.7 + 80, v * 2.4 - bent * 1.5 + 80];
      const fold = 1 - Math.abs(2 * layered(p, q, 256, 5, 91) - 1);
      const thread = smooth(0.84, 1, fold);
      const fine = 1 - Math.abs(2 * layered(p * 3.1 + 7, q * 3.1, 256, 3, 95) - 1);
      const knots = smooth(0.42, 0.75, layered(u * 7 + bent * 5 + 70, v * 7 + 70, 256, 4, 97));
      plate[o] =
        cone *
        smooth(GAS.across, GAS.across - 0.6, Math.abs(v)) *
        smooth(0.15, 0.5, far) *
        (much *
          (0.03 +
            0.95 * thread * (0.3 + 0.9 * knots) +
            0.6 * fine ** 9 * smooth(0.4, 0.8, fold) * (0.3 + knots) +
            0.13 * knots * smooth(0.55, 0.88, fold)) +
          inner * thread);
    }
  }
  return yield* plateOf(plate, wide, high, { parts: 2, fine: per });
}
