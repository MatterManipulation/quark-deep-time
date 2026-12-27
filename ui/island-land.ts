import { pixelArt } from "@matter/ui";
import { type Growing, gradual } from "./island-growing.ts";
import { cliffAt, rockAt } from "./island-shore.ts";
import { layered, noise, smooth } from "./scene-noise.ts";

/** The island's land over its life, grown by lava and worn down by rain. Lengths are
 * kilometres: x to the eye's right, z away from it, heights over the sea of the first
 * morning. Ages are hours of the island's day. */

/** Cells along a side of the map, and how far one reaches. */
export const CELLS = 384;
export const CELL = 0.045;
/** Where the map's middle is, in cells. */
export const MIDDLE = CELLS / 2;
const COUNT = CELLS * CELLS;
/** The same map as the eye sees it, twice as fine: gullies and spurs. */
export const FINE = CELLS * 2;
/** How wide a cell of that is, in kilometres. */
export const STEP = CELL / 2;

const lerp = (from: number, to: number, by: number) => from + (to - from) * by;
/** A value read off a table of (age, value) pairs, eased straight between them. */
const along = (table: readonly (readonly [number, number])[], age: number) => {
  let next = 1;
  while (next < table.length - 1 && age > (table[next] as readonly [number, number])[0]) next++;
  const [from, a] = table[next - 1] as readonly [number, number];
  const [to, b] = table[next] as readonly [number, number];
  return lerp(a, b, Math.min(1, Math.max(0, (age - from) / (to - from))));
};

/** How high the volcano's top stands, and how far its shore lies from it. */
const HIGH = [
  [0, -0.5],
  [1.2, -0.05],
  [2.5, 0.2],
  [4.5, 0.56],
  [6.5, 0.95],
  [8.5, 2.1],
  [10, 2.85],
] as const;
const WIDE = [
  [0, 0.2],
  [1.2, 0.35],
  [2.5, 0.85],
  [4.5, 1.9],
  [6.5, 3.3],
  [8.5, 5.4],
  [10, 6.6],
] as const;
/** How far under its height the land lies: before the new island has built up from the deep,
 * and as the plate under the old one cools and sags. */
const SUNK = [
  [-0.5, 0.5],
  [0, 0.02],
  [0.05, 0],
  [11, 0],
  [13, 0.12],
  [15, 0.32],
  [17, 0.56],
  [18.5, 0.66],
  [20, 0.8],
  [21.4, 0.98],
  [22.4, 1.6],
  [23.1, 2.4],
  [24, 2.6],
] as const;
export const sunkAt = (age: number) => along(SUNK, age);

/** Ages the land is kept at; between two it is a blend, which keeps every valley in its place. */
const GROWING = [0, 1.2, 2.5, 4.5, 6.5, 8.5, 10] as const;
const WEARING = [11, 12, 13.5, 15, 17, 19, 22] as const;
export const AGES: readonly number[] = [...GROWING, ...WEARING];

/** Cinder cones that late fires threw up along the rift: where each stands from the middle,
 * how high and how wide it is in kilometres, and when it was born. */
const CONES = [
  [-2.1, -0.6, 0.2, 0.42, 6.2],
  [-3.4, -1.9, 0.15, 0.36, 7.2],
  [2.3, 0.6, 0.22, 0.46, 6.9],
  [0.9, -2.6, 0.14, 0.34, 8],
  [3.9, -0.4, 0.17, 0.4, 7.7],
  [-0.6, 1.1, 0.16, 0.36, 6.4],
] as const;

/** How many rows of the map are worked through at a time. */
const ROWS = 64;

/** The bare volcano at `age`: a steep cone when young, a broad shield later, long along
 * its rift, with a younger volcano leaning on its left. */
