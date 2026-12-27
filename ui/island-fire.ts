import { pixelArt } from "@matter/ui";
import { gradual } from "./island-growing.ts";
import type { Light, Lights } from "./island-light.ts";
import { type Eye, grain, type Place, type Seen } from "./island-view.ts";
import { noise, smooth } from "./scene-noise.ts";

const { hash, threshold } = pixelArt;
const lerp = (from: number, to: number, by: number) => from + (to - from) * by;

/** A tile of billows as ash and steam boil up in them, rounded lumps with sharp folds between,
 * smaller ones on the greater: how far each point stands out, and which way it faces, right
 * and up; and how far the highest does. It repeats, so a puff can take any part of it. */
const TILE = 128;
export const billows = gradual(function* () {
  const bulge = new Float32Array(TILE * TILE);
  const lumps = (x: number, y: number, cells: number, seed: number) =>
    Math.abs(noise((x / TILE) * cells, (y / TILE) * cells, cells, seed) * 2 - 1);
  for (let y = 0, i = 0; y < TILE; y++) {
    if (y % 32 === 0) yield;
    for (let x = 0; x < TILE; x++, i++) {
      const wx = x + (noise(x / 16, y / 16, 8, 3) - 0.5) * 16;
      const wy = y + (noise(x / 16, y / 16, 8, 4) - 0.5) * 16;
      bulge[i] =
        1.5 * Math.min(0.62, lumps(wx, wy, 4, 11)) +
        0.62 * lumps(wx, wy, 9, 12) +
        0.3 * lumps(wx, wy, 19, 13) +
        0.12 * lumps(wx, wy, 40, 14);
    }
  }
  const right = new Float32Array(TILE * TILE);
  const up = new Float32Array(TILE * TILE);
  const at = (x: number, y: number) => bulge[((y & (TILE - 1)) << 7) + (x & (TILE - 1))] as number;
  for (let y = 0, i = 0; y < TILE; y++)
    for (let x = 0; x < TILE; x++, i++) {
      const gx = (at(x - 2, y) - at(x + 2, y)) * 1.7;
      const gy = (at(x, y + 2) - at(x, y - 2)) * 1.7;
      const long = Math.hypot(gx, gy, 0.55);
      right[i] = gx / long;
      up[i] = gy / long;
    }
  const lumpy = bulge.map((value) => value / 1.3);
  return { bulge: lumpy, right, up, most: lumpy.reduce((a, b) => Math.max(a, b)) };
});

/** A plume over a vent: where its foot is on the stage, and its shape in art pixels. */
export interface Plume {
  x: number;
  y: number;
  /** How high it climbs, how wide it is at its foot, how fast it widens, how far the
   * wind bends it. */
  tall: number;
  foot: number;
  spread: number;
  lean: number;
  /** How thick it is, 0–1, and how much fire lights it from under. */
  thick: number;
  fire: number;
  /** How much of its light the air about it is seen to take, 0–1. */
  shines: number;
  /** How many puffs it is made of. */
  puffs: number;
  /** How dark with ash, 0–1. */
  ash: number;
  haze: number;
}

/** A plume is painted a part of its pixels at a time: of every `rows`th row from `row`, all of
 * them, or with a `shift` of 3 the `turn`th eighth. */
export interface Part {
  turn: number;
  shift: number;
  row: number;
  rows: number;
}
export const WHOLE: Part = { turn: 0, shift: 0, row: 0, rows: 1 };
/** One of the eight parts that a new picture comes through in. */
export const eighth = (turn: number): Part => ({ turn, shift: 3, row: 0, rows: 1 });
/** One of sixteen: each eighth in every other row, and then in the rows between. */
export const sixteenth = (turn: number): Part => ({
  turn: turn >> 1,
  shift: 3,
  row: turn & 1,
  rows: 2,
});
/** What a plume is worked out on, a value a pixel whose turn it is, row after row from the
 * plume's top: how near its puffs come, which way what shows of them faces, and how much of it
 * there is. */
export interface Smoke {
  near: Float32Array;
  right: Float32Array;
  up: Float32Array;
  lump: Float32Array;
  thick: Float32Array;
}
export const makeSmoke = (count: number): Smoke => ({
  near: new Float32Array(count),
  right: new Float32Array(count),
  up: new Float32Array(count),
  lump: new Float32Array(count),
  thick: new Float32Array(count),
});

