import { spread } from "./quasar-day.ts";
import { FIELD, FRAMES, GRID, LOBES, SHOCK } from "./quasar-lobes-table.ts";
import { openTable } from "./quasar-table.ts";
import { bendsOf, veilOf } from "./quasar-veil.ts";
import { layered, smooth } from "./scene-noise.ts";
import { keep, type Steps } from "./steps.ts";

/** One moment of a lobe: a jet's old gas, as a radio telescope sees it, and what it does to
 * the cluster's hot gas around it. Both come from one simulation of a jet of hot, thin,
 * magnetised gas driven into a cluster's denser gas, seen from two sides, one a lobe. */
export interface Moment {
  hour: number;
  /** How far the lobe has reached, as a share of its fullest. */
  long: number;
  /** Its light on a grid along the jet and across it, 0 to 1, with its threads. */
  light: Float32Array;
  /** How much denser the hot gas is along each line of sight, as a share: below 0 inside
   * the lobe, above it in the shell pushed up round it. */
  shock: Float32Array;
  /** How far the jet strays from its line, at every twentieth of the lobe's length. */
  path: readonly number[];
}

/** The light's grid is this many times finer than the table's. */
const FINER = 3;
export const FINE = { wide: GRID.wide * FINER, high: GRID.high * FINER } as const;
/** A picture's value between its places. */
function between(from: Float32Array, wide: number, high: number, x: number, y: number): number {
  const [cx, cy] = [Math.min(wide - 1.001, Math.max(0, x)), Math.min(high - 1.001, Math.max(0, y))];
  const [i, j] = [Math.floor(cx), Math.floor(cy)];
  const [fx, fy] = [cx - i, cy - j];
  const at = j * wide + i;
  const top = (from[at] as number) * (1 - fx) + (from[at + 1] as number) * fx;
  const low = (from[at + wide] as number) * (1 - fx) + (from[at + wide + 1] as number) * fx;
  return top * (1 - fy) + low * fy;
}

const bends = bendsOf(FINE);

/** How far each place of a lobe's grid is behind in what runs outward through it, in turns:
 * more the farther out, but so unevenly that no front ever shows. */
export const lags = keep(function* () {
  const lag = new Float32Array(FINE.wide * FINE.high);
  for (let i = 0; i < lag.length; i++) {
    if (i % (FINE.wide * 16) === 0) yield;
    const [x, y] = [i % FINE.wide, Math.floor(i / FINE.wide)];
    lag[i] = x * 0.0035 + 2.4 * layered(x * 0.014 + 9, y * 0.022 + 9, 256, 2, 137);
  }
  return lag;
});

/** How the front is worn, in places of the table's grid: how much room
 * it leaves before the grid's end, how much farther its middle stands out than its sides, how deep the bays in it go, how far at most a row is drawn out to reach
 * it, and over how much its edge thins out, from the hardest to the softest. The simulation's
 * own ran flat against its wall in the end. */
const WORN = { room: 8, round: 48, deep: 17, far: 44, hard: 4, soft: 34 } as const;
/** How deep the bays are at each row across the lobe, and over how much the row thins. */
const BAYS = Float32Array.from({ length: GRID.high }, (_, y) => {
  const bent = layered(y * 0.05 + 31, 5, 256, 2, 149) - 0.5;
  const [large, small] = [Math.sin(y * 0.1 + 5 * bent) ** 2, Math.sin(y * 0.27 + 9 * bent) ** 2];
  return WORN.deep * (0.7 * large + 0.3 * small);
});
const THINS = Float32Array.from({ length: GRID.high }, (_, y) => {
  const soft = smooth(0.35, 0.65, layered(y * 0.07 + 40, 7, 256, 2, 157));
  return WORN.hard + (WORN.soft - WORN.hard) * soft;
});

/** The heads of the near lobe and the far one. */
const HEADS = [
  { from: 0.5, aside: 19 },
  { from: 0.36, aside: 0 },
] as const;

/** What a lobe has been through by a moment: how far its front is worn, how strongly the jet
 * strikes it, and how far the old gas has spread since, each 0 to 1. */
interface Been {
  worn: number;
  struck: number;
  spread: number;
  /** Where the last moment has the most of its gas: from which share of its length on, and how
   * far aside, in places of the table's grid. That is what spreads. */
  head: (typeof HEADS)[number];
  /** How finely its sheets are crumpled: large folds break up into small ones. */
  finer: number;
}

/** Each row's number, evened with those so many rows each way. */
const evened = (rows: Float32Array, over: number) =>
  rows.map((_, y) => {
    let sum = 0;
    for (let k = -over; k <= over; k++)
      sum += rows[Math.min(rows.length - 1, Math.max(0, y + k))] as number;
    return sum / (2 * over + 1);
  });