function* volcano(age: number, warp: Float32Array): Growing<Float32Array<ArrayBuffer>> {
  const land = new Float32Array(COUNT);
  const [high, wide] = [along(HIGH, age), along(WIDE, age)];
  const broad = smooth(4.5, 9, age);
  const crater = lerp(0.16, 0.95, broad);
  const second = smooth(6.8, 10, age);
  const slid = smooth(7.6, 9.4, age);
  for (let j = 0, i = 0; j < CELLS; j++) {
    if (j % ROWS === 0) yield;
    for (let k = 0; k < CELLS; k++, i++) {
      const x = (k - MIDDLE) * CELL;
      const z = (j - MIDDLE) * CELL;
      const bend = warp[i] as number;
      const shape = (dx: number, dz: number, top: number, reach: number) => {
        const across = dx * 0.94 + dz * 0.34;
        const deep = dz * 0.94 - dx * 0.34;
        const r = Math.sqrt((across / 1.16) ** 2 + (deep / 0.92) ** 2) * (1 + bend * 0.62);
        const out = r / reach;
        if (out >= 1) return -(r - reach) * lerp(0.62, 0.42, broad);
        // Steep cinder and ash first, hollow-sided; then runny lava, gently domed.
        const cone = (1 - out) ** 1.25;
        const dome = 1 - out ** 1.25;
        return top * lerp(cone, dome * 0.72 + cone * 0.28, broad);
      };
      const main = shape(x - 0.5, z - 0.2, high, wide);
      const r = Math.sqrt((x - 0.5) ** 2 + (z - 0.2) ** 2);
      const bowl = 1 - smooth(crater * 0.55, crater, r * (1 + bend));
      let top = main - bowl * lerp(high * 0.3, 0.32, broad) * (high > 0 ? 1 : 0);
      if (second > 0)
        top = Math.max(top, shape(x + 4.1, z + 1.1, 1.25 * second, 3.5 * second + 0.01) * 1);
      // A flank too steep to bear itself slid into the sea, and left a wall behind it.
      if (slid > 0) {
        const [dx, dz] = [x - 0.2, z + 0.5];
        const out = -dz * 0.93 - dx * 0.36;
        const beside = dx * 0.93 - dz * 0.36;
        const edge = out - 0.25 - 0.3 * beside * beside - bend * 1.5;
        const wall = smooth(0, 0.55, edge) * smooth(2.5, 1.5, Math.abs(beside + bend));
        top -= slid * wall * (Math.max(0, top) * 0.66 + 0.16 * smooth(1.5, 4.5, out));
      }
      for (const [cx, cz, tall, reach, born] of CONES) {
        if (age < born || Math.abs(x - cx) > reach * 1.4 || Math.abs(z - cz) > reach * 1.4)
          continue;
        const r = Math.hypot(x - cx, z - cz) * (1 + bend * 0.5);
        if (r >= reach) continue;
        const grown = smooth(born, born + 1.2, age);
        top += grown * tall * Math.min(1 - r / reach, 0.35 + (r / reach) * 1.4);
      }
      land[i] = Math.max(-1.6, top);
    }
  }
  return land;
}

/** How many flows run at a time. */
const GLOWING = 9;

/** Lava let run from the vents down whatever is lowest: it thickens where it goes, so
 * the next flow takes another way. `fresh` keeps how lately each place was covered, and
 * the last few flows still glow: how hot each place is comes back, 0–1. */
function* pour(
  land: Float32Array,
  flows: number,
  size: number,
  fresh: Float32Array,
  seed: number,
): Growing<Float32Array> {
  const hot = new Float32Array(COUNT);
  const next = pixelArt.seeded(seed);
  for (let flow = 0; flow < flows; flow++) {
    if (flow % 48 === 47) yield;
    const rift = (next() - 0.5) * 2 * size * 0.35;
    let x = MIDDLE + (0.5 + rift * 0.94 + (next() - 0.5) * 0.2) / CELL;
    let y = MIDDLE + (0.2 + rift * 0.34 + (next() - 0.5) * 0.2) / CELL;
    let dx = next() - 0.5;
    let dy = next() - 0.5;
    const thick = 0.012 + 0.03 * next();
    const width = 1 + next() * 2.2;
    const newness = 0.35 + (0.65 * flow) / flows;
    for (let step = 0; step < 220; step++) {
      const k = x | 0;
      const j = y | 0;
      if (k < 4 || j < 4 || k > CELLS - 5 || j > CELLS - 5) break;
      const i = j * CELLS + k;
      if ((land[i] as number) < -0.05) break;
      const gx = (land[i - 2] as number) - (land[i + 2] as number);
      const gy = (land[i - 2 * CELLS] as number) - (land[i + 2 * CELLS] as number);
      dx = dx * 0.72 + gx * 9 + (next() - 0.5) * 0.5;
      dy = dy * 0.72 + gy * 9 + (next() - 0.5) * 0.5;
      const long = Math.hypot(dx, dy) || 1;
      x += dx / long;
      y += dy / long;
      const spread = width * (1 + step / 160);
      const reach = Math.ceil(spread);
      for (let b = -reach; b <= reach; b++)
        for (let a = -reach; a <= reach; a++) {
          const off = (a * a + b * b) / (spread * spread);
          if (off >= 1) continue;
          const at = i + b * CELLS + a;
          land[at] = (land[at] as number) + (thick * (1 - off)) / (reach * 1.4);
          if (newness > (fresh[at] as number)) fresh[at] = newness;
          if (flow >= flows - GLOWING && off < 0.16)
            hot[at] = Math.max(hot[at] as number, (1 - off * 3) * (1 - step / 420));
        }
    }
  }
  return hot;
}

