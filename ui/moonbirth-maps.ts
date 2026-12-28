import { pixelArt } from "@matter/ui";
import { type Moment, SHOWN } from "./moonbirth-story.ts";
import { keep, type Steps } from "./steps.ts";

/** Places of a map a side, and what places on every map are told in. A map is a whole globe
 * unfolded as an octahedron, which has no poles to pinch and is read without a sine; a place more
 * on every side holds its neighbours over the fold. */
const SIDE = 896;
/** The same on a small stage, whose pixels are as far apart on the globe as two of those. */
const SMALL_SIDE = SIDE / 2;
/** Rows of a map made at a step, and places of the craters on one, which differ most in size. */
const ROWS = 2;
const PLACES = 5000;
/** Plates laid out at a step. */
const LAID = 150;

const TABLE = (() => {
  const next = pixelArt.seeded(0x3007);
  return Float32Array.from({ length: 1 << 15 }, next);
})();
/** Smooth noise in space, 0 to 1. Plain arithmetic: maps ask it tens of millions of times. */
export function noise3(x: number, y: number, z: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const k = Math.floor(z);
  const a = x - i;
  const b = y - j;
  const c = z - k;
  const u = a * a * (3 - 2 * a);
  const v = b * b * (3 - 2 * b);
  const w = c * c * (3 - 2 * c);
  const [i0, i1] = [Math.imul(i, 0x1f1f), Math.imul(i + 1, 0x1f1f)];
  const [j0, j1] = [Math.imul(j, 0x5a35), Math.imul(j + 1, 0x5a35)];
  const [k0, k1] = [Math.imul(k, 0x7165), Math.imul(k + 1, 0x7165)];
  const t = TABLE;
  const p = t[(i0 ^ j0 ^ k0) & 32767] as number;
  const q = t[(i0 ^ j1 ^ k0) & 32767] as number;
  const r = t[(i0 ^ j0 ^ k1) & 32767] as number;
  const s = t[(i0 ^ j1 ^ k1) & 32767] as number;
  const e = p + ((t[(i1 ^ j0 ^ k0) & 32767] as number) - p) * u;
  const f = q + ((t[(i1 ^ j1 ^ k0) & 32767] as number) - q) * u;
  const g = r + ((t[(i1 ^ j0 ^ k1) & 32767] as number) - r) * u;
  const h = s + ((t[(i1 ^ j1 ^ k1) & 32767] as number) - s) * u;
  const low = e + (f - e) * v;
  return low + (g + (h - g) * v - low) * w;
}
/** Octaves of it, each `less` as strong as the one before, about 0 to 1. */
function rough(x: number, y: number, z: number, octaves: number, less = 0.5): number {
  let sum = 0;
  let size = 1;
  let all = 0;
  let a = x;
  let b = y;
  let c = z;
  for (let o = 0; o < octaves; o++) {
    sum += size * noise3(a, b, c);
    all += size;
    size *= less;
    // Turned a little each time, or the grid it is made on shows.
    const d = a * 1.62 - b * 1.18 + 7.1;
    b = a * 1.18 + b * 1.62 - 3.7;
    a = d;
    c = c * 2.01 + 11.3;
  }
  return sum / all;
}

/** The direction a place of the map looks in. */
function facing(side: number, column: number, row: number, to: Float64Array) {
  let x = ((column - 0.5) / side) * 2 - 1;
  let y = ((row - 0.5) / side) * 2 - 1;
  // Past an edge the map goes on from the same edge, the other way round.
  if (Math.abs(x) > 1) {
    x = Math.sign(x) * (2 - Math.abs(x));
    y = -y;
  }
  if (Math.abs(y) > 1) {
    y = Math.sign(y) * (2 - Math.abs(y));
    x = -x;
  }
  const z = 1 - Math.abs(x) - Math.abs(y);
  if (z < 0) {
    const under = (1 - Math.abs(y)) * (x < 0 ? -1 : 1);
    y = (1 - Math.abs(x)) * (y < 0 ? -1 : 1);
    x = under;
  }
  const far = Math.sqrt(x * x + y * y + z * z);
  to[0] = x / far;
  to[1] = y / far;
  to[2] = z / far;
}

type Map = Uint8Array;
const byte = (value: number) => Math.max(0, Math.min(255, value * 255));

interface Plates {
  crack: Map;
  own: Map;
}
/** Plates of every size over a globe: how far each place is from the nearest crack, and a
 * number of its plate's own. Seeds carry weights, so big plates push small ones aside, and
 * they come in flocks: a sheet that broke lies in many pieces beside one that didn't. */
