import { pixelArt } from "@matter/ui";
import { folded } from "./newworlds-sea.ts";
import { smooth } from "./scene-noise.ts";
import { type Kept, keep, type Steps } from "./steps.ts";

/** The disc is mapped by turn round the star and by the root of how far out, so the inner
 * disc is mapped finely too, and a little more finely on our side. Lengths are in outer
 * radii of the disc, about a hundred times as far as the Earth is from the Sun. */
const EVENLY = { turns: 1120, rings: 270 } as const;
const CLOSER = { turns: 120, rings: 40 } as const;
export const TURNS = EVENLY.turns + CLOSER.turns;
export const RINGS = EVENLY.rings + CLOSER.rings;
/** How far out the map goes. */
export const REACH = 1.7;
/** What the map holds at a place: how thick with dust the midplane is, how fast that thins
 * with height, how high the star's light passes, and how squarely it falls there. */
export const HOLDS = 4;

const TAU = Math.PI * 2;
const TILE = 512;
const EVEN = 5;

/** Where in the map a turn from -π to π is, and a root of how far out from 0 to that of
 * `REACH`: both as tables of `FINELY` places with the last one twice. We are at turn 0. */
export const FINELY = 4096;
const tabled = (placeAt: (share: number) => number) =>
  Float32Array.from({ length: FINELY + 2 }, (_, k) => placeAt(Math.min(1, k / FINELY)));
export const TURN_AT = tabled(
  (share) => EVENLY.turns * share + CLOSER.turns * smooth(-0.75, 0.75, (share - 0.5) * TAU),
);
export const RING_AT = tabled((share) => {
  const root = share * Math.sqrt(REACH);
  return (EVENLY.rings - 1) * share + CLOSER.rings * smooth(0.66, 0.99, root);
});
/** The share at which such a table comes to `place`. */
const shareOf = (table: Float32Array, place: number) => {
  let [low, high] = [0, FINELY];
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if ((table[middle] as number) <= place) low = middle;
    else high = middle;
  }
  const [a, b] = [table[low] as number, table[high] as number];
  return (low + Math.min(1, (place - a) / (b - a))) / FINELY;
};
const TURN_OF = Float32Array.from({ length: TURNS }, (_, t) => (shareOf(TURN_AT, t) - 0.5) * TAU);
const OUT_OF = Float32Array.from(
  { length: RINGS + 2 },
  (_, ring) => REACH * shareOf(RING_AT, ring) ** 2 + 0.012 * Math.max(0, ring - RINGS + 1),
);
const [COS, SIN] = [TURN_OF.map(Math.cos), TURN_OF.map(Math.sin)];

/** Unevenness that repeats every `TILE` places both ways, 0 mean and about 1 deep. */
function* tileOf(seed: number, first: number, octaves: number, falls: number): Steps<Float32Array> {
  const next = pixelArt.seeded(seed);
  const out = new Float32Array(TILE * TILE);
  let size = 1;
  for (let octave = 0; octave < octaves; octave++) {
    const cells = first << octave;
    if (cells > TILE / 2) break;
    const grid = Float32Array.from({ length: cells * cells }, () => next() * 2 - 1);
    const by = cells / TILE;
    for (let y = 0; y < TILE; y++) {
      if (y % 32 === 0) yield;
      const gy = Math.floor(y * by);
      const ty = y * by - gy;
      const sy = ty * ty * ty * (ty * (ty * 6 - 15) + 10);
      const [r0, r1] = [gy * cells, ((gy + 1) % cells) * cells];
      for (let x = 0; x < TILE; x++) {
        const gx = Math.floor(x * by);
        const tx = x * by - gx;
        const sx = tx * tx * tx * (tx * (tx * 6 - 15) + 10);
        const x1 = (gx + 1) % cells;
        const a = (grid[r0 + gx] as number) * (1 - sx) + (grid[r0 + x1] as number) * sx;
        const b = (grid[r1 + gx] as number) * (1 - sx) + (grid[r1 + x1] as number) * sx;
        const at = y * TILE + x;
        out[at] = (out[at] as number) + (a * (1 - sy) + b * sy) * size;
      }
    }
    size *= falls;
  }
  let sum = 0;
  for (const value of out) sum += value * value;
  const by = 1 / Math.sqrt(sum / out.length);
  return out.map((value) => value * by);
}
const billows: Kept<Float32Array> = keep(() => tileOf(11, 5, 6, 0.6));
export const ruffled: Kept<Float32Array> = keep(() => tileOf(29, 9, 5, 0.72));
/** The same, evened out over as many places outward as the map's rings lie apart: sampled
 * once a ring, anything finer would break into squares. */