/** The lumps and wrinkles of lava that has set, on the fine map, −0.5 to 0.5. */
function* wrinkle(): Growing<Float32Array> {
  const out = new Float32Array(FINE * FINE);
  for (let j = 0, i = 0; j < FINE; j++) {
    if (j % ROWS === 0) yield;
    for (let k = 0; k < FINE; k++, i++) out[i] = layered(k / 11, j / 11, 128, 3, 71) - 0.5;
  }
  return out;
}

/** Fills every hollow to its lip, and a hair more on the way to it, so water always has
 * a way to the sea. Cells are taken lowest first, from the sea inward. */
function drain(land: Float32Array) {
  const LEVELS = 4096;
  const bucket = (value: number) =>
    Math.min(LEVELS - 1, Math.max(0, Math.floor(((value + 1.6) / 5) * LEVELS)));
  const heads = new Int32Array(LEVELS).fill(-1);
  const links = new Int32Array(COUNT).fill(-1);
  const seen = new Uint8Array(COUNT);
  const push = (i: number) => {
    const level = bucket(land[i] as number);
    links[i] = heads[level] as number;
    heads[level] = i;
    seen[i] = 1;
  };
  for (let a = 0; a < CELLS; a++)
    for (const i of [a, COUNT - 1 - a, a * CELLS, a * CELLS + CELLS - 1]) if (!seen[i]) push(i);
  for (let level = 0; level < LEVELS; level++)
    while ((heads[level] as number) >= 0) {
      const i = heads[level] as number;
      heads[level] = links[i] as number;
      const k = i % CELLS;
      const j = (i / CELLS) | 0;
      for (let b = -1; b <= 1; b++)
        for (let a = -1; a <= 1; a++) {
          const [kk, jj] = [k + a, j + b];
          if (kk < 0 || jj < 0 || kk >= CELLS || jj >= CELLS) continue;
          const at = jj * CELLS + kk;
          if (seen[at]) continue;
          land[at] = Math.max(land[at] as number, (land[i] as number) + 2e-5);
          push(at);
        }
    }
}

/** Wears `land` down for a while: every cell's rain runs to its steepest neighbour, and
 * the more of it there is and the steeper it falls, the faster it cuts (stream power,
 * solved from the sea up as Braun and Willett do, so a long step stays steady). What is
 * left too steep to stand slides. `water` is filled with what runs through each cell. */
