import { pixelArt } from "@matter/ui";
import { dot, type Eye, type Way } from "./cosmicweb-eye.ts";
import type { Glow, Level } from "./cosmicweb-glow.ts";
import { PARCELS } from "./cosmicweb-gravity.ts";
import { type Halos, nearer } from "./cosmicweb-halos.ts";
import type { Point } from "./cosmicweb-life.ts";
import type { Matter } from "./cosmicweb-matter.ts";
import { copyOf } from "./cosmicweb-streams.ts";
import { smooth } from "./scene-noise.ts";
import type { Steps } from "./steps.ts";

const { seeded } = pixelArt;
/** How many there are, most of them faint. */
const MANY = 60_000;
/** A clump falls together once its ripple has grown this much. */
const COLLAPSES = 1.686;
const BREATH = 512;
/** Higher than any ripple. */
const RANKED = 64;
/** How many a rough picture has, the brightest. */
const ROUGHLY = 16_000;

export interface Galaxies {
  /** The parcel of matter each goes with, the brightest first. */
  parcel: Uint32Array;
  /** Where it is from that parcel. */
  off: Float32Array;
  /** How far ripples had grown when its first stars lit. */
  born: Float32Array;
  /** Its light: about 1 for one like the Milky Way. */
  light: Float32Array;
  /** Three numbers of its own, 0 to 1: how soon it ages, how it lies, and its shape. */
  own: Float32Array;
}

/** Galaxies light up where the first ripples stood highest, the highest first. */
export function* galaxiesOf(dense: Float32Array, seed: number): Steps<Galaxies> {
  const next = seeded(seed);
  const bell = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  const height = new Float32Array(PARCELS);
  for (let i = 0; i < PARCELS; i++) {
    // Ripples too small for the grid stand on those it holds.
    height[i] = (dense[i] as number) + 2.6 * bell();
    if (i % 16384 === 0) yield;
  }
  // A sixteenth of them tells well enough how high the highest stand.
  const some = height.filter((_, i) => i % 16 === 0).sort();
  const least = some[Math.round(some.length * (1 - MANY / PARCELS))] as number;
  yield;
  const chosen: number[] = [];
  for (let i = 0; i < PARCELS; i++) {
    if ((height[i] as number) > least) chosen.push(i);
    if (i % 65536 === 0) yield;
  }
  // The highest ripples make the brightest galaxies, though not strictly. Each is sorted as
  // one number, how low it ranks and then which it is.
  const ranks = new Float64Array(chosen.length);
  for (const [k, i] of chosen.entries()) {
    ranks[k] = Math.round((RANKED - (height[i] as number) - 1.6 * bell()) * 1e4) * PARCELS + i;
    if (k % 16384 === 0) yield;
  }
  yield;
  ranks.sort();
  yield;
  const count = chosen.length;
  const made: Galaxies = {
    parcel: new Uint32Array(count),
    off: new Float32Array(count * 3),
    born: new Float32Array(count),
    light: new Float32Array(count),
    own: new Float32Array(count * 3),
  };
  for (let k = 0; k < count; k++) {
    const i = (ranks[k] as number) % PARCELS;
    made.parcel[k] = i;
    made.born[k] = COLLAPSES / (height[i] as number);
    // Few are bright and many faint (Schechter 1976).
    const share = (k + 0.5) / count;
    made.light[k] = Math.min(16, 0.0055 * share ** -0.86 * Math.exp(-share * 0.6));
    for (let axis = 0; axis < 3; axis++) {
      made.off[k * 3 + axis] = bell() * 0.22;
      made.own[k * 3 + axis] = next();
    }
    if (k % 8192 === 0) yield;
  }
  return made;
}

/** How much light the central galaxy of a clump has, by how many parcels that holds. */
const kingly = (mass: number) => 0.004 * mass ** 1.2;
/** Galaxies nearer than this are drawn as discs, so large for one like the Milky Way. */
const [CLOSE, DISC] = [9, 0.024] as const;
/** How strongly the galaxies of a clump crowd toward its heart: less than its gas. */
const CROWDS = 0.55;

