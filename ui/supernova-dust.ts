import { smooth } from "./scene-noise.ts";
import type { Moment } from "./supernova-day.ts";
import { noise3, slope, turned3, turnedValue3, value3 } from "./supernova-noise.ts";
import {
  EMBER,
  type Flash,
  GOLD,
  KINDS,
  type Lens,
  type Level,
  type Light,
  SEA,
} from "./supernova-sheet.ts";

/** How steeply the echo's bowl may run away from us before it has left the dust. */
const STEEP = [1.25, 2.3] as const;
/** Where we look through the dust round the living star, in radii of the oldest shell. */
const DEPTHS = [-0.16, -0.02, 0.12] as const;
/** The dust the star breathed out, coarse to fine: how many banks round it, and how many
 * for each time as far out. Banks run round the star, for it blew them off as shells. */
const BANKS = [
  { round: 1.5, out: 2.1, strength: 1 },
  { round: 3.4, out: 5.2, strength: 0.62 },
  { round: 7.6, out: 12, strength: 0.42 },
  { round: 17, out: 25, strength: 0.29 },
  { round: 39, out: 56, strength: 0.2 },
] as const;

/** How thick the dust is at a place, 0 to about 1. It is alike at every distance, as its
 * star breathed it out in the same way all along. */
function thickAt(x: number, y: number, z: number): number {
  const often = 2.4 / Math.sqrt(x * x + y * y + z * z + 0.0004);
  noise3(x * often, y * often, z * often, 60);
  const bend = 0.42 / often;
  const bx = x + bend * (slope[0] as number);
  const by = y + bend * (slope[1] as number);
  const bz = z + bend * (slope[2] as number);
  const far = Math.sqrt(bx * bx + by * by + bz * bz) + 1e-4;
  const age = Math.log(far);
  const nx = bx / far;
  const ny = by / far;
  const nz = bz / far;
  let sum = 0;
  for (let k = 0; k < BANKS.length; k++) {
    const { round, out, strength } = BANKS[k] as (typeof BANKS)[number];
    const own = value3(
      nx * round + age * out * 0.8,
      ny * round - age * out * 0.6,
      nz * round,
      61 + k,
    );
    sum += strength * own;
    // Little in a bank's gaps, whatever the finer ones do.
    if (k === 1 && sum < -0.08) return 0;
  }
  return smooth(-0.04, 0.72, sum);
}

/** Dust lit less than this is left out. */
const FAINTEST = 0.028;

/** Finds how thick the dust is at a place as the eye sees it, in shares of its size. */
const seenBy = ({ turn, tilt }: Lens) => {
  const [ct, st, cl, sl] = [Math.cos(turn), Math.sin(turn), Math.cos(tilt), Math.sin(tilt)];
  return (x: number, y: number, z: number) => {
    const deep = z * cl - y * sl;
    return thickAt(x * ct - deep * st, y * cl + z * sl, deep * ct + x * st);
  };
};

/** Lights the dust on rows `from` to `to` of the second level by the star that breathed it
 * out, and the plume it lets go before the end. */
export function shineDust(
  from: number,
  to: number,
  { dust, starlight, solid, plume, plumes, hour }: Moment,
  lens: Lens,
  unit: number,
  ball: number,
  { levels }: Light,
) {
  const { wide, by, light } = levels[1] as Level;
  const size = dust * unit;
  const thick = seenBy(lens);
  const hides = ball / size;
  for (let row = from; row < to; row++)
    for (let k = 0; k < wide; k++) {
      const x = (k * by - lens.x) / size;
      const y = (row * by - lens.y) / size;
      const flat = x * x + y * y;
      const at = (row * wide + k) * KINDS;
      for (const z of DEPTHS) {
        const far = flat + z * z;
        // None lies in the star, and what is behind it is hidden.
        const open =
          hides > 0
            ? 1 -
              solid * (1 - smooth(0.92, z < 0 ? 1.03 : 1.25, Math.sqrt(z < 0 ? flat : far) / hides))
            : 1;
        const starlit = (open * starlight * 0.035) / (0.05 + far);
        if (starlit < FAINTEST) continue;
        const own = thick(x, y, z);
        const lit = starlit * own;
        // Thin dust, and dust deep within, is seen in redder light.
        const red = Math.max(smooth(0.6, 0.16, own), smooth(0.2, 0.02, far) * 0.8);
        light[at + EMBER] = (light[at + EMBER] as number) + lit * (0.2 + 0.8 * red);
        light[at + GOLD] = (light[at + GOLD] as number) + lit * (1 - 0.92 * red);
      }
      if (plumes > 0.01) {
        const lit = plumes * plumeAt(x / hides, y / hides, plume, hour);
        if (lit <= FAINTEST) continue;
        light[at + EMBER] = (light[at + EMBER] as number) + lit;
        light[at + GOLD] = (light[at + GOLD] as number) + Math.max(0, lit - 0.42) * 1.3;
      }
    }
}