function* wear(
  land: Float32Array,
  soft: Float32Array,
  rain: Float32Array,
  sea: number,
  time: number,
  water: Float32Array,
  side = CELLS,
): Growing<void> {
  const count = side * side;
  const cell = (CELL * CELLS) / side;
  const near = [-side - 1, -side, -side + 1, -1, 1, side - 1, side, side + 1] as const;
  const far = near.map(
    (_, n) => (n === 0 || n === 2 || n === 5 || n === 7 ? Math.SQRT2 : 1) * cell,
  );
  // Highest first, by counting: a sort for each step would cost the most of all.
  const LEVELS = 8192;
  const counts = new Uint32Array(LEVELS + 1);
  const keys = new Uint16Array(count);
  for (let i = 0; i < count; i++) {
    const key = Math.min(LEVELS - 1, Math.max(0, ((3.4 - (land[i] as number)) / 5) * LEVELS)) | 0;
    keys[i] = key;
    counts[key + 1] = (counts[key + 1] as number) + 1;
  }
  for (let level = 0; level < LEVELS; level++)
    counts[level + 1] = (counts[level + 1] as number) + (counts[level] as number);
  yield;
  const order = new Uint32Array(count);
  for (let i = 0; i < count; i++) {
    const key = keys[i] as number;
    order[counts[key] as number] = i;
    counts[key] = (counts[key] as number) + 1;
  }
  yield;
  const share = (CELLS / side) ** 2;
  const to = new Int32Array(count).fill(-1);
  const run = new Float32Array(count);
  for (let j = 1; j < side - 1; j++)
    for (let k = 1; k < side - 1; k++) {
      const i = j * side + k;
      water[i] = (rain[i] as number) * share;
      const here = land[i] as number;
      if (here <= sea) continue;
      let most = 0;
      for (let n = 0; n < 8; n++) {
        const fall = (here - (land[i + (near[n] as number)] as number)) / (far[n] as number);
        if (fall > most) {
          most = fall;
          to[i] = i + (near[n] as number);
          run[i] = far[n] as number;
        }
      }
    }
  for (let n = 0; n < count; n++) {
    const i = order[n] as number;
    const down = to[i] as number;
    if (down >= 0) water[down] = (water[down] as number) + (water[i] as number);
  }
  yield;
  for (let n = count - 1; n >= 0; n--) {
    const i = order[n] as number;
    const down = to[i] as number;
    if (down < 0) continue;
    const cut = (time * (soft[i] as number) * Math.sqrt(water[i] as number)) / (run[i] as number);
    const base = Math.max(sea - 0.01, land[down] as number);
    let made = ((land[i] as number) + cut * base) / (1 + cut);
    const stands =
      base +
      (run[i] as number) *
        Math.min(
          2.5 - Math.min(1.5, (soft[i] as number) * 1.3),
          0.75 + Math.max(0, base - sea) * 7,
        );
    if (made > stands) made = lerp(made, stands, 0.6);
    land[i] = Math.min(land[i] as number, made);
  }
  yield;
}

/** Each cell's mean over a square around it, `reach` cells each way, on a map `side` cells wide. */
export function spread(
  from: Float32Array,
  side: number,
  reach: number,
  to: Float32Array,
  spare: Float32Array,
) {
  const size = reach * 2 + 1;
  const pass = (a: Float32Array, b: Float32Array, by: number, across: number) => {
    for (let n = 0; n < side; n++) {
      const row = n * across;
      let sum = (a[row] as number) * (reach + 1);
      for (let m = 0; m < reach; m++) sum += a[row + m * by] as number;
      for (let m = 0; m < side; m++) {
        sum += a[row + Math.min(side - 1, m + reach) * by] as number;
        b[row + m * by] = sum / size;
        sum -= a[row + Math.max(0, m - reach) * by] as number;
      }
    }
  };
  pass(from, spare, 1, side);
  pass(spare, to, side, 1);
}

/** Draws a map twice as fine into `out`, every new height eased between its four old ones: all
 * of it, or its rows `first` to `last`. */
function refine(from: Float32Array, out: Float32Array, first = 0, last = CELLS) {
  for (let j = first; j < last; j++)
    for (let k = 0; k < CELLS; k++) {
      const i = j * CELLS + k;
      const here = (from[i] as number) * 9;
      const to = j * 2 * FINE + k * 2;
      const [west, east] = [k > 0 ? -1 : 0, k < CELLS - 1 ? 1 : 0];
      const [north, south] = [j > 0 ? -CELLS : 0, j < CELLS - 1 ? CELLS : 0];
      const w = from[i + west] as number;
      const e = from[i + east] as number;
      const n = from[i + north] as number;
      const s = from[i + south] as number;
      out[to] = (here + 3 * (w + n) + (from[i + north + west] as number)) / 16;
      out[to + 1] = (here + 3 * (e + n) + (from[i + north + east] as number)) / 16;
      out[to + FINE] = (here + 3 * (w + s) + (from[i + south + west] as number)) / 16;
      out[to + FINE + 1] = (here + 3 * (e + s) + (from[i + south + east] as number)) / 16;
    }
}

/** Cuts the small gullies and spurs that the map is too coarse for: rain is let run over a
 * finer one for a while, and what that takes away or leaves beside the broad shape is kept. */
