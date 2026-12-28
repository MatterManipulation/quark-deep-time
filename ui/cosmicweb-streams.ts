import { pixelArt } from "@matter/ui";
import { dot, type Eye, type Way } from "./cosmicweb-eye.ts";
import { MOVED, type Moment, PARCELS, SIZE } from "./cosmicweb-gravity.ts";
import { type Halos, nearer } from "./cosmicweb-halos.ts";
import { type Ember, EVEN, type Stream } from "./cosmicweb-life.ts";
import type { Matter } from "./cosmicweb-matter.ts";
import { once, smooth } from "./scene-noise.ts";
import type { Steps } from "./steps.ts";

const { hash } = pixelArt;

/** Pixels to a side of what the threads' ways are worked out in. */
const COARSE = 4;
/** Which way the threads of a picture run at a place, as a cosine and a sine, and how
 * plainly they do, 0 to 1. */
type Grain = (x: number, y: number) => readonly [cos: number, sin: number, plain: number];

/** Finds the grain of a picture's gas: across a thread its light changes most. `takes` is
 * given how much of a glow each pixel takes: strands more than the haze between them. */
export function* grainOf(
  gas: Uint8ClampedArray,
  width: number,
  height: number,
  takes: Uint8Array,
): Steps<Grain> {
  const across = Math.ceil(width / COARSE);
  const down = Math.ceil(height / COARSE);
  const mean = new Float32Array(across * down);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const [i, j] = [Math.floor(x / COARSE), Math.floor(y / COARSE)];
      // The last cells may hang over the picture's edge.
      const holds = Math.min(COARSE, width - i * COARSE) * Math.min(COARSE, height - j * COARSE);
      mean[j * across + i] =
        (mean[j * across + i] as number) + (gas[y * width + x] as number) / holds;
    }
  yield;
  for (let y = 0; y < height; y++) {
    const fy = Math.max(0, Math.min(down - 1.001, (y + 0.5) / COARSE - 0.5));
    const y0 = Math.floor(fy);
    const v = fy - y0;
    for (let x = 0; x < width; x++) {
      const fx = Math.max(0, Math.min(across - 1.001, (x + 0.5) / COARSE - 0.5));
      const x0 = Math.floor(fx);
      const u = fx - x0;
      const o = y0 * across + x0;
      const about =
        ((mean[o] as number) * (1 - u) + (mean[o + 1] as number) * u) * (1 - v) +
        ((mean[o + across] as number) * (1 - u) + (mean[o + across + 1] as number) * u) * v;
      const over = ((gas[y * width + x] as number) - about) / (about + 12);
      takes[y * width + x] = EVEN * Math.max(0.12, Math.min(2.6, 0.4 + 5 * over));
    }
    if (y % 128 === 0) yield;
  }
  yield;
  // The sums of what changes one way, the other, and both together.
  let sums = [0, 1, 2].map(() => new Float32Array(across * down));
  for (let y = 1; y < down - 1; y++)
    for (let x = 1; x < across - 1; x++) {
      const o = y * across + x;
      const dx = (mean[o + 1] as number) - (mean[o - 1] as number);
      const dy = (mean[o + across] as number) - (mean[o - across] as number);
      for (const [k, value] of [dx * dx, dy * dy, dx * dy].entries())
        (sums[k] as Float32Array)[o] = value;
    }
  yield;
  for (const stride of [1, across, 1, across, 1, across]) {
    sums = sums.map((from) =>
      from.map(
        (value, o) => value * 0.4 + ((from[o - stride] ?? 0) + (from[o + stride] ?? 0)) * 0.3,
      ),
    );
    yield;
  }
  return (x, y) => {
    const o =
      Math.max(0, Math.min(down - 1, Math.floor(y / COARSE))) * across +
      Math.max(0, Math.min(across - 1, Math.floor(x / COARSE)));
    const [xx, yy, xy] = sums.map((sum) => sum[o] as number) as [number, number, number];
    const turn = 0.5 * Math.atan2(2 * xy, xx - yy) + Math.PI / 2;
    return [Math.cos(turn), Math.sin(turn), Math.hypot(xx - yy, 2 * xy) / (xx + yy + 1)];
  };
}

/** A parcel streams if it lies in gas at least so dense, and so great a share is followed. */
const [DENSE, FOLLOWED] = [1.4, 0.22] as const;
/** How far ripples grow while a parcel is followed, and how many pixels its light runs, at
 * least and at most. */