/** Which way the plume goes, and how wide it is where it leaves the star and for each radius
 * farther out. */
const GOES = [0.74, -0.673] as const;
const [NARROW, SPREADS] = [0.1, 0.3] as const;

/** How bright the plume is at a place, in the star's radii, once it has risen so far. */
function plumeAt(x: number, y: number, risen: number, hour: number): number {
  const along = x * GOES[0] + y * GOES[1];
  if (along < 0.8 || along > risen + 0.5) return 0;
  const across = y * GOES[0] - x * GOES[1];
  const wide = NARROW + SPREADS * (along - 0.9);
  if (Math.abs(across) > 2.4 * wide + 0.2) return 0;
  // It rolls as it climbs.
  const climbs = 0.35 * hour;
  turned3(x * 2.6, y * 2.6, climbs, 19);
  const s = along + 0.2 * (slope[0] as number);
  const q = across + 0.2 * (slope[1] as number);
  let curls = 0;
  let size = 1;
  for (let k = 0; k < 4; k++) {
    const often = 4.2 * 2.1 ** k;
    curls +=
      size *
      (Math.abs(turnedValue3((s - 0.5 * risen) * often, q * often, climbs * (k + 1), 20 + k)) -
        0.15);
    size *= 0.62;
  }
  const body =
    smooth(risen + 0.1, risen - 0.35, s) *
    Math.exp(-((q / wide) ** 2)) *
    smooth(0.9, 1.02, Math.hypot(x, y));
  const solid = body - 0.34 + 0.9 * curls;
  return solid <= 0
    ? 0
    : (smooth(0, 0.35, solid) * (0.35 + 0.9 * Math.max(0, curls + 0.12))) / along;
}

/** Lights the thinnest dust on rows `from` to `to` of the second level by the echo of the
 * flash. That reaches us from wherever the way round by the dust is longer by the same
 * amount: a bowl with the star at its focus, which opens as time goes by. */
export function shineSmoke(
  from: number,
  to: number,
  { dust, echo, echoes, solid }: Moment,
  lens: Lens,
  unit: number,
  ball: number,
  { levels }: Light,
) {
  const { wide, by, light } = levels[1] as Level;
  const size = dust * unit;
  const thick = seenBy(lens);
  const hides = ball / size;
  for (let row = from; row < to; row++)
    for (let k = 0; k < wide; k++) {
      const x = (k * by - lens.x) / size;
      const y = (row * by - lens.y) / size;
      const flat = x * x + y * y;
      const steep = Math.sqrt(flat) / echo;
      if (steep > STEEP[1]) continue;
      const z = (flat / echo - echo) / 2;
      const far = flat + z * z;
      const open = 1 - solid * (1 - smooth(0.92, 1.25, Math.sqrt(z < 0 ? flat : far) / hides));
      const glow = (smooth(STEEP[1], STEEP[0], steep) * open * echoes * 0.045) / (0.07 + far);
      if (glow < FAINTEST) continue;
      const own = thick(x, y, z);
      const lit = glow * own;
      const at = (row * wide + k) * KINDS;
      const red = Math.max(smooth(0.6, 0.16, own), smooth(0.25, 0.03, far) * 0.9);
      const cold = smooth(0.1, 0.5, far) * 0.7;
      light[at + EMBER] = (light[at + EMBER] as number) + lit * (0.2 + 0.8 * red);
      light[at + GOLD] = (light[at + GOLD] as number) + lit * (1 - 0.9 * red) * (1 - cold);
      light[at + SEA] = (light[at + SEA] as number) + lit * cold;
    }
}

interface Wind {
  out: number;
  turn: number;
  tilt: number;
  broad: number;
  fine: number;
  shine: readonly number[];
  /** Where it is torn, or its folds there would lie level, one above another. */
  torn?: Flash["torn"];
}

/** The dust that the flash lights brightly: the gas of a star's older winds, crumpled into
 * sheets as that of the blast will be. How far out each lies, in shares of the whole, which
 * way it is turned, how far its flows have carried it, and how brightly each kind shines. */
export const WINDS: readonly Wind[] = [
  { out: 0.3, turn: 2.2, tilt: 0.5, broad: 0.5, fine: 0.35, shine: [1.5, 0.8, 0.1, 0] },
  {
    out: 0.47,
    turn: 5.3,
    tilt: 0.2,
    broad: 0.42,
    fine: 0.5,
    shine: [1.2, 1, 0.2, 0],
    torn: [0.35, -0.83, 0.42],
  },
  { out: 0.66, turn: 4.1, tilt: -0.6, broad: 0.5, fine: 0.5, shine: [0.8, 1.2, 0.4, 0] },
  { out: 0.86, turn: 3.3, tilt: 0.7, broad: 0.4, fine: 0.6, shine: [0.7, 1.2, 0.6, 0] },
  { out: 1.1, turn: 0.9, tilt: 1.1, broad: 0.5, fine: 0.6, shine: [0.5, 1.2, 0.8, 0] },
];