function* carve(
  land: Float32Array,
  soft: Float32Array,
  rain: Float32Array,
  sea: number,
): Growing<Float32Array> {
  const count = FINE * FINE;
  const [fine, softer, wetter] = [land, soft, rain].map(() => new Float32Array(count)) as [
    Float32Array,
    Float32Array,
    Float32Array,
  ];
  refine(land, fine);
  yield;
  refine(soft, softer);
  yield;
  refine(rain, wetter);
  yield;
  const broad = fine.slice();
  for (let j = 0, i = 0; j < FINE; j++) {
    if (j % (ROWS * 2) === 0) yield;
    for (let k = 0; k < FINE; k++, i++)
      if ((fine[i] as number) > sea) {
        const rough = noise(k / 3.1, j / 3.1, 256, 61) * 0.6 + noise(k / 9, j / 9, 256, 62) - 0.8;
        fine[i] = (fine[i] as number) + rough * 0.05;
      }
  }
  yield;
  const water = new Float32Array(count);
  for (let n = 0; n < 4; n++) yield* wear(fine, softer, wetter, sea, 0.022, water, FINE);
  for (let i = 0; i < count; i++) fine[i] = (fine[i] as number) - (broad[i] as number);
  // Only the detail is kept: the broad lowering is the coarse map's to tell.
  const mean = new Float32Array(count);
  spread(fine, FINE, 9, mean, broad);
  for (let i = 0; i < count; i++) fine[i] = (fine[i] as number) - (mean[i] as number);
  return fine;
}

/** The whole life of the land. */
export interface Land {
  /** Heights at each kept age. */
  heights: Float32Array<ArrayBuffer>[];
  /** What the small gullies add to the grown island's height and take from it, twice as fine. */
  gullies: Float32Array;
  /** How its lava lies in lumps and wrinkles, on that map. */
  crust: Float32Array;
  /** How hot the lava on it is at each of those ages, 0–1, while it grows. */
  hot: Float32Array[];
  /** The waterfalls of the grown, forested island: the cells of the fine map each runs down
   * through, the great one first. */
  falls: readonly (readonly number[])[];
  /** How far out from the old shore, in kilometres: the reef keeps its line. */
  shore: Float32Array;
  /** Where the great rivers of that shore met the sea, 0–1: they keep a pass open through
   * the reef before each. */
  passes: Float32Array;
  /** How lately lava covered each place on the young island, 0–1. */
  fresh: Float32Array;
  /** How wet each place is: the trade wind brings the rain from the eye's side. */
  wet: Float32Array;
}

/** Distance from the line where `land` passes `sea`, out to sea, and below 0 inland. */
function fromShore(land: Float32Array, sea: number): Float32Array {
  const measure = (inside: (value: number) => boolean) => {
    const far = Float32Array.from(land, (value) => (inside(value) ? 0 : 1e3));
    const pass = (from: number, to: number, by: number) => {
      const beside = [by, by * CELLS, by * (CELLS + 1), by * (CELLS - 1)];
      for (let i = from; i !== to; i += by) {
        const k = i % CELLS;
        if (k === 0 || k === CELLS - 1 || i < CELLS || i >= COUNT - CELLS) continue;
        let least = far[i] as number;
        for (let n = 0; n < 4; n++) {
          const by = n < 2 ? CELL : CELL * Math.SQRT2;
          const reach = (far[i - (beside[n] as number)] as number) + by;
          if (reach < least) least = reach;
        }
        far[i] = least;
      }
    };
    pass(0, COUNT, 1);
    pass(COUNT - 1, -1, -1);
    return far;
  };
  const out = measure((value) => value > sea);
  const inland = measure((value) => value <= sea);
  return out.map((value, i) => value - (inland[i] as number));
}

