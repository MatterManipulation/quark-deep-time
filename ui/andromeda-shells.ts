import { pixelArt } from "@matter/ui";
import { cross, swinging, TRIANGULUM, type Vector } from "./andromeda-tide.ts";
import { sweep } from "./grain.ts";
import { smooth } from "./noise.ts";

const { hash, seeded } = pixelArt;

/** What becomes of Triangulum once it has come apart. Each of its stars falls almost
 * straight through the new heart and swings back and forth on its own, and where many
 * turn back at once they stand as a shell, as round NGC 474 (Quinn 1984). Nothing here
 * is an arc: the edges are only where the stars are. */

/** Its stars, in the three pieces it falls in. A piece that holds together longer is
 * slowed by the halo, so it swings less far, and comes loose later and a little off the
 * line: `share` of the stars; how far out they turn back and how much that differs, in
 * kiloparsecs; when it comes loose, in billions of years; how far off the line it falls,
 * and how wide it fans out about that, in radians; and how stirred its stars are: the
 * more, the softer its edges. */
const PIECES = [
  { share: 0.5, out: 35, differ: 8.5, loose: 0, up: 0.05, over: 0.05, wide: 0.42, stir: 0.4 },
  { share: 0.32, out: 27, differ: 6, loose: 0.19, up: -0.6, over: 0.3, wide: 0.5, stir: 1.4 },
  { share: 0.18, out: 20, differ: 5, loose: 0.4, up: 0.6, over: -0.3, wide: 0.6, stir: 0.7 },
] as const;
const STARS = 120000;
/** How long they are taken to have swung as Triangulum comes apart, so that several
 * shells stand when they first show, and how much slower they swing than they would: at
 * full speed the shells would run outward like rings on water. */
const [BEGUN, PACE] = [0.84, 0.045] as const;
/** How far apart their paces drift in a billion years, in billions of years of swing: so
 * an edge slowly comes undone where it stands. */
const STRAYS = 0.0065;
/** The new galaxy's pull is a little flattened, along this line, so no shell is round. */
const [SHORT, FLAT] = [[0.35, 0.86, -0.37] as Vector, 0.12] as const;

/** The `star`th of numbers spread as evenly over 0–1 as they can be, in each of four ways
 * at once: stars thrown at random would be blotches. */
const evenly = (star: number, way: 0 | 1 | 2 | 3) => (0.5 + star * EVEN[way]) % 1;
const EVEN = [
  0.8566748838545029, 0.733891856627126, 0.6287067210378087, 0.5385972572236101,
] as const;
/** Two numbers spread as a bell from two spread evenly. */
const pair = (p: number, q: number): [number, number] => {
  const wide = Math.sqrt(-2 * Math.log(1 - 0.995 * p));
  return [wide * Math.cos(2 * Math.PI * q), wide * Math.sin(2 * Math.PI * q)];
};

/** Each star's own: how far out it turns back, when it came loose, how its pace strays,
 * which way it falls, which way and how far it was pushed aside, how much nearer it turns
 * for the flattened pull, how many stars it stands for, and whether those are young. */