/** Where each row across a lobe ends. */
function endsOf(coarse: Float32Array): Float32Array {
  const { wide, high } = GRID;
  const edge = Float32Array.from({ length: high }, (_, y) => {
    let x = wide - 1;
    while (x > 0 && (coarse[y * wide + x] as number) < 0.1) x--;
    return x;
  });
  return evened(edge, 3);
}

/** How far each row is drawn out, so that they end in a round head with bays, as wide as the
 * lobe is. Rows side by side go nearly as far, or they'd come apart in fingers. */
function drawnOut(fronts: Float32Array): Float32Array {
  const { wide } = GRID;
  const inside = (front: number) => front > 0.45 * wide;
  const [first, last] = [fronts.findIndex(inside), fronts.findLastIndex(inside)];
  const top = Math.max(...fronts);
  const out = fronts.map((_, y) => {
    // What lies beyond the head goes with its side, so that its corners are round.
    const row = Math.min(last, Math.max(first, y));
    const aside = (2 * (row - first)) / Math.max(1, last - first) - 1;
    const round = WORN.round * (1 - Math.sqrt(1 - aside * aside));
    const head = top - WORN.room - round - (BAYS[row] as number);
    return Math.max(-WORN.far, Math.min(WORN.far, head - (fronts[row] as number)));
  });
  return evened(evened(out, 4), 4);
}

/** The table's light, with its front worn, and spread: old gas rises and widens, and what
 * was all in its head fills it. */
function* shaped(flat: Float32Array, { worn, spread, head }: Been): Steps<Float32Array> {
  const { wide, high } = GRID;
  const coarse = new Float32Array(wide * high);
  const fronts = endsOf(flat);
  const out = drawnOut(fronts);
  for (let y = 0; y < high; y++) {
    if (y % 16 === 0) yield;
    // Nothing of it may end where the grid does.
    const ends = smooth(0, 9, Math.min(y, high - 1 - y));
    const from = high / 2 + (y - high / 2) * (1 - 0.22 * spread) + spread * head.aside;
    const row = Math.min(high - 1, Math.round(from));
    const front = fronts[row] as number;
    const far = worn * (out[row] as number);
    const want = Math.max(1, front + far);
    for (let x = 0; x < wide; x++) {
      const own = x + spread * (head.from * wide - (head.from + 0.04) * x);
      const at = own - far * smooth(0.3 * want, want, own);
      const edge = lerp(1, smooth(-2, THINS[row] as number, front - at), worn);
      // What has spread leaves the galaxy itself clear.
      const root = lerp(1, smooth(0.06 * wide, 0.34 * wide, x), spread);
      coarse[y * wide + x] =
        between(flat, wide, high, at, from) * smooth(wide - 1, wide - 5, at) * ends * edge * root;
    }
  }
  // The table is soft; this brings its own arcs out again.
  return coarse.map((own, i) => {
    const [x, y] = [i % wide, Math.floor(i / wide)];
    if (own === 0 || x < 2 || y < 2 || x >= wide - 2 || y >= high - 2) return own;
    const round =
      ((coarse[i - 2] as number) +
        (coarse[i + 2] as number) +
        (coarse[i - 2 * wide] as number) +
        (coarse[i + 2 * wide] as number)) /
      4;
    return Math.max(0, own + 1.3 * (own - round));
  });
}

/** Where along the front the jet strikes: where it is brightest. */
function struckAt(coarse: Float32Array, fronts: Float32Array): number {
  const { wide, high } = GRID;
  let [tip, most] = [high / 2, 0];
  for (let y = high * 0.25; y < high * 0.75; y++) {
    let sum = 0;
    for (let k = 1; k <= 7; k++)
      sum += coarse[y * wide + Math.max(0, Math.round(fronts[y] as number) - k)] as number;
    if (sum > most) [tip, most] = [y, sum];
  }
  return tip;
}

/** How much of a lobe's light is its smooth glow, and how much its folded sheets. */
const [GLOW, FOLDS] = [0.22, 0.82];
/** From how bright on its light comes ever slower to 1, so that nothing burns out flat. */
const SHOULDER = 0.6;
/** How soon the light of folds that lie over one another stops adding up. */
const CALMS = 0.2;
/** How strong the field must be to say which way the flow runs. */
const RUNS_NOWHERE = 12;

/** The lobe's light: a smooth glow, the folded sheets that hang in it, and a small hot spot
 * where the jet strikes its front. */
