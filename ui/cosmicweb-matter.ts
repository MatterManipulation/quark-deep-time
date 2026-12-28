import { dot, type Eye, ROOM } from "./cosmicweb-eye.ts";
import type { Glow, Level } from "./cosmicweb-glow.ts";
import { GRID, MOVED, type Moment, PARCELS, SIZE } from "./cosmicweb-gravity.ts";
import { type Halos, nearer } from "./cosmicweb-halos.ts";
import { ripplesOf } from "./cosmicweb-ripples.ts";
import { wavesOf } from "./cosmicweb-waves.ts";
import { smooth } from "./scene-noise.ts";
import type { Steps } from "./steps.ts";

const SPACING = SIZE / GRID;
const SHIFT = Math.log2(GRID);
/** How many parcels are found before it stops for breath, and how many rows of them lit. A
 * phone that takes its time over a background is slow enough to feel longer stretches. */
const [BREATH, ROWS] = [4096, 2] as const;

/** Where all matter is at one time, between two moments gravity was worked out for. */
export interface Matter {
  /** Each parcel's place, x, y and z together. */
  at: Float32Array;
  /** How dense it is about each, in doublings of the mean. */
  dense: Float32Array;
  /** How deep it lies in gravity's wells, 0 to about 1. */
  deep: Float32Array;
  /** Each parcel's place as the eye that looks has it: across, down and away. */
  seen: Float32Array;
}
export const emptyMatter = (): Matter => ({
  at: new Float32Array(PARCELS * 3),
  seen: new Float32Array(PARCELS * 3),
  dense: new Float32Array(PARCELS),
  deep: new Float32Array(PARCELS),
});

/** Finds matter when ripples had grown by `grown`. Before the first moment, it was only
 * just setting off, straight along its way. */
export function* matterAt(moments: readonly Moment[], grown: number, to: Matter): Steps<void> {
  const last = moments.length - 1;
  let k = moments.findIndex((moment) => moment.grown >= grown);
  k = k < 0 ? last : Math.max(1, k);
  const from = moments[k - 1] as Moment;
  const till = moments[k] as Moment;
  const before = moments[Math.max(0, k - 2)] as Moment;
  const after = moments[Math.min(last, k + 1)] as Moment;
  const early = grown < from.grown;
  const span = till.grown - from.grown;
  const t = early ? 0 : Math.min(1, (grown - from.grown) / span);
  // Each parcel's way is bent through the moments round it (Catmull and Rom).
  const pre = Math.max(1e-6, till.grown - before.grown);
  const post = Math.max(1e-6, after.grown - from.grown);
  const h10 = t * (1 - t) ** 2 * span;
  const h11 = t * t * (t - 1) * span;
  const h01 = t * t * (3 - 2 * t);
  const wBefore = early ? 0 : -h10 / pre;
  const wFrom = early ? grown / from.grown : 1 - h01 - h11 / post;
  const wTill = early ? 0 : h01 + h10 / pre;
  const wAfter = early ? 0 : h11 / post;
  const { at } = to;
  const [m0, m1, m2, m3] = [before.moved, from.moved, till.moved, after.moved];
  const [w0, w1, w2, w3] = [wBefore * MOVED, wFrom * MOVED, wTill * MOVED, wAfter * MOVED];
  const mask = GRID - 1;
  for (let i = 0; i < PARCELS; i++) {
    for (let axis = 0, j = i * 3, k = i; axis < 3; axis++, j++, k = (k / GRID) | 0)
      at[j] =
        ((k & mask) + 0.5) * SPACING +
        (m0[j] as number) * w0 +
        (m1[j] as number) * w1 +
        (m2[j] as number) * w2 +
        (m3[j] as number) * w3;
    const d = (from.dense[i] as number) * (1 - t) + (till.dense[i] as number) * t;
    const s = (from.deep[i] as number) * (1 - t) + (till.deep[i] as number) * t;
    to.dense[i] = ((d - 96) / 16) * (early ? grown / from.grown : 1);
    to.deep[i] = s / 255;
    if (i % BREATH === 0) yield;
  }
}