const [GROWS, SHORT, LONG] = [0.14, 14, 64] as const;
/** The parcels that are followed. */
const followed = once(() =>
  Uint32Array.from({ length: PARCELS }, (_, i) => i).filter((i) => hash(i, 11) <= FOLLOWED),
);
/** Where a parcel stands in line: neighbours would crowd one another out in rows. */
const turnOf = (i: number) => (i * 227207) % PARCELS;
/** The gas under a stream is at least so bright, of 255. */
const LIT = 34;
/** What is nearer than this is out of focus, and has no threads to run down. */
const NEAREST = 11;
/** Streams start at least so many pixels apart. */
const APART = 15;

/** Finds where light runs down the threads: the way gravity draws the gas there and as far,
 * led along the thread it lies in. */
export function* streamsOf(
  moments: readonly Moment[],
  { at, dense }: Matter,
  halos: Halos,
  grown: number,
  eye: Eye,
  gas: Uint8ClampedArray,
  grain: Grain,
): Steps<Stream[]> {
  const next = moments.findIndex((moment) => moment.grown >= grown);
  const till = next < 0 ? moments.length - 1 : Math.max(1, next);
  const [from, to] = [moments[till - 1] as Moment, moments[till] as Moment];
  const rate = (MOVED * GROWS) / (to.grown - from.grown);
  const goes = (i: number): Way =>
    [0, 1, 2].map(
      (axis) => rate * ((to.moved[i * 3 + axis] as number) - (from.moved[i * 3 + axis] as number)),
    ) as unknown as Way;
  const { place, right, up, ahead, focal, middle, long } = eye;
  const [width, height] = [middle[0] * 2, middle[1] * 2];
  // The great clump the eye rests on goes its own way, and all is seen beside that.
  const target = place.map((c, k) => c + (ahead[k] as number) * long);
  const off = (one: Way) => Math.hypot(...one.map((c, k) => nearer(c - (target[k] as number))));
  const heart = halos.all.length
    ? halos.all.reduce((best, own, k) => {
        const held = halos.all[best]?.at as Way;
        return off(own.at) < off(held) ? k : best;
      }, 0)
    : -1;
  const drift = [0, 0, 0];
  let held = 0;
  for (let i = 0; i < PARCELS; i++) {
    if (heart < 0 || halos.of[i] !== heart) continue;
    held++;
    for (const [axis, way] of goes(i).entries()) drift[axis] = (drift[axis] as number) + way;
  }
  yield;
  const taken = new Uint8Array(Math.ceil(width / APART) * Math.ceil(height / APART));
  const lit = (x: number, y: number) =>
    x < 0 || y < 0 || x >= width || y >= height
      ? 0
      : (gas[Math.floor(y) * width + Math.floor(x)] as number);
  const last = long * 1.6 + 12;
  const copies = Float64Array.from(
    eye.copies.flatMap((copy) => [copyOf(copy), dot(copy, right), dot(copy, up), dot(copy, ahead)]),
  );
  /** Where streams may set out from: whose turn it is, then which parcel, in which copy of
   * the cube, where that is in the picture and how large. */
  const starts: (readonly [
    turn: number,
    i: number,
    c: number,
    x: number,
    y: number,
    scale: number,
  ])[] = [];
  for (const [k, i] of followed().entries()) {
    if (k % 1024 === 0) yield;
    if ((dense[i] as number) < DENSE) continue;
    // Where it is from the eye: aside, up and ahead.
    const dx = nearer((at[i * 3] as number) - place[0]);
    const dy = nearer((at[i * 3 + 1] as number) - place[1]);
    const dz = nearer((at[i * 3 + 2] as number) - place[2]);
    const sx = dx * right[0] + dy * right[1] + dz * right[2];
    const sy = dx * up[0] + dy * up[1] + dz * up[2];
    const sz = dx * ahead[0] + dy * ahead[1] + dz * ahead[2];
    for (let c = 0; c < copies.length; c += 4) {
      const depth = sz + (copies[c + 3] as number);
      if (depth < NEAREST || depth > last) continue;
      const scale = focal / depth;
      const x = middle[0] + (sx + (copies[c + 1] as number)) * scale;
      const y = middle[1] - (sy + (copies[c + 2] as number)) * scale;
      if (lit(x, y) >= LIT) starts.push([turnOf(i) * copies.length + c, i, c, x, y, scale]);
    }
  }
  yield;
  starts.sort(([a], [b]) => a - b);
  yield;
  const streams: Stream[] = [];
  for (const [k, [, i, c, x, y, scale]] of starts.entries()) {
    if (k % 256 === 0) yield;
    const cell = Math.floor(y / APART) * Math.ceil(width / APART) + Math.floor(x / APART);
    if (taken[cell]) continue;
    const way = goes(i).map(
      (much, axis) => much - (drift[axis] as number) / Math.max(1, held),
    ) as unknown as Way;
    const [vx, vy] = [dot(way, right) * scale, -dot(way, up) * scale];
    const far = Math.hypot(vx, vy);
    if (far < SHORT * 0.6) continue;
    const path = led(x, y, vx / far, vy / far, Math.max(SHORT, Math.min(LONG, far)), grain, lit);
    if (!path) continue;
    taken[cell] = 1;
    streams.push({
      which: i * 125 + (copies[c] as number),
      way: path,
      long: path.length * (0.2 + 0.2 * hash(i, 13)),
      wide: 3.4 + 3 * hash(i, 12) ** 2,
    });
  }
  return streams;
}
/** Which of the cubes that lie round for ever a copy is, 0 to 124. */
export const copyOf = (copy: Way) =>
  copy.reduce((sum, part) => sum * 5 + Math.round(part / SIZE) + 2, 0);