/** The first row from `py` on that is one of the part's. */
const rowFrom = (py: number, { row, rows }: Part) => py + ((row - py) & (rows - 1));

/** The pixels of the stage a plume may reach whose turn it is: every `2 ** shift`th of a row,
 * from its first row `top` on. */
interface Reach extends Part {
  left: number;
  end: number;
  top: number;
  last: number;
  /** How many there may be in a row. */
  across: number;
}
function reachOf(
  { x, y, tall, foot, spread, lean }: Plume,
  width: number,
  height: number,
  part: Part,
): Reach {
  const widest = foot + tall * spread;
  const left = Math.max(0, Math.floor(x - widest * 1.8));
  const end = Math.min(width - 1, Math.ceil(x + widest * 1.8 + lean * tall));
  const top = Math.max(0, Math.floor(y - tall * 1.1 - widest));
  return {
    ...part,
    left,
    end,
    top: rowFrom(top, part),
    last: Math.min(height - 1, Math.floor(y + 1)),
    across: (Math.max(0, end - left) >> part.shift) + 1,
  };
}
/** The first column from `px` on in row `py` whose turn it is: those where 5 × px + 3 × py
 * comes to it, of eight. */
const startOf = (px: number, py: number, turn: number, shift: number) =>
  px + ((5 * turn + py - px) & ((1 << shift) - 1));

/** Clears a part of a plume away to `base`. */
export function wipePlume(
  words: Uint32Array,
  base: Uint32Array,
  width: number,
  height: number,
  plume: Plume,
  part: Part,
) {
  const { left, end, top, last, turn, shift, rows } = reachOf(plume, width, height, part);
  const side = 1 << shift;
  for (let py = top; py <= last; py += rows) {
    const row = py * width;
    for (let at = row + startOf(left, py, turn, shift); at <= row + end; at += side)
      words[at] = base[at] as number;
  }
}

/** A puff as it is at one moment: its middle and size on the stage, how far before the plume's
 * own middle it is, how much of it there is, and how it takes its billows from the tile. */
const puff = {
  x: 0,
  y: 0,
  r: 1,
  deep: 0,
  share: 0,
  tileX: 0,
  tileY: 0,
  scale: 1,
  melts: 0,
  rough: 0,
  ragged: 0,
};
/** Finds the plume's `n`th puff at `time`, and says whether there is anything of it. */
function findPuff({ x, y, tall, foot, spread, lean, fire, puffs }: Plume, n: number, time: number) {
  // The higher a puff the slower it climbs, so they crowd together into a head.
  const turns = time / 150 + n / puffs;
  const born = Math.floor(turns);
  const age = turns - born;
  const share = smooth(0, 0.02, age) * (1 - smooth(0.32, 1, age));
  if (share <= 0) return false;
  const seed = n * 7;
  const rise = tall * (1 - (1 - age ** 1.5) ** 1.9) * (0.86 + 0.24 * hash(seed + 1, born));
  const part = rise / tall;
  const wide = foot + rise * spread;
  const size = hash(seed + 2, born);
  const r = wide * (0.26 + 0.3 * size * size + 0.3 * smooth(0.2, 0, part) + 0.3 * part) + 1;
  puff.x =
    x + lean * tall * part ** 1.8 + (hash(seed + 3, born) + hash(seed + 8, born) - 1) * 0.95 * wide;
  puff.y = y - rise;
  puff.r = r;
  puff.deep = (hash(seed + 4, born) * 2 - 1) * wide * 0.7;
  puff.share = share;
  puff.tileX = hash(seed + 5, born) * TILE;
  puff.tileY = hash(seed + 6, born) * TILE;
  // Low down it boils in small hard lumps; higher they run together, broad and soft.
  puff.scale = Math.min(2, lerp(30, 13 + 9 * hash(seed + 7, born), smooth(0.05, 0.5, part)) / r);
  puff.melts = r * lerp(0.3, 0.75, part);
  puff.rough = lerp(0.62, 0.2, smooth(0.05, 0.6, part));
  // What only steams is torn by the wind at once.
  puff.ragged = lerp(1.15, 0.75, part) + 0.9 * (1 - fire);
  return true;
}

/** Adds the puff that was found to the smoke. This runs a hundred thousand times a second and
 * more, so what holds along a row is worked out once for it. */