/** The passes before the mouths of the biggest rivers, each well apart from the others. */
function passesOf(water: Float32Array, shore: Float32Array): Float32Array {
  const passes = new Float32Array(COUNT);
  const mouths: number[] = [];
  const coast: number[] = [];
  for (let i = 0; i < COUNT; i++)
    if (Math.abs(shore[i] as number) < CELL * 1.6 && (water[i] as number) > 60) coast.push(i);
  coast.sort((a, b) => (water[b] as number) - (water[a] as number));
  for (const i of coast) {
    if (mouths.length === 9) break;
    const [k, j] = [i % CELLS, (i / CELLS) | 0];
    if (mouths.some((m) => Math.hypot((m % CELLS) - k, ((m / CELLS) | 0) - j) < 58)) continue;
    mouths.push(i);
    // From the mouth straight out to sea.
    let [x, y] = [k, j];
    for (let step = 0; step < 34; step++) {
      const at = Math.round(y) * CELLS + Math.round(x);
      if (at < CELLS * 6 || at >= COUNT - CELLS * 6) break;
      const [gx, gy] = [
        (shore[at + 3] as number) - (shore[at - 3] as number),
        (shore[at + 3 * CELLS] as number) - (shore[at - 3 * CELLS] as number),
      ];
      const long = Math.hypot(gx, gy) || 1;
      x += gx / long;
      y += gy / long;
      for (let b = -5; b <= 5; b++)
        for (let a = -5; a <= 5; a++) {
          const i = (Math.round(y) + b) * CELLS + Math.round(x) + a;
          if (i < 0 || i >= COUNT) continue;
          passes[i] = Math.max(passes[i] as number, 1 - smooth(1.6, 5, Math.hypot(a, b)));
        }
    }
  }
  return passes;
}

/** Draws the coast of `land` uneven over the sea at `sea`: lava came ashore in tongues, and
 * the waves have bitten coves out between them. */
function indent(land: Float32Array, sea: number, strong: number) {
  for (let j = 0, i = 0; j < CELLS; j++)
    for (let k = 0; k < CELLS; k++, i++) {
      const near = smooth(0.32, 0.04, Math.abs((land[i] as number) - sea));
      if (near <= 0) continue;
      const bite = noise(k / 17, j / 17, 256, 81) + 0.5 * noise(k / 7, j / 7, 256, 82) - 0.75;
      land[i] = (land[i] as number) + 0.34 * strong * near * bite;
    }
}

/** How many falls there are, and how many cells of the fine map they keep apart. */
const [FALLS, APART] = [4, 26];
/** The wall the falls come down, in cells of the fine map from the island's middle. */
const WALL = { west: -116, east: 132, north: 80, south: -140 } as const;
/** How many cells' rain makes a stream, and how steep it must run to be a fall. */
const [STREAM, STEEP] = [34, 0.75];
/** Where the eye stands while they flow, from the island's middle, in kilometres. */
const FROM = { x: -1.85, z: -10.9, up: 0.36 } as const;

const AROUND = [-1, 0, 1].flatMap((j) =>
  [-1, 0, 1].flatMap((k) => (j || k ? [{ by: j * FINE + k, far: Math.hypot(j, k) * STEP }] : [])),
);

/** Whether nothing of `land` stands between a place on it and the eye. */
function inSight(land: Float32Array, at: number): boolean {
  const [k, j] = [at % FINE, (at / FINE) | 0];
  const [x, z] = [(k - MIDDLE * 2) * STEP, (j - MIDDLE * 2) * STEP];
  const high = land[at] as number;
  const far = Math.hypot(FROM.x - x, FROM.z - z);
  const [dk, dj, rise] = [(FROM.x - x) / far, (FROM.z - z) / far, (FROM.up - high) / far];
  for (let n = 3; n < 110; n += 2) {
    const i = Math.round(j + dj * n) * FINE + Math.round(k + dk * n);
    if ((land[i] as number) > high + rise * n * STEP + 0.03) return false;
  }
  return true;
}

/** Finds the falls of the wall the landslide left, on the fine map of the grown island: rain
 * gathers in its gullies, and each is followed down its floor for as long as that is steep. */
