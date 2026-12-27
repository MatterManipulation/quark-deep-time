import { pixelArt } from "@matter/ui";
import { layered, smooth } from "./scene-noise.ts";
import { keep, type Steps } from "./steps.ts";

const { seeded } = pixelArt;

/** A lobe's gas hangs in thin sheets, crumpled by the flow. Seen through, a sheet is a veil,
 * and where it folds over it lies along our sight and shines: so its threads taper, fork and
 * cross as folds do, and none is like the next. Light is laid out evenly on a sheet, the
 * sheet is bent, and where the light falls is what is seen. */

/** The bends are worked out on a grid of this many of the light's places. */
const EACH = 2;
/** The waves that bend the sheets: how many, from how long to how short, in the light's
 * places, and how hard each of them bends. The broad ones make the few large folds, and the
 * fine ones the web between them. */
const BROAD = { seed: 0x3d7, many: 40, long: 170, short: 22, hard: 0.17 } as const;
const FINE = { seed: 0x1f3, many: 44, long: 46, short: 7, hard: 0.2 } as const;
/** How much of a bend goes along the flow: most of it goes across, so folds run with it. */
const ALONG = 0.3;
/** The flow draws the bends out, and the folds with them: so many steps each way, of so many
 * places of the bends' grid, and how much of a bend that leaves as it was. */
const DRAWN = { steps: 9, long: 2.4, kept: 0.3, evens: 1.9 } as const;
/** How many rays go through each cell of the bends' grid, each way, and how many are enough
 * for a small stage. */
const RAYS = { fine: 4, small: 3 } as const;
/** The sheets: how far the broad waves bend each and how far the fine ones, and its share of
 * the light. The second is bent the other way, so its folds cross the first's. */
const SHEETS = [
  { broad: 1, fine: 0.12, share: 0.42 },
  { broad: -0.55, fine: 1, share: 0.58 },
] as const;
/** Fainter than this, nothing is seen. */
const FAINTEST = 0.004;

export interface Size {
  wide: number;
  high: number;
}

/** A wave: how far it turns from place to place, where it starts, and how far it bends. */
interface Wave {
  px: number;
  py: number;
  start: number;
  x: number;
  y: number;
}
/** What all of a kind's waves together bend in a row, two numbers a place: calm here and
 * wild there, so that some of the veil stays smooth. */
function bendRow(waves: readonly Wave[], y: number, across: number, kind: number): Float32Array {
  const row = new Float32Array(across * 2);
  for (const wave of waves) {
    // Turned on from place to place, which is quicker than a sine for each.
    const [turnS, turnC] = [Math.sin(wave.px), Math.cos(wave.px)];
    let s = Math.sin(y * wave.py + wave.start);
    let c = Math.cos(y * wave.py + wave.start);
    for (let o = 0; o < row.length; o += 2) {
      row[o] = (row[o] as number) + s * wave.x;
      row[o + 1] = (row[o + 1] as number) + s * wave.y;
      const next = s * turnC + c * turnS;
      c = c * turnC - s * turnS;
      s = next;
    }
  }
  return row.map((bend, o) => {
    const calm = layered((o >> 1) * 0.03 + 20, y * 0.03 + 20, 256, 2, 163 + 7 * kind);
    return bend * (0.3 + 1.6 * calm ** 1.5);
  });
}

/** How far each sheet is bent at each place of the bends' grid: two numbers a place and
 * sheet. */
export const bendsOf = ({ wide, high }: Size) =>
  keep(function* () {
    const [across, down] = [wide / EACH + 1, high / EACH + 1];
    const kinds = [BROAD, FINE].map(({ seed, many, long, short, hard }) => {
      const next = seeded(seed);
      return Array.from({ length: many }, (_, k) => {
        const pace = (2 * Math.PI) / (long * (short / long) ** ((k + next()) / many));
        const [turn, start] = [next() * Math.PI * 2, next() * Math.PI * 2];
        const [kx, ky, far] = [Math.cos(turn), Math.sin(turn), hard / pace];
        return { px: kx * pace * EACH, py: ky * pace * EACH, start, x: kx * far, y: ky * far };
      });
    });
    const bends = new Float32Array(across * down * SHEETS.length * 2);
    for (let y = 0; y < down; y++) {
      if (y % 4 === 0) yield;
      const [broad, fine] = kinds.map((waves, kind) => bendRow(waves, y, across, kind)) as [
        Float32Array,
        Float32Array,
      ];
      for (let x = 0; x < across; x++)
        SHEETS.forEach((sheet, n) => {
          const o = ((y * across + x) * SHEETS.length + n) * 2;
          for (const c of [0, 1])
            bends[o + c] =
              sheet.broad * (broad[x * 2 + c] as number) + sheet.fine * (fine[x * 2 + c] as number);
        });
    }
    return bends;
  });