function* plates(side: number, count: number, seed: number, reach: number): Steps<Plates> {
  const wide = side + 2;
  const crack = new Uint8Array(wide * wide);
  const own = new Uint8Array(wide * wide);
  const next = pixelArt.seeded(seed);
  // Where each plate's seed is, how hard it pushes, and its number.
  const seeds = new Float64Array(count * 5);
  for (let n = 0; n < count; ) {
    const z = next() * 2 - 1;
    const turn = next() * 2 * Math.PI;
    const flat = Math.sqrt(1 - z * z);
    const [x, y] = [flat * Math.cos(turn), flat * Math.sin(turn)];
    const crowd = noise3(x * 2.1 + 9, y * 2.1 + seed, z * 2.1);
    if (next() > 0.05 + 5.3 * Math.max(0, crowd - 0.4) ** 1.3) continue;
    seeds.set([x, y, z, next() ** 2 * 0.35 * reach * (1.3 - crowd), next()], 5 * n++);
    if (n % LAID === 0) yield;
  }
  const cells = 2 * Math.max(3, Math.floor(1 / reach));
  const cell = (value: number) =>
    Math.min(cells - 1, Math.max(0, Math.floor(((value + 1) * cells) / 2)));
  const lists: number[][] = Array.from({ length: cells ** 3 }, () => []);
  for (let n = 0; n < count; n++) {
    if (n % LAID === 0) yield;
    const [i, j, k] = [0, 1, 2].map((d) => cell(seeds[n * 5 + d] as number)) as [
      number,
      number,
      number,
    ];
    for (let a = Math.max(0, i - 1); a <= Math.min(cells - 1, i + 1); a++)
      for (let b = Math.max(0, j - 1); b <= Math.min(cells - 1, j + 1); b++)
        for (let c = Math.max(0, k - 1); c <= Math.min(cells - 1, k + 1); c++)
          lists[(a * cells + b) * cells + c]?.push(n * 5);
  }
  const near = lists.map((list) => Int32Array.from(list));
  yield;
  // Broken rock runs jagged, in long bends with small teeth.
  const f = 1.9 / reach;
  const bend = 0.36 * reach;
  const teeth = 0.09 * reach;
  const to = new Float64Array(3);
  for (let row = 0; row < wide; row++) {
    if (row % ROWS === 0) yield;
    for (let column = 0; column < wide; column++) {
      facing(side, column, row, to);
      const p = (to[0] as number) * f;
      const q = (to[1] as number) * f;
      const r = (to[2] as number) * f;
      const [p5, q5, r5] = [p * 5, q * 5, r * 5];
      const jag = (a: number, b: number) =>
        bend * (noise3(p + a, q + b, r) - 0.5) + teeth * (noise3(p5 + a, q5 + b, r5) - 0.5);
      const x = (to[0] as number) + jag(0, 0);
      const y = (to[1] as number) + jag(31, 0);
      const z = (to[2] as number) + jag(0, 47);
      let first = 9;
      let second = 9;
      let which = 0;
      const list = near[(cell(x) * cells + cell(y)) * cells + cell(z)] as Int32Array;
      for (let i = 0; i < list.length; i++) {
        const s = list[i] as number;
        const a = (seeds[s] as number) - x;
        const b = (seeds[s + 1] as number) - y;
        const c = (seeds[s + 2] as number) - z;
        const far = Math.sqrt(a * a + b * b + c * c) - (seeds[s + 3] as number);
        if (far < first) {
          second = first;
          first = far;
          which = s;
        } else if (far < second) second = far;
      }
      const at = row * wide + column;
      crack[at] = byte((second - first) / (1.1 * reach));
      own[at] = byte(seeds[which + 4] as number);
    }
  }
  return { crack, own };
}

/** A map of one value a place. */
function* chart(side: number, value: (x: number, y: number, z: number) => number): Steps<Map> {
  const wide = side + 2;
  const map = new Uint8Array(wide * wide);
  const to = new Float64Array(3);
  for (let row = 0; row < wide; row++) {
    if (row % ROWS === 0) yield;
    for (let column = 0; column < wide; column++) {
      facing(side, column, row, to);
      map[row * wide + column] = byte(value(to[0] as number, to[1] as number, to[2] as number));
    }
  }
  return map;
}

/** Heights: broad swells, with old ranges and scars along some of them. */
const lands = (side: number) =>
  chart(side, (x, y, z) => {
    const bent = 0.5 * rough(x * 2 + 5, y * 2, z * 2, 3);
    const swell = rough(x * 1.5 + bent, y * 1.5 - bent, z * 1.5 + 3, 6, 0.55);
    const ridge = 1 - Math.abs(2 * rough(x * 4 + 20, y * 4 + bent, z * 4, 4) - 1);
    return 0.5 + 1.5 * (swell - 0.5) + 0.22 * (ridge - 0.72) * ridge;
  });

