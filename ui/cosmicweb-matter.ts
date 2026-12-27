import { dot, type Eye, ROOM } from "./cosmicweb-eye.ts";
import type { Glow, Level } from "./cosmicweb-glow.ts";
import { GRID, MOVED, type Moment, PARCELS, SIZE } from "./cosmicweb-gravity.ts";
import { type Halos, nearer } from "./cosmicweb-halos.ts";
import { ripplesOf } from "./cosmicweb-ripples.ts";
import { wavesOf } from "./cosmicweb-waves.ts";
import { smooth } from "./scene-noise.ts";
import type { Steps } from "./steps.ts";

const SPACING = SIZE / GRID;
/** How many parcels are done before it stops for breath: found, and lit. */
const [BREATH, LIT] = [8192, 512] as const;

/** Where all matter is at one time, between two moments gravity was worked out for. */
export interface Matter {
  /** Each parcel's place, x, y and z together. */
  at: Float32Array;
  /** How dense it is about each, in doublings of the mean. */
  dense: Float32Array;
  /** How deep it lies in gravity's wells, 0 to about 1. */
  deep: Float32Array;
}
export const emptyMatter = (): Matter => ({
  at: new Float32Array(PARCELS * 3),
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
  for (let i = 0; i < PARCELS; i++) {
    for (let axis = 0; axis < 3; axis++) {
      const j = i * 3 + axis;
      to.at[j] =
        (((i / GRID ** axis) & (GRID - 1)) + 0.5) * SPACING +
        MOVED *
          (wBefore * (before.moved[j] as number) +
            wFrom * (from.moved[j] as number) +
            wTill * (till.moved[j] as number) +
            wAfter * (after.moved[j] as number));
    }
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

/** What a cell's matter is, wherever it is seen: how warm, and how far about a clump's heart
 * it lies, which is at (`hx`, `hy`, `hz`), if it does. */
interface Held {
  heat: number;
  inside: number;
  hx: number;
  hy: number;
  hz: number;
}
/** How a copy of it is seen: how many times it is filled along each side, and how brightly,
 * firmly and softly, whether all alike, and where the copy stands. */
interface Seen {
  na: number;
  nb: number;
  nc: number;
  shine: number;
  holds: number;
  softness: number;
  level: boolean;
  cx: number;
  cy: number;
  cz: number;
}

/** Lights the matter an eye sees. Between the parcels it is one unbroken sheet, folded over
 * itself (Abel, Hahn and Kaehler 2012), so each cell between eight of them is filled with
 * as many more as its size in the picture asks for. */
export function* lightMatter(
  { at, dense, deep }: Matter,
  halos: Halos,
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
  /** A cell's corners as the eye has them: across, down and away. */
  const across = new Float64Array(8);
  const down = new Float64Array(8);
  const away = new Float64Array(8);
  /** How long its sides are, about, seen from the eye. */
  const sides = new Float64Array(3);
  const apart = rough ? ROUGH : APART;
  const [wide, high] = [middle[0] / focal, middle[1] / focal];
  // A rough picture does without the faint web far beyond.
  const last = rough ? Math.min(far, eye.long + 22) : far;
  // The smallest fall together first.
  const drawnFar = Math.min(HOLDS, 0.22 + grown * 1.1);
  const { bright, finer } = shownBy(drawnFar);
  // Matter that has hardly moved still lies in rows, which only softness hides.
  const soft = 0.6 + 0.75 * (1 - smooth(0.15, 0.45, grown));
  const levels = Array.from({ length: 12 }, (_, k) => glow.level(2 ** (k - 4)));
  const copies = new Float64Array(
    eye.copies.flatMap((way) => [dot(way, right), -dot(way, up), dot(way, ahead)]),
  );
  const { nearer: pull, brighter } = CUSP;
  /** Fills the cell whose corners were found with light. A function of its own, so that the
   * engine makes it as fast as it can. */
  const strew = (
    i: number,
    { heat, inside, hx, hy, hz }: Held,
    { na, nb, nc, shine, holds, softness, level, cx, cy, cz }: Seen,
  ) => {
    // Each cell is filled out of step with the next, or an even place would show a weave.
    const [ju, jv, jw] = [(i * 0.7548777) % 1, (i * 0.5698403) % 1, (i * 0.3819661) % 1];
    const block = blockOf(i, i / GRID, i / GRID ** 2);
    const p0 = across[0] as number;
    const p1 = across[1] as number;
    const p2 = across[2] as number;
    const p3 = across[3] as number;
    const p4 = across[4] as number;
    const p5 = across[5] as number;
    const p6 = across[6] as number;
    const p7 = across[7] as number;
    const q0 = down[0] as number;
    const q1 = down[1] as number;
    const q2 = down[2] as number;
    const q3 = down[3] as number;
    const q4 = down[4] as number;
    const q5 = down[5] as number;
    const q6 = down[6] as number;
    const q7 = down[7] as number;
    const r0 = away[0] as number;
    const r1 = away[1] as number;
    const r2 = away[2] as number;
    const r3 = away[3] as number;
    const r4 = away[4] as number;
    const r5 = away[5] as number;
    const r6 = away[6] as number;
    const r7 = away[7] as number;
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
          (levels[softness - (level ? 1 : (finer[ripple] as number))] as Level).add(
            middle[0] + (x + cx) * scale,
            middle[1] + (y + cy) * scale,
            lit / (distance * distance),
            heat,
          );
        }
      }
  };
  const light = (start: number, end: number) => {
    for (let i = start; i < end; i++) {
      // Where this parcel is from the eye, in the copy of the cube nearest it.
      let dx = (at[i * 3] as number) - px;
      let dy = (at[i * 3 + 1] as number) - py;
      let dz = (at[i * 3 + 2] as number) - pz;
      dx -= SIZE * Math.round(dx / SIZE);
      dy -= SIZE * Math.round(dy / SIZE);
      dz -= SIZE * Math.round(dz / SIZE);
      const sx = dx * rx + dy * ry + dz * rz;
      const sy = -(dx * ux + dy * uy + dz * uz);
      const sz = dx * ax + dy * ay + dz * az;
      let known = false;
      let shines = 0;
      let heat = 0;
      let gathered = 0;
      let inside = 0;
      let firm = 0;
      let hx = 0;
      let hy = 0;
      let hz = 0;
      for (let copy = 0; copy < copies.length; copy += 3) {
        const depth = sz + (copies[copy + 2] as number);
        if (depth < near || depth > last) continue;
        const aside = sx + (copies[copy] as number);
        if (aside > depth * wide + ROOM || -aside > depth * wide + ROOM) continue;
        const below = sy + (copies[copy + 1] as number);
        if (below > depth * high + ROOM || -below > depth * high + ROOM) continue;
        if (!known) {
          known = true;
          const x = i & (GRID - 1);
          const y = Math.floor(i / GRID) & (GRID - 1);
          const z = Math.floor(i / GRID ** 2);
          const jx = dx - (at[i * 3] as number);
          const jy = dy - (at[i * 3 + 1] as number);
          const jz = dz - (at[i * 3 + 2] as number);
          let rho = 0;
          let well = 0;
          let hot = 0;
          for (let c = 0; c < 8; c++) {
            const cx = (x + (c & 1)) & (GRID - 1);
            const cy = (y + ((c >> 1) & 1)) & (GRID - 1);
            const cz = (z + (c >> 2)) & (GRID - 1);
            const j = (cz * GRID + cy) * GRID + cx;
            const qx = (at[j * 3] as number) + jx + (cx < x ? SIZE : 0);
            const qy = (at[j * 3 + 1] as number) + jy + (cy < y ? SIZE : 0);
            const qz = (at[j * 3 + 2] as number) + jz + (cz < z ? SIZE : 0);
            across[c] = qx * rx + qy * ry + qz * rz;
            down[c] = -(qx * ux + qy * uy + qz * uz);
            away[c] = qx * ax + qy * ay + qz * az;
            rho += dense[j] as number;
            well += deep[j] as number;
            hot += halos.hot[j] as number;
          }
          // Warm where it has fallen into a thread, and hottest about a cluster.
          heat = 0.52 * smooth(...WARMS, well / 8) + 0.48 * (hot / 8);
          for (let axis = 0; axis < 3; axis++) {
            const step = 1 << axis;
            let long = 0;
            for (let c = 0; c < 8; c++) {
              if (c & step) continue;
              long +=
                Math.abs((across[c + step] as number) - (across[c] as number)) +
                Math.abs((down[c + step] as number) - (down[c] as number)) +
                Math.abs((away[c + step] as number) - (away[c] as number)) * 0.12;
            }
            sides[axis] = long / 4.6;
          }
          for (const side of [across, down, away]) unfold(side);
          // The thickest gas is no brighter for it: there, galaxies take over.
          const thick = rho / 8;
          // What passes close by shines evenly, or its clumps would blind the eye.
          gathered =
            (smooth(0.3, 0.6, grown) * (1 - 0.6 * heat) * smooth(0.6, 2.4, thick)) /
            2 ** (Math.max(0, thick - 2.6) * 0.75);
          shines = 2 ** ((thick < 3 ? thick : 3 + (thick - 3) * 0.35) * GATHERS) * SPACING ** 3;
          const halo = halos.all[halos.of[i] as number];
          if (halo) {
            const kx = nearer(halo.at[0] - (at[i * 3] as number)) + dx;
            const ky = nearer(halo.at[1] - (at[i * 3 + 1] as number)) + dy;
            const kz = nearer(halo.at[2] - (at[i * 3 + 2] as number)) + dz;
            hx = kx * rx + ky * ry + kz * rz;
            hy = -(kx * ux + ky * uy + kz * uz);
            hz = kx * ax + ky * ay + kz * az;
            inside = FALLS / halo.reach ** 2;
            firm = halo.firm;
          }
        }
        // What is near is out of focus, and what is far beyond counts for little.
        const blurs = 1 - smooth(7, 15, depth);
        const zoom = focal / depth / (apart * (2.6 - 1.6 * eye.keen(depth) + 1.2 * blurs));
        const fill = (axis: number) =>
          Math.max(1, Math.min(FINEST, Math.ceil((sides[axis] as number) * zoom)));
        const [na, nb, nc] = [fill(0), fill(1), fill(2)];
        const shine = (shines * eye.dims(depth, gathered) * focal * focal) / (na * nb * nc);
        if (shine <= 0) continue;
        const holds = firm * (1 - blurs);
        const gap = Math.max(
          (sides[0] as number) / na,
          (sides[1] as number) / nb,
          (sides[2] as number) / nc,
          0.05,
        );
        const doublings =
          Math.log2(((gap * focal) / depth) * soft * (1 + 0.35 * blurs)) + ((i * 0.618034) % 1);
        const softness = 5 + Math.max(-1, Math.min(4, Math.floor(doublings)));
        strew(
          i,
          { heat, inside, hx, hy, hz },
          {
            na,
            nb,
            nc,
            shine,
            holds,
            softness,
            level: blurs > 0,
            cx: copies[copy] as number,
            cy: copies[copy + 1] as number,
            cz: copies[copy + 2] as number,
          },
        );
      }
    }
  };
  for (let start = 0; start < PARCELS; start += LIT) {
    light(start, start + LIT);
    yield;
  }
}
/** Turns one coordinate of a cell's corners into what it is at the first of them and what
 * each side, and each two and three together, add to it. */
function unfold(of: Float64Array) {
  for (const side of [1, 2, 4])
    for (let c = 0; c < 8; c++) if (c & side) of[c] = (of[c] as number) - (of[c - side] as number);
}