const evened: Kept<Float32Array> = keep(function* () {
  const from = yield* ruffled.steps();
  const out = new Float32Array(from.length);
  for (let y = 0; y < TILE; y++) {
    if (y % 32 === 0) yield;
    for (let x = 0; x < TILE; x++) {
      let sum = 0;
      for (let by = -EVEN; by <= EVEN; by++)
        sum += (from[((y + by) & (TILE - 1)) * TILE + x] as number) * (EVEN + 1 - Math.abs(by));
      out[y * TILE + x] = (sum / (EVEN + 1) ** 2) * 1.25;
    }
  }
  return out;
});
export function* tiles(): Steps<void> {
  yield* billows.steps();
  yield* evened.steps();
  yield* folded.steps();
}

const at = (tile: Float32Array, x: number, y: number) => {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const x0 = xi & (TILE - 1);
  const x1 = (xi + 1) & (TILE - 1);
  const r0 = (yi & (TILE - 1)) * TILE;
  const r1 = ((yi + 1) & (TILE - 1)) * TILE;
  const a = (tile[r0 + x0] as number) * (1 - fx) + (tile[r0 + x1] as number) * fx;
  const b = (tile[r1 + x0] as number) * (1 - fx) + (tile[r1 + x1] as number) * fx;
  return a * (1 - fy) + b * fy;
};

/** A world gathering in the disc. */
export interface Gatherer {
  /** How far out, and where on its way round. */
  out: number;
  turn: number;
  /** Its weight against the star's. */
  mass: number;
}
export interface DiscState {
  /** How much dust and gas there is, and how puffed up it is, against the young disc. */
  much: number;
  puffed: number;
  /** How stirred it is. */
  stirred: number;
  /** Where the disc begins and ends. */
  inner: number;
  outer: number;
  worlds: readonly Gatherer[];
  /** How far the sea close under us has parted, 0 to 1. */
  parted: number;
  /** How far the wall round the star has lost its roundness, 0 to 1. */
  broken: number;
}

/** How thick the gas is for its distance out, at the disc's edge, and how that grows. */
const PUFF = 0.085;
const FLARE = 0.4;
/** Radians a tick at the disc's edge. */
const PACE = 4e-5;
/** How long an eddy lives, in ticks: two sets of them come and go in turn, so none is ever
 * wound up tight. */
const LIVES = 3600;
/** How far eddies trail behind for each step outward, in radians for each e-fold. */
const TRAILS = 1.9;
/** How abruptly the dust ends at its top: its thinning with height goes as the square of a
 * still gas's, for stirred dust is cut off like the top of a cloud. */
export const CRISP = 0.5;
/** How much a slope's way toward the star tells in its light. */
const SLOPES = 0.7;
/** The wall round the star once it is lopsided: where on its way round it stands highest and
 * where grains have gathered in a clump, how far out that is against the wall, and how fast
 * the arm that leaves it winds outward. */
const WALL = { high: 2.75, clump: 2.05, out: 1.28, winds: 0.25 } as const;
/** Close by, arms trail this much further in for each radian on; how many times the tile of
 * folds goes into an outer radius, for the broad ones and the fine; how fast they drift. */
const ARMS = { trails: 0.34, broad: 1.5, fine: 5.3, drifts: 1.6e-6 } as const;
/** How readily the gas flows back into a lane a world has cleared. */
const VISCOUS = 2e-3;

/** The rings to a root of an outer radius, were they even. */
const ROOTS_A_RING = (EVENLY.rings - 1) / Math.sqrt(REACH);
const outOf = (ring: number) => OUT_OF[ring] as number;

/** Where a world's wake lies at `out`, against the world: a density wave wound up by the
 * disc's shear (Rafikov 2002, as Muto and others 2012 write it). */
function wakeAt(out: number, world: number): number {
  const x = out / world;
  const h = PUFF * world ** FLARE * 1.25;
  const [a, b] = [1.5, 0.25];
  const lag =
    x ** (1 + b) * (1 / (1 + b) - x ** -a / (1 - a + b)) - (1 / (1 + b) - 1 / (1 - a + b));
  return (-Math.sign(x - 1) / h) * lag;
}

/** How far the disc goes round in a tick at a place, in radians, seen from where we are, for
 * we go round too: what is further in overtakes. */
export const roundAt = (out: number) => PACE * ((out + 0.05) ** -1.5 - 1);