function addPuff(smoke: Smoke, reached: Reach) {
  const { left, end, top, last, turn, shift, rows, across } = reached;
  const { x, y, r, deep, share, tileX, tileY, scale, melts, rough, ragged } = puff;
  const { bulge, right, up, most } = billows.whole();
  const { near, thick, lump: lumps, right: rights, up: ups } = smoke;
  const side = 1 << shift;
  const reach = r * 1.2;
  // Past this even the highest billow is thin air.
  const room = 1 + (most - 0.62) * ragged;
  const flat = 0.45 * (1 - rough / 0.62);
  const own = rough / 0.62;
  const inv = 1 / r;
  const wideMelt = 1 / (2 * melts);
  const bottom = Math.min(last, y + reach);
  for (let py = rowFrom(Math.max(top, Math.floor(y - reach)), reached); py <= bottom; py += rows) {
    const dy = (py + 0.5 - y) / r;
    const rest = room - dy * dy;
    if (rest <= 0) continue;
    const half = Math.min(reach, r * Math.sqrt(rest) + 1);
    const to = Math.min(end, x + half);
    const base = dy * dy + 0.62 * ragged;
    const tile = ((dy * r * scale + tileY) & (TILE - 1)) << 7;
    const row = (py - top) * across;
    for (
      let px = startOf(Math.max(left, Math.floor(x - half)), py, turn, shift);
      px <= to;
      px += side
    ) {
      const away = px + 0.5 - x;
      const dx = away * inv;
      const i = tile + ((away * scale + tileX) & (TILE - 1));
      const lump = bulge[i] as number;
      const off = dx * dx + base - lump * ragged;
      if (off >= 1) continue;
      const round = off > 0 ? Math.sqrt(1 - off) : 1;
      const at = row + ((px - left) >> shift);
      thick[at] = (thick[at] as number) + round * share;
      const comes = deep + round * r;
      const was = near[at] as number;
      const over = comes - was;
      if (over <= -melts) continue;
      if (over > 0) near[at] = comes;
      const t = over >= melts ? 1 : (over + melts) * wideMelt;
      const by = t * t * (3 - 2 * t);
      const keep = 1 - by;
      rights[at] = (rights[at] as number) * keep + (dx * 0.62 + (right[i] as number) * rough) * by;
      ups[at] = (ups[at] as number) * keep + ((up[i] as number) * rough - dy * 0.62) * by;
      lumps[at] = (lumps[at] as number) * keep + (flat + lump * (0.55 + 0.45 * round) * own) * by;
    }
  }
}

/** How many steps smoke thins out in. */
const COVERS = 8;
/** One ink laid `by` over another. */
function laid(under: number, over: number, by: number): number {
  if (by >= 1) return over;
  const [b, g, r] = [(under >>> 16) & 255, (under >>> 8) & 255, under & 255];
  const blue = Math.round(b + (((over >>> 16) & 255) - b) * by);
  const green = Math.round(g + (((over >>> 8) & 255) - g) * by);
  const red = Math.round(r + ((over & 255) - r) * by);
  return ((255 << 24) | (blue << 16) | (green << 8) | red) >>> 0;
}
/** The hue of the smoke at the pixel being lit. */
const hue = new Float64Array(3);