/** Clouds: a field that carries itself along, so that it curls where winds meet, drawn out
 * from east to west. */
const cloudy = (side: number) =>
  chart(side, (x, y, z) => {
    // Carried twice over, first by the great winds and then by the small.
    const [p, q] = [rough(x * 1.4, y * 1.4, z * 2 + 40, 3), rough(x * 1.4 + 17, y * 1.4, z * 2, 3)];
    const [a, b, c] = [x + 0.75 * (p - 0.5), y + 0.75 * (q - 0.5), z + 0.42 * (p - q)];
    const [r, s] = [noise3(a * 5, b * 5, c * 7), noise3(a * 5 + 31, b * 5, c * 7)];
    const [d, e, f] = [a + 0.16 * (r - 0.5), b + 0.16 * (s - 0.5), c + 0.1 * (s - r)];
    const wide = rough(d * 2.6 + 9, e * 2.6, f * 4.2, 4, 0.5);
    // Heaped tops: round above, sharp between.
    const heaps = 1 - Math.abs(2 * rough(d * 17, e * 17, f * 22, 4, 0.6) - 1);
    return 0.5 + 1.9 * (wide - 0.5) + 0.42 * (heaps - 0.72);
  });

/** The winds of a world that turns in five hours: bands, torn and curled where they rub. */
const banded = (side: number) =>
  chart(side, (x, y, z) => {
    const stir = rough(x * 2.2 + 3, y * 2.2, z * 4, 4, 0.55) - 0.5;
    const curl = rough(x * 4 + 5 * stir, y * 4 - 5 * stir, z * 11 + 3 * stir, 5, 0.6) - 0.5;
    const height = z + 0.34 * stir + 0.1 * curl;
    const belts =
      0.44 + 0.2 * Math.sin(height * 15 + 1.3) + 0.15 * Math.sin(height * 37 + 9 * stir);
    return belts + 1.35 * curl + 0.6 * stir;
  });

/** Craters of every size, old ones under young: floors low, rims high, half where nothing fell. */
function* cratered(side: number): Steps<Map> {
  const all = side + 2;
  const share = side / SIDE;
  const map = new Uint8Array(all * all).fill(128);
  const next = pixelArt.seeded(0xc4a7);
  const step = 2.2 / side;
  let laid = 0;
  for (let n = 0; n < 1500; n++) {
    const z = next() * 2 - 1;
    const turn = next() * 2 * Math.PI;
    const flat = Math.sqrt(1 - z * z);
    const [x, y] = [flat * Math.cos(turn), flat * Math.sin(turn)];
    const wide = Math.min(0.3, 0.012 * (1 - next()) ** -0.62);
    const deep = (0.35 + 0.65 * next()) * Math.min(1, 0.05 / wide + 0.45);
    // Two directions along the ground.
    const long = Math.hypot(x, y) || 1;
    const [ux, uy] = [-y / long, x / long];
    const [vx, vy, vz] = [-z * uy, z * ux, x * uy - y * ux];
    const reach = Math.ceil((wide * 1.7) / step);
    for (let j = -reach; j <= reach; j++) {
      laid += 2 * reach + 1;
      if (laid > PLACES) {
        laid = 0;
        yield;
      }
      for (let i = -reach; i <= reach; i++) {
        const [a, b] = [i * step, j * step];
        const far = Math.hypot(a, b) / wide;
        if (far > 1.7) continue;
        unfold(x + a * ux + b * vx, y + a * uy + b * vy, z + b * vz);
        const [u, v] = [(spot.u - 0.5) * share + 0.5, (spot.v - 0.5) * share + 0.5];
        const at = (v | 0) * all + (u | 0);
        const bowl = far < 1 ? -0.42 + 0.72 * far ** 4 : 0.3 * ((1.7 - far) / 0.7) ** 2;
        const old = ((map[at] as number) - 128) / 255;
        const kept = far < 1 ? 0.3 : 1 - 0.5 * ((1.7 - far) / 0.7);
        map[at] = 128 + 255 * Math.max(-0.48, Math.min(0.48, old * kept + bowl * deep));
      }
    }
  }
  return map;
}