export function makeMap() {
  const map = new Float32Array((RINGS + 1) * TURNS * HOLDS);
  /** For each turn, how high the star's light passes and the dust reaches, as an angle, at
   * the ring before. */
  const passes = new Float32Array(TURNS);
  const last = new Float32Array(TURNS);
  /** How high the dust of each ring reaches, as a share of how far out it is, and the most
   * any ring near it does: above that a sight can hurry on. */
  const highest = new Float32Array(RINGS + 1);
  const tops = new Float32Array(RINGS + 1);
  /** Works out rings `from` to `to`. The star's light goes outward, so they go in turn. */
  const fill = (from: number, to: number, state: DiscState, tick: number) => {
    const folds = folded.get();
    const drift = ((tick * ARMS.drifts) % 1) * TILE;
    const [big, fine, even] = [billows.get(), ruffled.get(), evened.get()];
    const life = [0, 0.5].map((off) => {
      const way = (((tick / LIVES + off) % 1) + 1) % 1;
      return { age: way * LIVES, share: Math.sin(Math.PI * way), own: off * 300 };
    });
    for (let ring = from; ring < to; ring++) {
      if (ring === 0) {
        passes.fill(-1);
        last.fill(0);
      }
      const apart = Math.log(outOf(ring + 1) / Math.max(1e-4, outOf(ring)));
      // How far a shadow comes down again by the next ring.
      const lowers =
        0.986 ** ((Math.sqrt(outOf(ring + 1)) - Math.sqrt(outOf(ring))) * ROOTS_A_RING);
      const out = Math.max(0.002, outOf(ring));
      const small = out > 0.42 ? even : fine;
      const kepler = roundAt(out);
      const trails = TRAILS * Math.log(out + 0.03);
      const h0 = PUFF * out ** FLARE * state.puffed;
      const edge = 1 - smooth(state.outer * 0.7, state.outer * 1.35, out);
      const base = (state.much * edge * 70) / (h0 * out ** 0.9 * 12);
      const y = Math.log(out) * 118;
      const wakes = state.worlds.map((world) => {
        const h = PUFF * world.out ** FLARE;
        // How deep and wide a lane is, by its world's weight (Kanagawa and others 2015, 2016).
        const deep = 1 / (1 + (0.04 * world.mass ** 2) / (h ** 5 * VISCOUS));
        const wide = 0.41 * Math.sqrt(world.mass) * (h ** 3 * VISCOUS) ** -0.25 * world.out;
        const off = (out - world.out) / Math.max(1e-4, wide * 0.5);
        return {
          // Its lane is a little off centre, and dust gathers more on one side of the lip.
          leans: (0.055 * world.out) / Math.max(1e-4, wide * 0.5),
          cos: Math.cos(world.out * 23),
          sin: Math.sin(world.out * 23),
          deep,
          off,
          turn: world.turn + wakeAt(out, world.out),
          strong:
            Math.min(1.4, (world.mass / h ** 3) * 0.55) *
            Math.exp(-Math.abs(out / world.out - 1) * 1.1),
          thin: 0.09 + 0.35 * Math.abs(out / world.out - 1),
        };
      });
      // Far out, eddies are as wide as the disc is thick, and small against the turn.
      const ruffles = 0.35 + 0.75 * smooth(0.15, 0.8, out);
      const closeOut = smooth(0.34, 0.5, out) * smooth(1.25, 0.95, out);
      let top = 0;
      const row = ring * TURNS * HOLDS;
      for (let t = 0; t < TURNS; t++) {
        const turn = TURN_OF[t] as number;
        let much = 0;
        let rough = 0;
        for (const { age, share, own } of life) {
          const x = ((turn - kepler * age + trails) / TAU) * TILE;
          const warp = at(big, x * 1 + own, y * 0.5 + own) * 9;
          much += share * at(big, x * 2 + own + warp, y * 1.0 + own + warp);
          rough += share * at(small, x * 4 + own + warp * 3, y * 4 - own + warp);
        }
        const close = closeOut * smooth(0.95, 0.6, turn < 0 ? -turn : turn);
        // Close by, folds take the place of ruffles.
        rough *= 1 - 0.75 * close;
        const eddy = state.stirred * (0.8 * much + ruffles * rough);
        let dense = Math.exp(0.75 * eddy);
        let high = 1 + 0.12 * state.stirred * (0.9 * much + 1.1 * ruffles * rough);
        const { broken } = state;
        if (out < 0.7) {
          const uneven =
            0.27 * Math.cos(turn - 1.1) + 0.13 * Math.cos(2 * turn + 0.6) + 0.13 * much;
          const wall = out / (state.inner * (1 + broken * uneven));
          dense *= smooth(0.75, 1.15 + 0.35 * broken, wall + 0.12 * broken * rough);
          if (broken > 0) {
            let behind = (WALL.clump - turn) % TAU;
            if (behind < 0) behind += TAU;
            const close = Math.exp(-(((wall - 1.2) / 0.5) ** 2)) * broken;
            high *= 1 + close * (0.75 * Math.max(0, Math.cos(turn - WALL.high)) - 0.25);
            const beside = Math.min(behind, TAU - behind);
            const clump =
              broken * Math.exp(-((beside / 0.34) ** 2) - ((wall - WALL.out) / 0.2) ** 2);
            const lies = Math.log(wall / WALL.out) - WALL.winds * behind + 0.05 * much;
            const arm = broken * Math.exp(-((lies / 0.1) ** 2)) * smooth(6.2, 3.4, behind);
            dense *= (1 + 7 * clump) * (1 + 6 * arm) * (1 - 0.6 * broken * (1 - arm));
            high *= (1 + 0.5 * clump) * (1 + 0.45 * arm);
          }
        }
        for (const { deep, off, turn: lies, strong, thin, leans, cos, sin } of wakes) {
          let round = (turn - lies) % TAU;
          if (round > Math.PI) round -= TAU;
          else if (round < -Math.PI) round += TAU;
          const wake = Math.abs(round) > 2.6 * thin ? 0 : strong * Math.exp(-((round / thin) ** 2));
          const way = (COS[t] as number) * cos - (SIN[t] as number) * sin;
          const ragged = off + (0.26 + 0.3 * broken) * much + leans * (1 + 1.6 * broken) * way;
          if (wake === 0 && Math.abs(ragged) > 3.4) continue;
          const gap = Math.exp(-(ragged ** 4) * 0.4);
          const lip = Math.exp(-((Math.abs(ragged) - 1.75) ** 2) * 3) * (1 - deep);
          dense *= (1 - gap * (1 - deep)) * (1 + 1.6 * wake) * (1 + (0.6 + 0.9 * way) * lip);
          high *=
            (1 + 0.24 * wake) * (1 + (0.06 + 0.07 * way) * lip) * (1 - 0.35 * gap * (1 - deep));
        }
        if (close > 0) {
          const along = out + ARMS.trails * turn;
          const u = turn * 0.8 * TILE;
          const v = along * TILE;
          const broad = at(folds, u * ARMS.broad - drift, v * ARMS.broad);
          const small = at(folds, u * ARMS.fine - drift * 3 + 70, v * ARMS.fine + 31);
          const folds2 = broad + 0.42 * small;
          dense *= Math.exp(close * (0.9 * folds2 - 3.4 * state.parted * smooth(0.25, -1, folds2)));
          high *= 1 + close * (0.15 * broad + 0.1 * small);
        }
        const h = Math.max(0.2 * h0, h0 * high);
        const thick = base * dense;
        // How high above the midplane the star's light grazes by, as an angle: where the
        // dust it has come through stops one ray in e.
        const own = h * Math.sqrt(2 * Math.sqrt(Math.log(1 + thick * out * 0.35) / CRISP));
        if (own > top) top = own;
        const reached = Math.max((passes[t] as number) * lowers, own);
        passes[t] = reached;
        const cell = row + t * HOLDS;
        // A slope that rises away from the star faces it, and one that falls turns away.
        const rises = (own - (last[t] as number)) / (apart * own + 1e-6);
        last[t] = own;
        const faces = Math.min(3.2, Math.max(0.12, 0.45 + rises * SLOPES));
        map[cell] = thick;
        map[cell + 1] = 1 / (2 * h * h * out * out);
        map[cell + 2] = reached;
        map[cell + 3] = faces;
      }
      highest[ring] = top;
    }
    if (to < RINGS) return;
    for (let ring = 0; ring <= RINGS; ring++) {
      const [inmost, outmost] = [outOf(ring) * 0.74, outOf(ring) * 1.28];
      let most = 0;
      for (let k = ring; k >= 0 && outOf(k) >= inmost; k--)
        most = Math.max(most, highest[k] as number);
      for (let k = ring; k < RINGS && outOf(k) <= outmost; k++)
        most = Math.max(most, highest[k] as number);
      tops[ring] = 1.12 * most + 0.002;
    }
  };
  return { map, tops, fill };
}