/** Lights the smoke and lays it over what `words` holds. */
function lightSmoke(
  words: Uint32Array,
  width: number,
  { y, tall, thick, fire, ash, haze }: Plume,
  { left, end, top, last, turn, shift, rows, across }: Reach,
  smoke: Smoke,
  { kinds, ink }: Lights,
  { beam, shed, lamp, day, foot: air }: Light,
) {
  const { cloud, basalt, lava, ember, molten } = kinds;
  const [lampX, lampY, lampZ] = lamp;
  const side = 1 << shift;
  // Steam before the sun shines through; ash does not.
  const through = 0.9 * smooth(0.2, 0.7, lampZ) * smooth(0, 0.2, day) * smooth(0.3, 0, ash);
  for (let py = top; py <= last; py += rows) {
    const rise = Math.max(0, y - py);
    const thin = lerp(2.4, 0.95, smooth(0.15, 0.95, rise / tall));
    // Fire lights every billow from below and glows through the folds between them: hard at
    // the vent, and less and less as the column climbs.
    const hard = fire * Math.exp(-rise / (tall * 0.09));
    const soft = fire * Math.exp(-rise / (tall * 0.24));
    const row = (py - top) * across;
    for (let px = startOf(left, py, turn, shift); px <= end; px += side) {
      const at = row + ((px - left) >> shift);
      const much = smoke.thick[at] as number;
      if (much === 0) continue;
      const dense = (1 - Math.exp(-much * thin)) * thick;
      // So little would be a scatter of dots.
      if (dense < 0.09) continue;
      const cover = Math.min(COVERS, Math.floor(dense * COVERS + threshold(px, py))) / COVERS;
      if (cover <= 0) continue;
      const nx = smoke.right[at] as number;
      const ny = smoke.up[at] as number;
      const lump = smoke.lump[at] as number;
      const lit = smooth(
        -0.6,
        1,
        nx * lampX + ny * lampY - 0.6 * lampZ * Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)),
      );
      const fold = smooth(0.62, 0.2, lump);
      const below = smooth(0.3, -0.9, ny);
      const under = hard * (0.8 + 0.6 * below) + soft * (0.95 * below + 0.22 * fold);
      const crease = 0.66 + 0.34 * smooth(0.12, 0.6, lump);
      const ashen = ash * (0.7 + 0.3 * fold);
      const white = smooth(1, 1.7, under);
      const red = smooth(0.1, 0.8, under);
      const sunned = crease * (lit * 1.05 + through);
      const shaded = (0.74 + 0.36 * ny) * crease * (1 - ash * 0.42);
      for (let c = 0; c < 3; c++) {
        const own = lerp(cloud[c] as number, (basalt[c] as number) * 1.3, ashen);
        const flame = lerp(
          ember[c] as number,
          lerp(lava[c] as number, molten[c] as number, white),
          red,
        );
        const v =
          own * (beam[c] as number) * sunned + (shed[c] as number) * shaded + flame * under * 0.86;
        hue[c] = lerp(v, air[c] as number, haze);
      }
      const to = py * width + px;
      const over = ink(hue[0] as number, hue[1] as number, hue[2] as number, px, py);
      words[to] = laid(words[to] as number, over, cover);
    }
  }
}

/** Paints a part of a plume as it is at `time`, in seconds, over what `words` holds. It is made of puffs that are born at the vent, swell as they
 * climb, are bent away by the wind and thin out. */
export function paintPlume(
  words: Uint32Array,
  width: number,
  height: number,
  plume: Plume,
  time: number,
  part: Part,
  smoke: Smoke,
  lights: Lights,
  light: Light,
) {
  const reach = reachOf(plume, width, height, part);
  const count = Math.max(0, reach.last - reach.top + 1) * reach.across;
  smoke.near.fill(-1e3, 0, count);
  smoke.thick.fill(0, 0, count);
  for (let n = 0; n < plume.puffs; n++) if (findPuff(plume, n, time)) addPuff(smoke, reach);
  lightSmoke(words, width, plume, reach, smoke, lights, light);
}

/** Where clots of lava are in the air, and what each hides, one after the other. */
export type Thrown = number[];
/** Takes them out of the picture again. */
export function lift(words: Uint32Array, thrown: Thrown) {
  for (let n = thrown.length - 2; n >= 0; n -= 2)
    words[thrown[n] as number] = thrown[n + 1] as number;
  thrown.length = 0;
}

/** Throws up glowing clots of lava at a vent, each on its own arc, and notes them. */
export function paintSparks(
  words: Uint32Array,
  width: number,
  height: number,
  x: number,
  y: number,
  size: number,
  time: number,
  thrown: Thrown,
  { kinds, ink }: Lights,
) {
  const { lava, molten, ember } = kinds;
  const count = Math.round(size * 7);
  // It comes in gusts.
  const gust = 0.55 + 0.45 * grain(time * 1.3, 5);
  for (let n = 0; n < count; n++) {
    const life = 2.2 + 2.2 * hash(n, 7);
    const turns = time / life + hash(n, 3);
    const born = Math.floor(turns);
    const at = turns - born;
    const strong = 0.35 + 0.65 * hash(n, born * 5 + 1) ** 1.5;
    const px = Math.round(x + (hash(n, born * 9 + 2) - 0.5) * size * 1.5 * at * strong);
    const py = Math.round(y - 4 * at * (1 - at) * size * 1.35 * strong * gust);
    if (px < 0 || py < 0 || px >= width || py >= height) continue;
    const heat = 1 - at;
    const hue = heat > 0.6 ? molten : heat > 0.25 ? lava : ember;
    const by = heat > 0.6 ? 1.7 : 1.3;
    const to = py * width + px;
    thrown.push(to, words[to] as number);
    words[to] = ink(hue[0] * by, hue[1] * by, hue[2] * by, px, py);
  }
}