/** The maps as a stage needs them. Each is made once, when first asked for. */
function createMaps(side: number) {
  const wide = side + 2;
  const share = side / SIDE;
  const shift = 0.5 - 0.5 * share;
  const plate = keep(() => plates(side, 620, 0x51ab, 0.21));
  const chip = keep(() => plates(side, 5200, 0x77e1, 0.078));
  const land = keep(() => lands(side));
  const cloud = keep(() => cloudy(side));
  const band = keep(() => banded(side));
  const crater = keep(() => cratered(side));
  return {
    plate,
    chip,
    land,
    cloud,
    band,
    crater,
    /** Makes those a moment needs, or all of them. */
    *steps(now?: Moment): Steps<void> {
      const wants = (shown: (now: Moment) => boolean) => !now || shown(now);
      if (wants(SHOWN.crust) || wants(SHOWN.worlds)) {
        yield* plate.steps();
        yield* chip.steps();
        yield* land.steps();
      }
      if (wants(({ steam }) => steam > 0)) yield* cloud.steps();
      if (wants(({ vapour }) => vapour > 0) || wants(SHOWN.blow)) yield* band.steps();
      if (wants(SHOWN.worlds) || wants(SHOWN.blow)) yield* crater.steps();
    },
    /** Where in a map a place lies, after `unfold`. */
    at: (u: number, v: number) => ((v * share + shift) | 0) * wide + ((u * share + shift) | 0),
    /** Reads a map between its places, 0 to 1. */
    read(map: Uint8Array, u: number, v: number): number {
      const x = u * share + shift;
      const y = v * share + shift;
      const i = x | 0;
      const j = y | 0;
      const a = x - i;
      const b = y - j;
      const at = j * wide + i;
      const top = (map[at] as number) * (1 - a) + (map[at + 1] as number) * a;
      const low = (map[at + wide] as number) * (1 - a) + (map[at + wide + 1] as number) * a;
      return (top + (low - top) * b) / 255;
    },
  };
}
export type Maps = ReturnType<typeof createMaps>;
const [large, few] = [createMaps(SIDE), createMaps(SMALL_SIDE)];
export const mapsFor = (small: boolean): Maps => (small ? few : large);

/** Fine grain that repeats, read far finer than any map. */
export const GRAIN = 256;
export const grain = (() => {
  const map = new Uint8Array(GRAIN * GRAIN);
  const next = pixelArt.seeded(0x6a11);
  const own = Array.from({ length: 5 }, (_, o) =>
    Float32Array.from({ length: (8 << o) ** 2 }, next),
  );
  for (let y = 0; y < GRAIN; y++)
    for (let x = 0; x < GRAIN; x++) {
      let [sum, size] = [0, 0.38];
      for (let o = 0; o < 5; o++) {
        const cells = 8 << o;
        const [u, v] = [(x * cells) / GRAIN, (y * cells) / GRAIN];
        const [i, j] = [Math.floor(u), Math.floor(v)];
        const [p, q] = [u - i, v - j];
        const [a, b] = [p * p * (3 - 2 * p), q * q * (3 - 2 * q)];
        const at = (m: number, n: number) =>
          (own[o] as Float32Array)[(n % cells) * cells + (m % cells)] as number;
        const top = at(i, j) + (at(i + 1, j) - at(i, j)) * a;
        const low = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * a;
        sum += size * (top + (low - top) * b);
        size *= 0.72;
      }
      map[y * GRAIN + x] = byte(0.5 + 2.2 * (sum / 1.095 - 0.5));
    }
  return map;
})();

/** The grain at a place, -1 to 1. */
export const grained = (u: number, v: number) =>
  ((grain[(v & (GRAIN - 1)) * GRAIN + (u & (GRAIN - 1))] as number) - 128) / 128;

/** The grain between its places, -1 to 1. */
export function between(u: number, v: number): number {
  const i = Math.floor(u);
  const j = Math.floor(v);
  const top = grained(i, j) + (grained(i + 1, j) - grained(i, j)) * (u - i);
  const low = grained(i, j + 1) + (grained(i + 1, j + 1) - grained(i, j + 1)) * (u - i);
  return top + (low - top) * (v - j);
}

/** Where a direction lies on a map, after `unfold`. */
export const spot = { u: 0, v: 0 };
const HALF = SIDE / 2;
/** Finds a direction's place on every map; it needn't be of any length. */
export function unfold(x: number, y: number, z: number) {
  const all = Math.abs(x) + Math.abs(y) + Math.abs(z) + 1e-9;
  let a = x / all;
  let b = y / all;
  if (z < 0) {
    const c = (1 - Math.abs(b)) * (a < 0 ? -1 : 1);
    b = (1 - Math.abs(a)) * (b < 0 ? -1 : 1);
    a = c;
  }
  spot.u = (a + 1) * HALF + 0.5;
  spot.v = (b + 1) * HALF + 0.5;
}