function* lightOf(
  { coarse: flat, along, aslant }: Frame,
  been: Been,
  small: boolean,
): Steps<Float32Array> {
  const { wide, high } = GRID;
  const coarse = yield* shaped(flat, been);
  yield;
  const fronts = endsOf(coarse);
  const tip = struckAt(coarse, fronts);
  const place = (at: number) => (at + 0.5) / FINER - 0.5;
  const veil = yield* veilOf(
    FINE,
    yield* bends.steps(),
    {
      finer: been.finer,
      bright: (x, y) => between(coarse, wide, high, place(x), place(y)),
      run: (x, y) => {
        const [fx, fy] = [(place(x) + 0.5) / 2 - 0.5, (place(y) + 0.5) / 2 - 0.5];
        const more = between(along, FIELD.wide, FIELD.high, fx, fy);
        const lean = between(aslant, FIELD.wide, FIELD.high, fx, fy);
        const sure = Math.hypot(more, lean) + RUNS_NOWHERE;
        return [more / sure, lean / sure];
      },
    },
    small,
  );
  const light = new Float32Array(FINE.wide * FINE.high);
  for (let y = 0; y < FINE.high; y++) {
    if (y % 4 === 0) yield;
    const gy = place(y);
    const row = Math.min(high - 2, Math.max(0, Math.floor(gy)));
    const front = lerp(fronts[row] as number, fronts[row + 1] as number, gy - row);
    // Where the front falls away it isn't struck.
    const slope = (fronts[row + 1] as number) - (fronts[row] as number);
    const near = Math.exp(-(((gy - tip) / 15) ** 2) - (slope / 2) ** 2);
    for (let x = 0; x < FINE.wide; x++) {
      const at = y * FINE.wide + x;
      const gx = place(x);
      const own = between(coarse, wide, high, gx, gy);
      const folds = veil[at] as number;
      if (own < 0.004 && folds < 0.004) continue;
      // Where many folds meet, their light doesn't go on adding up.
      let sum = GLOW * own + (FOLDS * folds) / (1 + (CALMS * folds) / (own + 0.12));
      if (been.struck > 0) {
        const off = front - gx;
        const rim = off > -1 ? Math.exp(-Math.max(0, off) / 2) * near : 0;
        const spot = Math.exp(-((off - 2.5) ** 2 / 2 + (gy - tip) ** 2 / 4));
        sum += been.struck * (0.3 * Math.min(1, own * 5) * rim + 0.95 * spot);
      }
      light[at] =
        sum < SHOULDER ? sum : 1 - (1 - SHOULDER) * Math.exp((SHOULDER - sum) / (1 - SHOULDER));
    }
  }
  return light;
}

const lerp = (from: number, to: number, by: number) => from + (to - from) * by;

/** The table's pictures, read one after another, once: for each moment its light, its shock
 * and the way its field runs. */
interface Frame extends Omit<Moment, "light"> {
  side: number;
  coarse: Float32Array;
  along: Float32Array;
  aslant: Float32Array;
}
const table = keep(function* () {
  const next = openTable(LOBES);
  const pictures: Frame[] = [];
  for (const frame of FRAMES) {
    const coarse = next("light", GRID.wide, GRID.high, GRID.cut).map(
      (value) => (Math.max(0, value) / 255) ** 1.25,
    );
    yield;
    const shock = next("shock", SHOCK.wide, SHOCK.high, SHOCK.cut).map((value) => value / 100);
    const along = next("field", FIELD.wide, FIELD.high, FIELD.cut);
    const aslant = next("field", FIELD.wide, FIELD.high, FIELD.cut);
    pictures.push({ ...frame, coarse, shock, along, aslant });
    yield;
  }
  return pictures;
});

/** When the old gas has spread as far as it does, an hour past midnight: a moment the table
 * doesn't have, made from its last. */
const SPREAD = 25;
/** How many moments a lobe has, and the hour of each, past 24 after midnight. */
export const HOURS = [...FRAMES.filter(({ side }) => side === 0).map(({ hour }) => hour), SPREAD];

/** The `n`th moment of the near lobe (`side` 0) or of the far one. */
export function* momentOf(side: number, n: number, small: boolean): Steps<Moment> {
  const frames = (yield* table.steps()).filter((own) => own.side === side);
  const [frame, hour] = [frames[Math.min(n, frames.length - 1)], HOURS[n]];
  if (!frame || hour === undefined) throw new Error(`The far or near lobe has no moment ${n}.`);
  const { long, path, shock } = frame;
  // The jet fails after 17, and nothing strikes the front any more.
  const been: Been = {
    worn: 0.2 + 0.8 * smooth(10.5, 14, hour),
    struck: smooth(8, 9, hour) * smooth(19, 16.5, hour),
    spread: spread(hour),
    head: HEADS[side === 0 ? 0 : 1],
    finer: 1 + 0.45 * smooth(10, 15, hour),
  };
  return { hour, long, path, shock, light: yield* lightOf(frame, been, small) };
}