interface Fallen {
  out: Float32Array;
  loose: Float32Array;
  strays: Float32Array;
  toward: Float32Array;
  aside: Float32Array;
  round: Float32Array;
  weight: Float32Array;
  young: Uint8Array;
}
let made: Fallen | undefined;
/** Its stars as they came loose: made once, and handing back often. */
function* fallen(): Generator<void, Fallen> {
  if (made) return made;
  const next = seeded(0x474);
  const bell = () => (next() + next() + next() + next() - 2) * 1.73;
  const d = TRIANGULUM.toward;
  const a = cross(d, [0, 0, 1]);
  const long = Math.hypot(...a);
  const over: Vector = [a[0] / long, a[1] / long, a[2] / long];
  const up = cross(over, d);
  const [out, loose] = [new Float32Array(STARS), new Float32Array(STARS)];
  const strays = Float32Array.from({ length: STARS }, () => STRAYS * bell());
  const [toward, aside] = [new Float32Array(STARS * 3), new Float32Array(STARS * 3)];
  const [round, weight] = [new Float32Array(STARS), new Float32Array(STARS)];
  const young = new Uint8Array(STARS);
  let [star, end] = [0, 0];
  for (const piece of PIECES) {
    end += piece.share * STARS;
    for (; star < Math.min(STARS, end); star++) {
      // Where it lay in Triangulum's disc says most of how it falls: from the far side
      // it swings wider and comes later, and from beside the middle it falls aside.
      const [lay, beside] = pair(evenly(star, 0), evenly(star, 1));
      const [above] = pair(evenly(star, 2), evenly(star, 3));
      out[star] = Math.min(60, Math.max(7, piece.out + piece.differ * (lay + 0.1 * bell())));
      loose[star] = piece.loose + 0.02 * lay + 0.004 * beside + 0.006 * piece.stir * bell();
      const [p, q] = [
        piece.up + piece.wide * (beside + 0.3 * lay) + 0.04 * bell(),
        piece.over + piece.wide * (0.6 * above - 0.4 * lay) + 0.04 * bell(),
      ];
      // Its arms and clumps are still in it, so an edge is thick here and thin there.
      const arm = Math.cos(2 * Math.atan2(beside, lay) - 3.4 * Math.hypot(lay, beside));
      const lumps = sweep(3 * beside + 9, 3 * lay + 1.4 * above + 5, 3, 211);
      weight[star] = (1 + 0.55 * arm) * (0.25 + 1.5 * smooth(0.34, 0.68, lumps));
      // Its young stars are in its arms and its outskirts, and those swing widest.
      young[star] = hash(star, 43) < smooth(24, 40, (out[star] as number) + 5 * arm) ? 1 : 0;
      const size = Math.hypot(1, p, q);
      const push = [piece.stir * bell() + beside, piece.stir * bell()] as const;
      let along = 0;
      for (let k = 0; k < 3; k++) {
        const way = ((d[k] as number) + p * (up[k] as number) + q * (over[k] as number)) / size;
        toward[star * 3 + k] = way;
        along += way * (SHORT[k] as number);
        aside[star * 3 + k] = push[0] * (up[k] as number) + push[1] * (over[k] as number);
      }
      round[star] = 1 - FLAT * along * along;
      if (star % 4000 === 3999) yield;
    }
  }
  made = { out, loose, strays, toward, aside, round, weight, young };
  return made;
}

/** How long they have swung, `since` billion years after Triangulum came apart. */
export const swungFor = (since: number) => BEGUN + PACE * since;

/** Where its stars are `since` it came apart: x, y and z of each, what each
 * weighs, and which are young. */
export function* fallenAt(
  since: number,
): Generator<void, { at: Float32Array; weight: Float32Array; young: Uint8Array }> {
  const { out, loose, strays, toward, aside, round, weight, young } = yield* fallen();
  const at = new Float32Array(STARS * 3);
  const swung = swungFor(since);
  for (let star = 0, i = 0; star < STARS; star++, i += 3) {
    const far = out[star] as number;
    const { along, across, turned } = swinging(
      far,
      swung - (loose[star] as number) + since * (strays[star] as number),
    );
    // It passes a little to one side of the heart, and that turns the line it swings on.
    const lean = (TURNS * turned) / far;
    const [x, y, z] = [aside[i] as number, aside[i + 1] as number, aside[i + 2] as number];
    const on = along / Math.sqrt(1 + lean * lean * (x * x + y * y + z * z));
    const by = across + lean * on;
    const size = round[star] as number;
    at[i] = size * (on * (toward[i] as number) + by * x);
    at[i + 1] = size * (on * (toward[i + 1] as number) + by * y);
    at[i + 2] = size * (on * (toward[i + 2] as number) + by * z);
    if (star % 6000 === 5999) yield;
  }
  return { at, weight, young };
}
/** How far the line a star swings on turns, against how wide it passes the heart. */
const TURNS = 0.25;

/** How brightly they show `since` it came apart, 0–1. */
export const shellsShow = (since: number) =>
  smooth(0.5, 1.6, since) * (1 - 0.9 * smooth(4, 11, since)) * (1 - smooth(11, 13, since));

/** How blue its young stars still are, 0–1: they warm to cream as they age. */
export const freshAt = (since: number) => 1 - 0.8 * smooth(1.2, 8, since);