/** How plainly the grain runs along a way at least, and how straight the way is. */
const [CLEAR, STRAIGHT] = [0.36, 0.86] as const;
/** The way of light that sets out from a place and streams `far` pixels, half of them
 * before it: along the grain, if that runs at all as gravity draws it. */
function led(
  x: number,
  y: number,
  vx: number,
  vy: number,
  far: number,
  grain: Grain,
  lit: (x: number, y: number) => number,
): Float32Array | undefined {
  const [cos, sin, plain] = grain(x, y);
  if (plain > 0.25 && Math.abs(cos * vx + sin * vy) < 0.45) return undefined;
  const half = Math.round(far / 2);
  const way = new Float32Array((half * 2 + 1) * 2);
  let bright = 0;
  let clear = 0;
  for (const side of [-1, 1]) {
    let [px, py, dx, dy] = [x, y, vx * side, vy * side];
    for (let k = side < 0 ? 0 : 1; k <= half; k++) {
      way.set([px, py], (half + k * side) * 2);
      bright += lit(px, py);
      const [c, s, firm] = grain(px, py);
      clear += firm;
      const same = c * dx + s * dy < 0 ? -1 : 1;
      const leads = 0.5 * smooth(0.1, 0.5, firm);
      dx += (c * same - dx) * leads;
      dy += (s * same - dy) * leads;
      const long = Math.hypot(dx, dy);
      dx /= long;
      dy /= long;
      px += dx;
      py += dy;
    }
  }
  const last = way.length - 2;
  const goes = Math.hypot(
    (way[last] as number) - (way[0] as number),
    (way[last + 1] as number) - (way[1] as number),
  );
  const places = half * 2 + 1;
  // In haze that has no threads it would only wander about.
  const runs = clear / places > CLEAR && goes / (half * 2) > STRAIGHT;
  return runs && bright / places > LIT ? way : undefined;
}

/** Embers lie about so many pixels apart, and are so wide at least and at most. */
const [EMBERS, SMALL, LARGE] = [27, 12, 32] as const;
/** The gas an ember lies in is at least so bright, of 255. */
const DIM = 16;
/** Finds where gas glows up, by so `much` at most, and dies down where it is: in the first
 * light, the fog, and what drifts between the threads. */
export function embersOf(
  gas: Uint8ClampedArray,
  width: number,
  height: number,
  much: number,
): Ember[] {
  const embers: Ember[] = [];
  for (let j = 0; j * EMBERS < height; j++)
    for (let i = 0; i * EMBERS < width; i++) {
      const which = j * 1024 + i;
      const x = (i + hash(which, 21)) * EMBERS;
      const y = (j + hash(which, 22)) * EMBERS;
      const o = Math.floor(Math.min(height - 1, y)) * width + Math.floor(Math.min(width - 1, x));
      if ((gas[o] as number) < DIM) continue;
      embers.push({ which, x, y, much, wide: SMALL + (LARGE - SMALL) * hash(which, 23) ** 2 });
    }
  return embers;
}