/** How much more the dense shines than the thin, as a power of its density. */
const GATHERS = 0.6;
/** How deep a well has to be for the gas that falls into it to be shocked warm, 0 to 1. */
const WARMS = [0.36, 0.74] as const;
/** How much hotter gas is for being struck, for each time brighter it is. */
const HEATS = 0.4;
/** How many pixels apart the light that fills a cell may lie, and in a rough picture. */
const [APART, ROUGH] = [3.6, 12] as const;
/** How many times a cell is filled along each side at most. */
const FINEST = 7;
/** Ripples finer than the parcels, on a grid of so many places, so many to a parcel, that
 * comes round. */
const FINER = 64;
const TO_A_PARCEL = 4;
const BLOCKS = FINER / TO_A_PARCEL;
const FINER_SIZE = BLOCKS * SPACING;
/** The longest and the shortest of them. */
const FINER_WAVES = [3.4, 0.8] as const;
/** How far they grow at most: past this they would fall through one another, where in truth
 * they hold together. */
const HOLDS = 0.6;
/** How much more the dense among them shine. */
const SHOWS = 1.1;

/** Fine ripples, as cells are lit with them, four numbers to a place: how far along each of
 * its sides they draw a cell's matter, and how dense they make it, a whole number, 128 the
 * mean. */
export type Fine = Float32Array;
/** How many steps of `Fine`'s density there are to one. */
const DENSITIES = 24;
export function* fineOf(seed: number): Steps<Fine> {
  const { dense, drawn } = yield* ripplesOf(
    wavesOf(FINER),
    FINER,
    FINER_SIZE,
    seed,
    ...FINER_WAVES,
  );
  const fine = new Float32Array(dense.length * 4);
  const mask = TO_A_PARCEL - 1;
  for (let i = 0; i < dense.length; i++) {
    const x = i & (FINER - 1);
    const y = (i / FINER) & (FINER - 1);
    const z = (i / FINER ** 2) | 0;
    const g =
      (blockOf(x / TO_A_PARCEL, y / TO_A_PARCEL, z / TO_A_PARCEL) +
        ((z & mask) * TO_A_PARCEL + (y & mask)) * TO_A_PARCEL +
        (x & mask)) *
      4;
    for (let axis = 0; axis < 3; axis++)
      fine[g + axis] = ((drawn[axis] as Float32Array)[i] as number) / SPACING;
    fine[g + 3] = Math.floor(Math.max(0, Math.min(255, 128 + (dense[i] as number) * DENSITIES)));
    if (i % BREATH === 0) yield;
  }
  return fine;
}
/** Where the ripples of a parcel begin among `Fine`'s places. All of one parcel's lie
 * together, since a cell is lit with those and no others. */
const blockOf = (x: number, y: number, z: number) =>
  (((z & (BLOCKS - 1)) * BLOCKS + (y & (BLOCKS - 1))) * BLOCKS + (x & (BLOCKS - 1))) *
  TO_A_PARCEL ** 3;
/** How much brighter a fine ripple of each density is, and how many times finer. */
function shownBy(far: number) {
  const shown = Float32Array.from({ length: 256 }, (_, k) => ((k - 128) / DENSITIES) * far * SHOWS);
  return {
    bright: shown.map((value) => Math.exp(Math.max(-1.6, Math.min(1.8, value)))),
    finer: Uint8Array.from(shown, (value) => Math.max(0, Math.min(2, 1 + value))),
  };
}

/** How finely the way out from a clump's heart is told apart, by its square. */
const FALLS = 256;
/** How much nearer its heart a clump's matter is drawn, and how much brighter it is there.
 * Gravity on a grid leaves that heart soft, and this gives it the cusp of a real one, in the
 * spirit of Dai, Feng and Seljak (2018). */
const falling = (cusp: number) => ({
  nearer: Float32Array.from({ length: FALLS + 1 }, (_, k) => ((k + 0.5) / FALLS) ** (cusp / 2)),
  brighter: Float32Array.from({ length: FALLS + 1 }, (_, k) =>
    Math.min(9, ((k + 0.5) / FALLS) ** (-cusp * 0.36)),
  ),
});
const CUSP = falling(1.15);