/** The same bends made `finer` times smaller, all over the grid: past its end they come back
 * as in a mirror. */
function* crumpled(
  bends: Float32Array,
  finer: number,
  across: number,
  down: number,
): Steps<Float32Array> {
  if (finer === 1) return bends;
  const each = SHEETS.length * 2;
  const small = new Float32Array(bends.length);
  const back = (at: number, many: number) => {
    const round = (at * finer) % (2 * (many - 1));
    return Math.min(many - 1.001, round < many - 1 ? round : 2 * (many - 1) - round);
  };
  for (let y = 0; y < down; y++) {
    if (y % 16 === 0) yield;
    const fromY = back(y, down);
    const fy = fromY % 1;
    for (let x = 0; x < across; x++) {
      const fromX = back(x, across);
      const fx = fromX % 1;
      const at = ((fromY | 0) * across + (fromX | 0)) * each;
      const under = at + across * each;
      const to = (y * across + x) * each;
      for (let k = 0; k < each; k++)
        small[to + k] =
          (((bends[at + k] as number) * (1 - fx) + (bends[at + each + k] as number) * fx) *
            (1 - fy) +
            ((bends[under + k] as number) * (1 - fx) + (bends[under + each + k] as number) * fx) *
              fy) /
          finer;
    }
  }
  return small;
}

/** What a veil hangs from: how finely it is crumpled, 1 or more; how bright it is at a place, and which way the flow runs there, as
 * the cosine and sine of twice its angle, both smaller where it runs no way at all. */
export interface Hung {
  finer: number;
  bright(x: number, y: number): number;
  run(x: number, y: number): readonly [number, number];
}

/** Where a veil's light starts from: how bright each place of the bends' grid is, and a step
 * along the flow there, two numbers a place, shorter where it runs no way at all. */
interface Start {
  bright: Float32Array;
  runs: Float32Array;
}
function* startOf(across: number, down: number, hung: Hung): Steps<Start> {
  const bright = new Float32Array(across * down);
  const runs = new Float32Array(across * down * 2);
  for (let y = 0; y < down; y++) {
    if (y % 4 === 0) yield;
    for (let x = 0; x < across; x++) {
      const at = y * across + x;
      // What hardly shines has no folds that could be seen.
      const own = hung.bright(x * EACH, y * EACH);
      bright[at] = own * smooth(0, 0.06, own);
      const [c, s] = hung.run(x * EACH, y * EACH);
      const [turn, long] = [0.5 * Math.atan2(s, c), Math.hypot(c, s)];
      runs[at * 2] = Math.cos(turn) * long;
      runs[at * 2 + 1] = Math.sin(turn) * long;
    }
  }
  return { bright, runs };
}