function* fallsOf(land: Float32Array): Growing<number[][]> {
  const cells: number[] = [];
  for (let j = WALL.south; j < WALL.north; j++)
    for (let k = WALL.west; k < WALL.east; k++)
      cells.push((j + MIDDLE * 2) * FINE + k + MIDDLE * 2);
  cells.sort((a, b) => (land[b] as number) - (land[a] as number));
  yield;
  const down = new Int32Array(land.length).fill(-1);
  const water = new Uint16Array(land.length);
  for (const at of cells) {
    let most = 0;
    for (const { by, far } of AROUND) {
      const steep = ((land[at] as number) - (land[at + by] as number)) / far;
      if (steep <= most) continue;
      most = steep;
      down[at] = at + by;
    }
    water[at] = (water[at] as number) + 1;
    const next = down[at] as number;
    if (next >= 0) water[next] = (water[next] as number) + (water[at] as number);
  }
  yield;
  const found: { way: number[]; worth: number }[] = [];
  for (const start of cells) {
    if ((water[start] as number) < STREAM || (water[start] as number) > STREAM * 3) continue;
    const way = [start];
    let gentle = 0;
    for (let at = start; way.length < 120 && gentle < 7; ) {
      const next = down[at] as number;
      if (next < 0) break;
      gentle = (land[at] as number) - (land[next] as number) < STEEP * STEP ? gentle + 1 : 0;
      way.push(next);
      at = next;
    }
    if (gentle) way.length -= gentle;
    if (way.length < 12) continue;
    let worth = 0;
    for (const [n, at] of way.entries())
      if (n && inSight(land, at))
        worth += (land[way[n - 1] as number] as number) - (land[at] as number);
    found.push({ way, worth });
  }
  yield;
  found.sort((a, b) => b.worth - a.worth);
  const falls: number[][] = [];
  for (const { way } of found) {
    const mine = way.map((at) => at % FINE);
    const isApart = falls.every((other) =>
      other.every((at) => mine.every((k) => Math.abs(k - (at % FINE)) > APART / 2)),
    );
    if (isApart) falls.push(way);
    if (falls.length === FALLS) break;
  }
  return falls;
}

/** Dykes and throats the lava rose through, set hard: the rain leaves them standing as
 * walls and spires. Where each lies from the middle, how it runs, in turns, its length
 * and its width, in kilometres. */
const HARD = [
  [0.95, -0.05, 0.04, 1.15, 0.5],
  [-0.05, 0.3, 0.12, 0.7, 0.26],
  [2.5, 0.6, 0.94, 0.8, 0.18],
  [-4, -1.1, 0.1, 0.5, 0.26],
] as const;

function* growing(): Growing<Land> {
  const warp = new Float32Array(COUNT);
  const soft = new Float32Array(COUNT);
  const wet = new Float32Array(COUNT);
  for (let j = 0, i = 0; j < CELLS; j++) {
    if (j % ROWS === 0) yield;
    for (let k = 0; k < CELLS; k++, i++) {
      const [x, y] = [k / 40, j / 40];
      warp[i] = layered(x + 3, y + 5, 256, 4, 11) - 0.5;
      // Dykes and old lava lakes are far harder than the ash and thin flows between.
      const hard = smooth(0.52, 0.74, layered(x * 1.7 + 20, y * 1.7 + 9, 256, 3, 23));
      const grain = noise(x * 9, y * 9, 256, 31);
      const [dx, dz] = [(k - MIDDLE) * CELL, (j - MIDDLE) * CELL];
      const bent = 1 + (warp[i] as number) * 1.6;
      let dyke = 0;
      for (const [x, z, turn, long, wide] of HARD) {
        const [c, s] = [Math.cos(turn * 6.283), Math.sin(turn * 6.283)];
        const [a, b] = [(dx - x) * c + (dz - z) * s, (dz - z) * c - (dx - x) * s];
        dyke = Math.max(dyke, 1 - smooth(0.4, 1, Math.hypot(a / long, b / wide) * bent));
      }
      soft[i] = lerp(
        lerp(1.5, 0.4, hard) * (0.65 + 0.7 * grain),
        0.13,
        dyke * (0.55 + 0.45 * grain),
      );
      wet[i] = Math.min(1, Math.max(0, 0.72 - dz * 0.09 - dx * 0.035 + (warp[i] as number) * 0.5));
    }
  }
  const rain = wet.map((value) => 0.35 + 0.65 * value);
  const water = new Float32Array(COUNT);
  const fresh = new Float32Array(COUNT);
  const heights: Float32Array<ArrayBuffer>[] = [];
  const hot: Float32Array[] = [];
  for (const age of GROWING) {
    yield;
    const land = yield* volcano(age, warp);
    yield;
    hot.push(
      age <= 1
        ? new Float32Array(COUNT)
        : yield* pour(land, 30 + age * 34, along(WIDE, age), fresh, 90 + age * 7),
    );
    if (age > 6) {
      drain(land);
      yield;
      for (let worn = 6.5; worn < age; worn += 1) yield* wear(land, soft, rain, 0, 0.004, water);
    }
    heights.push(land);
  }
  const land = (heights.at(-1) as Float32Array).slice();
  let shore: Float32Array = warp;
  let passes: Float32Array = warp;
  let falls: Land["falls"] = [];
  let gullies: Float32Array = warp;
  let age: number = 10;
  const YEARS = 0.5;
  for (const kept of WEARING) {
    for (; age < kept; age += YEARS)
      yield* wear(land, soft, rain, sunkAt(age), (age < 13 ? 0.02 : 0.028) * YEARS, water);
    if (kept === 13.5) {
      gullies = yield* carve(land, soft, rain, sunkAt(kept));
      const grown = new Float32Array(gullies.length);
      refine(heights.at(-1) as Float32Array, grown);
      for (let i = 0; i < grown.length; i++)
        grown[i] = (grown[i] as number) + (gullies[i] as number);
      yield;
      falls = yield* fallsOf(grown);
    }
    if (kept === 12) {
      shore = fromShore(land, sunkAt(12));
      yield;
      passes = passesOf(water, shore);
    }
    heights.push(land.slice());
  }
  const crust = yield* wrinkle();
  for (const [n, land] of heights.entries()) {
    const age = AGES[n] as number;
    const strong = smooth(6.5, 8.5, age) * (1 - smooth(12.5, 15, age));
    if (strong <= 0) continue;
    indent(land, sunkAt(age), strong);
    yield;
  }
  return { heights, gullies, crust, hot, falls, shore, passes, fresh, wet };
}