/** Those at least so bright can glimmer. */
const GLIMMERS = 0.1;

/** Lights the galaxies an eye sees. `through` is how much light the fog lets by from a
 * depth at a pixel, and `points` takes those that can glimmer. */
export function* lightGalaxies(
  { parcel, off, born, light, own }: Galaxies,
  { at, deep }: Matter,
  halos: Halos,
  grown: number,
  eye: Eye,
  rough: boolean,
  through: (x: number, y: number, depth: number) => number,
  glow: Glow,
  points: Point[],
): Steps<readonly Close[]> {
  const close: Close[] = [];
  const { place, right, up, ahead, focal, middle, far } = eye;
  const [width, height] = [middle[0] * 2, middle[1] * 2];
  const [sharp, soft, about, halo] = [1, 2, 4, 9].map((wide) => glow.level(wide)) as [
    Level,
    Level,
    Level,
    Level,
  ];
  const copies = Float64Array.from(
    eye.copies.flatMap((copy) => [dot(copy, right), dot(copy, up), dot(copy, ahead)]),
  );
  /** In which copies of the cube a place is in the picture, and where and how far off. */
  const seen = eye.copies.map(() => ({ copy: 0, x: 0, y: 0, depth: 0 }));
  /** Finds a place, so far from the eye, in all of them, and says in how many it is seen. */
  const find = (nx: number, ny: number, nz: number): number => {
    const sx = nx * right[0] + ny * right[1] + nz * right[2];
    const sy = nx * up[0] + ny * up[1] + nz * up[2];
    const sz = nx * ahead[0] + ny * ahead[1] + nz * ahead[2];
    let n = 0;
    for (let c = 0; c < copies.length; c += 3) {
      const depth = sz + (copies[c + 2] as number);
      if (!(depth >= 1.2 && depth <= far)) continue;
      const scale = focal / depth;
      const x = middle[0] + (sx + (copies[c] as number)) * scale;
      if (!(x >= 1 && x < width - 1)) continue;
      const y = middle[1] - (sy + (copies[c + 1] as number)) * scale;
      if (!(y >= 1 && y < height - 1)) continue;
      const one = seen[n++] as (typeof seen)[number];
      one.copy = c / 3;
      one.x = x;
      one.y = y;
      one.depth = depth;
    }
    return n;
  };
  /** Lights one wherever it was found. */
  const shine = (n: number, { power, old, wide, turn, flat, which }: Look) => {
    for (let k = 0; k < n; k++) {
      const { copy, x, y, depth } = seen[k] as (typeof seen)[number];
      const scale = focal / depth;
      const bare = power * (focal / 560) * (34 / depth) ** 2 * Math.min(1, (far - depth) / 30);
      if (bare < 0.03) continue;
      const flux = bare * through(x, y, depth);
      if (flux < 0.03) continue;
      const radius = scale * DISC * Math.min(3, power) ** 0.4;
      if (depth < CLOSE && radius > 1.6) {
        close.push({ x, y, radius, turn, old, which, much: smooth(CLOSE, CLOSE * 0.6, depth) });
        continue;
      }
      const [px, py] = [Math.floor(x) + 0.5, Math.floor(y) + 0.5];
      sharp.add(px, py, Math.min(3, flux * 0.8), old);
      if (flux > GLIMMERS)
        points.push({
          which: which * 125 + copyOf(eye.copies[copy] as Way),
          x: Math.floor(x),
          y: Math.floor(y),
          flux,
          old,
        });
      if (flux <= 0.5) continue;
      // A disc seen from a side is a short line, and anything else a round.
      if (flat && flux > 0.6) {
        const s = 1 + (focal * 0.01) / depth;
        const [cos, sin] = [Math.cos(turn) * s, Math.sin(turn) * s];
        for (const side of [-1, 1])
          sharp.add(
            Math.floor(x + cos * side) + 0.5,
            Math.floor(y + sin * side) + 0.5,
            Math.min(0.8, flux * 0.3),
            old,
          );
      }
      soft.add(x, y, Math.min(wide > 0 ? 22 : 9, flux * 1.4), old);
      about.add(x, y, Math.min(wide > 0 ? 60 : 26, flux * 1.7), old);
      // The greatest, at the hearts of clusters, lie in a wide halo of stars torn from others.
      if (wide > 0 && flux > 2) halo.add(x, y, Math.min(120, flux * 14) * wide, old);
    }
  };
  const many = rough ? Math.min(ROUGHLY, parcel.length) : parcel.length;
  /** How much brighter all shine while the web is young. */
  const early = 1 + 2.5 * (1 - smooth(0.15, 0.34, grown));
  for (let k = 0; k < many; k++) {
    if (k % BREATH === 0) yield;
    const since = grown / (born[k] as number);
    if (since < 1) continue;
    const i = parcel[k] as number;
    const x = (at[i * 3] as number) + (off[k * 3] as number);
    const y = (at[i * 3 + 1] as number) + (off[k * 3 + 1] as number);
    const z = (at[i * 3 + 2] as number) + (off[k * 3 + 2] as number);
    let nx = nearer(x - place[0]);
    let ny = nearer(y - place[1]);
    let nz = nearer(z - place[2]);
    const held = halos.all[halos.of[i] as number];
    let crowded = 1;
    if (held) {
      crowded = 1 + 1.6 * held.firm;
      const hx = nearer(x - held.at[0]);
      const hy = nearer(y - held.at[1]);
      const hz = nearer(z - held.at[2]);
      const share = Math.min(1, Math.sqrt(hx * hx + hy * hy + hz * hz) / held.reach) ** CROWDS;
      nx -= hx * (1 - share) * held.firm;
      ny -= hy * (1 - share) * held.firm;
      nz -= hz * (1 - share) * held.firm;
    }
    const n = find(nx, ny, nz);
    if (n === 0) continue;
    const age = smooth(1.4, 5.5, since);
    shine(n, {
      // Newborn stars outshine all that come after.
      power:
        crowded *
        (light[k] as number) *
        smooth(1, 1.12, since) *
        (1 + 11 * (1 - smooth(1, 3, since))) *
        early,
      old: Math.min(
        1,
        age * 0.6 + smooth(0.4, 0.8, deep[i] as number) * (0.3 + (own[k * 3] as number) * 0.7),
      ),
      wide: 0,
      turn: (own[k * 3 + 1] as number) * Math.PI,
      flat: (own[k * 3 + 2] as number) < 0.6,
      which: k,
    });
  }
  for (const [k, { at: heart, mass, firm }] of halos.all.entries()) {
    if (k % 64 === 0) yield;
    const n = find(
      nearer(heart[0] - place[0]),
      nearer(heart[1] - place[1]),
      nearer(heart[2] - place[2]),
    );
    shine(n, {
      power: kingly(mass) * firm,
      old: smooth(14, 130, mass),
      wide: smooth(150, 700, mass),
      turn: 0,
      flat: false,
      // Its rank changes as it grows, so it is known by where it is.
      which: heart.reduce((sum, c) => sum * 64 + (Math.round(c / 2) & 63), 1),
    });
  }
  return close;
}

/** A galaxy near enough to be more than a point: where it is in the picture, its radius in
 * pixels, and how much of its light it gives. */
export interface Close {
  x: number;
  y: number;
  radius: number;
  turn: number;
  old: number;
  which: number;
  much: number;
}

/** How a galaxy looks: its light, how old and how widely strewn that is, and how it lies. */
interface Look {
  power: number;
  old: number;
  wide: number;
  turn: number;
  flat: boolean;
  which: number;
}