/** The bends of sheet `n`, drawn out along the flow and turned across it. */
function* drawn(
  bends: Float32Array,
  n: number,
  { bright, runs }: Start,
  across: number,
  down: number,
): Steps<Float32Array> {
  const each = SHEETS.length * 2;
  const bent = new Float32Array(across * down * 2);
  for (let y = 0; y < down; y++) {
    if (y % 2 === 0) yield;
    for (let x = 0; x < across; x++) {
      const at = y * across + x;
      if ((bright[at] as number) < FAINTEST) continue;
      let [dx, dy, many] = [0, 0, 0];
      for (const way of [1, -1]) {
        let [px, py, ox, oy] = [x + 0.5, y + 0.5, way, 0];
        for (let step = 0; step < DRAWN.steps; step++) {
          const o = (py | 0) * across + (px | 0);
          const weight = 1 - step / DRAWN.steps;
          dx += (bends[o * each + n * 2] as number) * weight;
          dy += (bends[o * each + n * 2 + 1] as number) * weight;
          many += weight;
          const [rx, ry] = [runs[o * 2] as number, runs[o * 2 + 1] as number];
          const turned = rx * ox + ry * oy < 0 ? -1 : 1;
          [ox, oy] = [rx * turned, ry * turned];
          px += ox * DRAWN.long;
          py += oy * DRAWN.long;
          if (px < 0 || py < 0 || px >= across || py >= down) break;
        }
      }
      const [rx, ry] = [runs[at * 2] as number, runs[at * 2 + 1] as number];
      const sure = rx * rx + ry * ry;
      const evens = (1 - DRAWN.kept) * (1 + (DRAWN.evens - 1) * sure);
      dx = (dx / many) * evens + (bends[at * each + n * 2] as number) * DRAWN.kept;
      dy = (dy / many) * evens + (bends[at * each + n * 2 + 1] as number) * DRAWN.kept;
      // The cosine and sine of twice the flow's angle, as strong as the flow is sure.
      const strong = Math.sqrt(sure) + 1e-6;
      const [c, s] = [(rx * rx - ry * ry) / strong, (2 * rx * ry) / strong];
      const [half, more] = [(1 + ALONG) / 2, (1 - ALONG) / 2];
      bent[at * 2] = (half - more * c) * dx - more * s * dy;
      bent[at * 2 + 1] = (half + more * c) * dy - more * s * dx;
    }
  }
  return bent;
}

/** The light of a lobe's folded sheets, on a grid of `size`. */
export function* veilOf(
  size: Size,
  all: Float32Array,
  hung: Hung,
  small: boolean,
): Steps<Float32Array> {
  const { wide, high } = size;
  const [across, down] = [wide / EACH + 1, high / EACH + 1];
  const start = yield* startOf(across, down, hung);
  const { bright } = start;
  const bends = yield* crumpled(all, hung.finer, across, down);
  const light = new Float32Array(wide * high);
  const many = small ? RAYS.small : RAYS.fine;
  const rays = (EACH / many) ** 2;
  for (const [n, { share }] of SHEETS.entries()) {
    const bent = yield* drawn(bends, n, start, across, down);
    for (let y = 0; y < down - 1; y++) {
      if (y % 2 === 0) yield;
      for (let x = 0; x < across - 1; x++) {
        const a = y * across + x;
        const [b, c, d] = [a + 1, a + across, a + across + 1];
        const [l0, l1] = [bright[a] as number, bright[b] as number];
        const [l2, l3] = [bright[c] as number, bright[d] as number];
        if (Math.min(l0, l1, l2, l3) < FAINTEST) continue;
        for (let j = 0; j < many; j++) {
          const fy = (j + 0.5) / many;
          const bend = (one: number, two: number) =>
            (bent[one] as number) * (1 - fy) + (bent[two] as number) * fy;
          const [left, right] = [bend(a * 2, c * 2), bend(b * 2, d * 2)];
          const [upper, lower] = [bend(a * 2 + 1, c * 2 + 1), bend(b * 2 + 1, d * 2 + 1)];
          const [from, to] = [l0 * (1 - fy) + l2 * fy, l1 * (1 - fy) + l3 * fy];
          for (let i = 0; i < many; i++) {
            const fx = (i + 0.5) / many;
            const gx = (x + fx) * EACH + left + (right - left) * fx - 0.5;
            const gy = (y + fy) * EACH + upper + (lower - upper) * fx - 0.5;
            if (!(gx >= 0 && gy >= 0 && gx < wide - 1 && gy < high - 1)) continue;
            const [p, q] = [gx | 0, gy | 0];
            const [tx, ty] = [gx - p, gy - q];
            const much = (from + (to - from) * fx) * share * rays;
            const at = q * wide + p;
            light[at] = (light[at] as number) + much * (1 - tx) * (1 - ty);
            light[at + 1] = (light[at + 1] as number) + much * tx * (1 - ty);
            light[at + wide] = (light[at + wide] as number) + much * (1 - tx) * ty;
            light[at + wide + 1] = (light[at + wide + 1] as number) + much * tx * ty;
          }
        }
      }
    }
  }
  return light;
}