/** How far about a vent under the sea its light comes up through the water, in kilometres. */
const WELLS = 2.3;
/** Lets the glow of a vent up through the sea before it breaks the surface, `age` below 0, with
 * the water about it clouded pale. */
export function upwell(
  rgb: Float32Array,
  { width, height, focal, horizon, ahead, up }: Eye,
  { far }: Seen,
  { back, aside }: Place,
  age: number,
  { kinds }: Lights,
  { shed, beam }: Light,
) {
  const share = smooth(-1, -0.1, age) * (1 - smooth(0.4, 1.4, age));
  if (share <= 0) return;
  const { lava, molten, shallow } = kinds;
  const vent = aside + 0.5;
  const reach = WELLS * lerp(0.6, 1, share);
  const [top, foot] = [back + reach * 2, back - reach * 2].map(
    (z) => horizon + (focal * up) / z,
  ) as [number, number];
  for (let y = Math.max(horizon, Math.floor(top)); y < Math.min(height, foot); y++) {
    const z = (focal * up) / (y + 0.5 - horizon);
    const middle = ahead + (vent * focal) / z;
    const wide = (reach * 2 * focal) / z;
    for (let x = Math.max(0, Math.floor(middle - wide)); x < Math.min(width, middle + wide); x++) {
      const at = y * width + x;
      if ((far[at] as number) > 0) continue;
      const wx = ((x + 0.5 - ahead) / focal) * z - vent;
      const torn = 0.35 + 1.3 * grain(wx * 3.1 + 40, (z - back) * 2.5 + 60);
      const off = Math.max(0, Math.hypot(wx, z - back - 0.2) / reach + 0.45 * (1 - torn));
      const cloudy = 0.6 * share * Math.exp(-off * off * 1.6) * torn;
      const glows = 1.15 * share * Math.exp(-off * off * 7) * torn;
      for (let c = 0; c < 3; c++) {
        const pale =
          (shallow[c] as number) * ((beam[c] as number) * 0.35 + (shed[c] as number) * 0.8);
        const hot = lerp(lava[c] as number, molten[c] as number, 0.35 * share) * 1.1;
        const v = lerp(rgb[at * 3 + c] as number, pale, Math.min(1, cloudy));
        rgb[at * 3 + c] = lerp(v, hot, Math.min(1, glows));
      }
    }
  }
}

/** Fills the damp air about a vent with its light, in rows `from` to `to`. */
export function glow(
  rgb: Float32Array,
  from: number,
  to: number,
  { width }: Eye,
  { x, y, tall, shines }: Plume,
  { kinds }: Lights,
) {
  if (shines <= 0) return;
  const { ember, lava } = kinds;
  const reach = tall * 1.5;
  for (let py = Math.max(from, Math.floor(y - reach)); py < Math.min(to, y + reach); py++)
    for (let px = Math.max(0, Math.floor(x - reach)); px < Math.min(width, x + reach); px++) {
      const out = Math.hypot(px - x, (py - y) * (py < y ? 0.8 : 1.5)) / tall;
      const air = 0.42 * Math.exp(-out * 3.4) * smooth(1.5, 0.8, out) * shines;
      const at = (py * width + px) * 3;
      for (let c = 0; c < 3; c++)
        rgb[at + c] =
          (rgb[at + c] as number) + lerp(ember[c] as number, lava[c] as number, 0.4) * air;
    }
}

/** Where lava that still runs meets the sea, as cells of the map: the few widest places on
 * the eye's side, each well apart from the others. */
export function meetings(heat: Float32Array, land: Float32Array, side: number): number[] {
  const met: number[] = [];
  for (let j = 2; j < side * 0.55; j++)
    for (let k = 2; k < side - 2; k++) {
      const i = j * side + k;
      if ((heat[i] as number) < 0.35 || (land[i] as number) > 0.02) continue;
      if (met.every((m) => Math.hypot((m % side) - k, ((m / side) | 0) - j) > 9)) met.push(i);
      if (met.length === 4) return met;
    }
  return met;
}