/** The land, the same for every scene. */
export const land = gradual(growing);

/** Fills `out` with the land at `age`, over the sea of that age, and `hot` with how its
 * lava glows. */
export function landAt({ heights, hot }: Land, age: number, out: Float32Array, heat: Float32Array) {
  let next = 1;
  while (next < AGES.length - 1 && age > (AGES[next] as number)) next++;
  const [from, to] = [AGES[next - 1] as number, AGES[next] as number];
  const by = Math.min(1, Math.max(0, (age - from) / (to - from)));
  const [a, b] = [heights[next - 1] as Float32Array, heights[next] as Float32Array];
  const sunk = sunkAt(age);
  for (let i = 0; i < COUNT; i++) out[i] = lerp(a[i] as number, b[i] as number, by) - sunk;
  const alight = 1 - smooth(6, 9.4, age);
  const [c, d] = [hot[next - 1], hot[next]];
  if (alight <= 0 || !c || !d) {
    heat.fill(0);
    return;
  }
  for (let i = 0; i < COUNT; i++)
    heat[i] = ((c[i] as number) * (1 - by) + (d[i] as number) * by) * alight;
}

/** Fills `out` with the fine map of the land at `age`, from its broad heights then, in the
 * broad map's rows `from` to `to`: the small gullies deepen with age, and new lava lies
 * rough. */
export function detail(
  { gullies, crust }: Land,
  broad: Float32Array,
  age: number,
  out: Float32Array,
  from: number,
  to: number,
) {
  refine(broad, out, from, to);
  const cut = smooth(7.6, 12.5, age);
  const lumpy = 0.05 * (1 - smooth(8, 12, age));
  // Before there is a reef the open sea cuts cliffs, and leaves the hardest rock standing off
  // them.
  const cliffs = smooth(6.6, 8.2, age) * (1 - smooth(12.8, 14.6, age));
  for (let i = from * 2 * FINE; i < to * 2 * FINE; i++) {
    const high = out[i] as number;
    if (high <= 0) {
      if (cliffs > 0 && high > -0.12)
        out[i] = Math.max(high, rockAt(i % FINE, (i / FINE) | 0) * cliffs);
      continue;
    }
    // The shore is the broad map's, so no rock comes and goes along it.
    const inland = Math.min(1, high * 14);
    out[i] = high + ((gullies[i] as number) * cut + (crust[i] as number) * lumpy) * inland;
    if (cliffs > 0 && high < 0.4)
      out[i] = (out[i] as number) + cliffs * cliffAt(i % FINE, (i / FINE) | 0, high);
  }
}