/** Cells that look narrower than this, in pixels, are lit eight together. */
const NARROW = 3;
/** How finely depths are told apart where what hangs on them alone is kept. */
const DEPTHS = 64;
/** A cell as the eye has it, in the order these are kept in: its first corner and what each
 * side, and each two and three together, add to that, across, down and away; then how
 * brightly it shines, how warm it is, where the clump is whose heart draws it in, how near
 * that is and how firmly it does; and where the copy it is seen in stands. */
const CELL = { across: 0, down: 8, away: 16, shine: 24, heat: 25, heart: 26, inside: 29 } as const;
const [HOLDING, COPY, NUMBERS] = [30, 31, 34] as const;

/** Lights the matter an eye sees. Between the parcels it is one unbroken sheet, folded over
 * itself (Abel, Hahn and Kaehler 2012), so each cell between eight of them is filled with
 * as many more as its size in the picture asks for. */
export function* lightMatter(
  { at, dense, deep, seen }: Matter,
  halos: Halos,
  struck: Float32Array | undefined,
  fine: Fine,
  grown: number,
  eye: Eye,
  rough: boolean,
  glow: Glow,
): Steps<void> {
  const { place, right, up, ahead, focal, middle, far, near } = eye;
  const [rx, ry, rz] = right;
  const [ux, uy, uz] = up;
  const [ax, ay, az] = ahead;
  const [px, py, pz] = place;
  const [mx, my] = middle;
  const apart = rough ? ROUGH : APART;
  const [wide, high] = [mx / focal, my / focal];
  // A rough picture does without the faint web far beyond.
  const last = rough ? Math.min(far, eye.long + 22) : far;
  // The smallest fall together first.
  const drawnFar = Math.min(HOLDS, 0.22 + grown * 1.1);
  const { bright, finer } = shownBy(drawnFar);
  // Matter that has hardly moved still lies in rows, which only softness hides.
  const soft = 0.6 + 0.75 * (1 - smooth(0.15, 0.45, grown));
  const levels = Array.from({ length: 12 }, (_, k) => glow.level(2 ** (k - 4)));
  const { nearer: pull, brighter } = CUSP;
  /** What hangs on a cell's depth alone: how much of its light comes through, thin and dense,
   * how far out of focus it is, how finely it is filled and how softly. */
  const depths = Array.from({ length: 5 }, () => new Float32Array(Math.ceil(far * DEPTHS) + 1));
  const [thin, thickly, blurred, filled, softly] = depths as [
    Float32Array,
    Float32Array,
    Float32Array,
    Float32Array,
    Float32Array,
  ];
  for (let k = 0; k < thin.length; k++) {
    const depth = (k + 0.5) / DEPTHS;
    // What is near is out of focus, and what is far beyond counts for little.
    const blurs = 1 - smooth(7, 15, depth);
    thin[k] = eye.dims(depth, 0) * focal * focal;
    thickly[k] = eye.dims(depth, 1) * focal * focal;
    blurred[k] = blurs;
    filled[k] = focal / depth / (apart * (2.6 - 1.6 * eye.keen(depth) + 1.2 * blurs));
    softly[k] = (focal / depth) * soft * (1 + 0.35 * blurs);
  }
  yield;
  for (let i = 0, j = 0; i < PARCELS; i++, j += 3) {
    const x = at[j] as number;
    const y = at[j + 1] as number;
    const z = at[j + 2] as number;
    seen[j] = x * rx + y * ry + z * rz;
    seen[j + 1] = -(x * ux + y * uy + z * uz);
    seen[j + 2] = x * ax + y * ay + z * az;
    if (i % BREATH === 0) yield;
  }
  const cell = new Float64Array(NUMBERS);
  /** Fills the cell that was found with light, so many times along each side. A function of
   * its own, so that the engine makes it as fast as it can. */
  const strew = (
    i: number,
    na: number,
    nb: number,
    nc: number,
    softness: number,
    level: number,
  ) => {
    // Each cell is filled out of step with the next, or an even place would show a weave.
    const ju = (i * 0.7548777) % 1;
    const jv = (i * 0.5698403) % 1;
    const jw = (i * 0.3819661) % 1;
    const block = blockOf(i, i / GRID, i / GRID ** 2);
    const p0 = cell[0] as number;
    const p1 = cell[1] as number;
    const p2 = cell[2] as number;
    const p3 = cell[3] as number;
    const p4 = cell[4] as number;
    const p5 = cell[5] as number;
    const p6 = cell[6] as number;
    const p7 = cell[7] as number;
    const q0 = cell[8] as number;
    const q1 = cell[9] as number;
    const q2 = cell[10] as number;
    const q3 = cell[11] as number;
    const q4 = cell[12] as number;
    const q5 = cell[13] as number;
    const q6 = cell[14] as number;
    const q7 = cell[15] as number;
    const r0 = cell[16] as number;
    const r1 = cell[17] as number;
    const r2 = cell[18] as number;
    const r3 = cell[19] as number;
    const r4 = cell[20] as number;
    const r5 = cell[21] as number;
    const r6 = cell[22] as number;
    const r7 = cell[23] as number;
    const shine = cell[CELL.shine] as number;
    const heat = cell[CELL.heat] as number;
    const hx = cell[CELL.heart] as number;
    const hy = cell[CELL.heart + 1] as number;
    const hz = cell[CELL.heart + 2] as number;
    const inside = cell[CELL.inside] as number;
    const holds = cell[HOLDING] as number;
    const cx = cell[COPY] as number;
    const cy = cell[COPY + 1] as number;
    const cz = cell[COPY + 2] as number;
    for (let c = 0; c < nc; c++)
      for (let b = 0; b < nb; b++) {
        const w = (c + jw) / nc;
        const v = (b + jv) / nb;
        const line =
          block + (((w * TO_A_PARCEL) | 0) * TO_A_PARCEL + ((v * TO_A_PARCEL) | 0)) * TO_A_PARCEL;
        // Where the row begins, and how a step along each side of the cell moves it.
        const x0 = p0 + p2 * v + p4 * w + p6 * v * w;
        const xs = p1 + p3 * v + p5 * w + p7 * v * w;
        const xv = p2 + p3 * 0.5 + (p6 + p7 * 0.5) * w;
        const xw = p4 + p5 * 0.5 + (p6 + p7 * 0.5) * v;
        const y0 = q0 + q2 * v + q4 * w + q6 * v * w;
        const ys = q1 + q3 * v + q5 * w + q7 * v * w;
        const yv = q2 + q3 * 0.5 + (q6 + q7 * 0.5) * w;
        const yw = q4 + q5 * 0.5 + (q6 + q7 * 0.5) * v;
        const z0 = r0 + r2 * v + r4 * w + r6 * v * w;
        const zs = r1 + r3 * v + r5 * w + r7 * v * w;
        const zv = r2 + r3 * 0.5 + (r6 + r7 * 0.5) * w;
        const zw = r4 + r5 * 0.5 + (r6 + r7 * 0.5) * v;
        for (let a = 0; a < na; a++) {
          const u = (a + ju) / na;
          const g = (line + ((u * TO_A_PARCEL) | 0)) * 4;
          // The flow carries the ripples with it, and stretches them into fibres.
          const du = u + (fine[g] as number) * drawnFar;
          const dv = (fine[g + 1] as number) * drawnFar;
          const dw = (fine[g + 2] as number) * drawnFar;
          const ripple = fine[g + 3] as number;
          let x = x0 + xs * du + xv * dv + xw * dw;
          let y = y0 + ys * du + yv * dv + yw * dw;
          let z = z0 + zs * du + zv * dv + zw * dw;
          let lit = shine * (bright[ripple] as number);
          if (inside > 0) {
            const ox = x - hx;
            const oy = y - hy;
            const oz = z - hz;
            const out = (ox * ox + oy * oy + oz * oz) * inside;
            if (out < FALLS) {
              const share = 1 + ((pull[out | 0] as number) - 1) * holds;
              x = hx + ox * share;
              y = hy + oy * share;
              z = hz + oz * share;
              lit *= 1 + ((brighter[out | 0] as number) - 1) * holds;
            }
          }
          const distance = z + cz;
          if (distance < near) continue;
          const scale = focal / distance;
          (levels[softness - (level > 0 ? 1 : (finer[ripple] as number))] as Level).add(
            mx + (x + cx) * scale,
            my + (y + cy) * scale,
            lit / (distance * distance),
            heat,
          );
        }
      }
  };
  /** How long the four sides of the cell that run one way are, about, seen from the eye. `a`
   * and `b` are what the other two ways do to such a side, and `ab` both together. */
  const long = (side: number, a: number, b: number, ab: number) => {
    let sum = 0;
    for (let from = 0; from < 24; from += 8) {
      const one = cell[from + side] as number;
      const two = one + (cell[from + a] as number);
      const three = one + (cell[from + b] as number);
      const four = two + three - one + (cell[from + ab] as number);
      sum +=
        (Math.abs(one) + Math.abs(two) + Math.abs(three) + Math.abs(four)) *
        (from === CELL.away ? 0.12 : 1);
    }
    return sum / 4.6;
  };
  /** Lights the cells `step` parcels wide that begin in a row of parcels and lie so far off. */
  const light = (row: number, step: number, from: number, to: number, copies: Float64Array) => {
    const end = GRID - step;
    const wy = (row & (GRID - 1)) === end;
    const wz = row >> SHIFT === end;
    const [nextX, nextY, nextZ] = [step, step * GRID, step * GRID ** 2];
    for (let i = row * GRID; i < (row + 1) * GRID; i += step) {
      // Where this parcel is from the eye, in the copy of the cube nearest it.
      const hither = i * 3;
      const tx = -SIZE * Math.round(((at[hither] as number) - px) / SIZE) - px;
      const ty = -SIZE * Math.round(((at[hither + 1] as number) - py) / SIZE) - py;
      const tz = -SIZE * Math.round(((at[hither + 2] as number) - pz) / SIZE) - pz;
      const mr = tx * rx + ty * ry + tz * rz;
      const md = -(tx * ux + ty * uy + tz * uz);
      const ma = tx * ax + ty * ay + tz * az;
      const sx = (seen[hither] as number) + mr;
      const sy = (seen[hither + 1] as number) + md;
      const sz = (seen[hither + 2] as number) + ma;
      let known = false;
      let shines = 0;
      let gathered = 0;
      let firm = 0;
      let la = 0;
      let lb = 0;
      let lc = 0;
      for (let copy = 0; copy < copies.length; copy += 3) {
        const depth = sz + (copies[copy + 2] as number);
        if (!(depth >= from && depth <= to)) continue;
        const aside = sx + (copies[copy] as number);
        if (Math.abs(aside) > depth * wide + ROOM) continue;
        const below = sy + (copies[copy + 1] as number);
        if (Math.abs(below) > depth * high + ROOM) continue;
        if (!known) {
          known = true;
          let rho = 0;
          let well = 0;
          let hot = 0;
          let hit = 0;
          // The cube comes round, so past its last parcel is its first again.
          const wx = (i & (GRID - 1)) === end;
          for (let c = 0; c < 8; c++) {
            let j = i;
            let ox = mr;
            let oy = md;
            let oz = ma;
            if (c & 1) {
              j += wx ? nextX - GRID : nextX;
              if (wx) {
                ox += SIZE * rx;
                oy -= SIZE * ux;
                oz += SIZE * ax;
              }
            }
            if (c & 2) {
              j += wy ? nextY - GRID ** 2 : nextY;
              if (wy) {
                ox += SIZE * ry;
                oy -= SIZE * uy;
                oz += SIZE * ay;
              }
            }
            if (c & 4) {
              j += wz ? nextZ - PARCELS : nextZ;
              if (wz) {
                ox += SIZE * rz;
                oy -= SIZE * uz;
                oz += SIZE * az;
              }
            }
            cell[c] = (seen[j * 3] as number) + ox;
            cell[CELL.down + c] = (seen[j * 3 + 1] as number) + oy;
            cell[CELL.away + c] = (seen[j * 3 + 2] as number) + oz;
            rho += dense[j] as number;
            well += deep[j] as number;
            hot += halos.hot[j] as number;
            if (struck) hit += (struck[j] as number) / 8;
          }
          for (let from = 0; from < 24; from += 8) unfold(cell, from);
          la = long(1, 3, 5, 7);
          lb = long(2, 3, 6, 7);
          lc = long(4, 5, 6, 7);
          // Warm where it has fallen into a thread, and hottest about a cluster.
          const usual = 0.52 * smooth(WARMS[0], WARMS[1], well / 8) + 0.48 * (hot / 8);
          const heat = usual + (1 - usual) * (1 - 1 / (1 + hit * HEATS));
          // The thickest gas is no brighter for it: there, galaxies take over.
          const thick = rho / 8;
          // What passes close by shines evenly, or its clumps would blind the eye.
          gathered =
            (smooth(0.3, 0.6, grown) * (1 - 0.6 * heat) * smooth(0.6, 2.4, thick)) /
            2 ** (Math.max(0, thick - 2.6) * 0.75);
          shines =
            2 ** ((thick < 3 ? thick : 3 + (thick - 3) * 0.35) * GATHERS) *
            (SPACING * step) ** 3 *
            (1 + hit);
          const halo = halos.all[halos.of[i] as number];
          cell[CELL.heat] = heat;
          cell[CELL.inside] = 0;
          if (halo) {
            const kx = nearer(halo.at[0] - (at[hither] as number)) + (at[hither] as number) + tx;
            const ky =
              nearer(halo.at[1] - (at[hither + 1] as number)) + (at[hither + 1] as number) + ty;
            const kz =
              nearer(halo.at[2] - (at[hither + 2] as number)) + (at[hither + 2] as number) + tz;
            cell[CELL.heart] = kx * rx + ky * ry + kz * rz;
            cell[CELL.heart + 1] = -(kx * ux + ky * uy + kz * uz);
            cell[CELL.heart + 2] = kx * ax + ky * ay + kz * az;
            cell[CELL.inside] = FALLS / halo.reach ** 2;
            firm = halo.firm;
          }
        }
        const d = (depth * DEPTHS) | 0;
        const through = thin[d] as number;
        const lets = Math.max(through, gathered * (thickly[d] as number));
        if (lets <= 0) continue;
        const zoom = filled[d] as number;
        const na = Math.max(1, Math.min(FINEST, Math.ceil(la * zoom)));
        const nb = Math.max(1, Math.min(FINEST, Math.ceil(lb * zoom)));
        const nc = Math.max(1, Math.min(FINEST, Math.ceil(lc * zoom)));
        const blurs = blurred[d] as number;
        const gap = Math.max(la / na, lb / nb, lc / nc, 0.05);
        const doublings = Math.log2(gap * (softly[d] as number)) + ((i * 0.618034) % 1);
        cell[CELL.shine] = (shines * lets) / (na * nb * nc);
        cell[HOLDING] = firm * (1 - blurs);
        cell[COPY] = copies[copy] as number;
        cell[COPY + 1] = copies[copy + 1] as number;
        cell[COPY + 2] = copies[copy + 2] as number;
        strew(i, na, nb, nc, 5 + Math.max(-1, Math.min(4, Math.floor(doublings))), blurs);
      }
    }
  };
  /** Lights all cells `step` parcels wide that lie so far off. */
  function* sweep(step: number, from: number, to: number): Steps<void> {
    const reach = (SIZE / 2) * (Math.abs(ax) + Math.abs(ay) + Math.abs(az));
    const copies = Float64Array.from(
      eye.copies
        .map((way) => [dot(way, right), -dot(way, up), dot(way, ahead)] as const)
        .filter(([, , depth]) => depth - reach <= to && depth + reach >= from)
        .flat(),
    );
    for (let z = 0; z < GRID; z += step)
      for (let y = 0; y < GRID; y += step) {
        light(z * GRID + y, step, from, to, copies);
        if ((y / step) % ROWS === 0) yield;
      }
  }
  const narrow = Math.min(last, (SPACING * focal) / NARROW);
  yield* sweep(1, near, narrow);
  if (narrow < last) yield* sweep(2, narrow, last);
}
/** Turns one coordinate of a cell's corners, kept from a place on, into what it is at the
 * first of them and what each side, and each two and three together, add to it. */
function unfold(of: Float64Array, from: number) {
  for (let side = 1; side < 8; side *= 2)
    for (let c = 7; c > 0; c--)
      if (c & side) of[from + c] = (of[from + c] as number) - (of[from + c - side] as number);
}
