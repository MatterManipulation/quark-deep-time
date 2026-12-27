import { pixelArt } from "@matter/ui";
import { gradual } from "./island-growing.ts";
import type { Light, Lights } from "./island-light.ts";
import { type Eye, grain, type Place, type Seen } from "./island-view.ts";
import { noise, smooth } from "./scene-noise.ts";

const { hash, threshold } = pixelArt;
const lerp = (from: number, to: number, by: number) => from + (to - from) * by;

/** A tile of billows as ash and steam boil up in them, rounded lumps with sharp folds between,
 * smaller ones on the greater: how far each point stands out, and which way it faces, right
 * and up. It repeats, so a puff can take any part of it. */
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
  return { bulge: bulge.map((value) => value / 1.3), right, up };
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

/** A plume is painted a part of its pixels at a time, this many parts in turn: the same parts
 * a new picture comes through in. */
export const TURNS = 8;
/** What a plume is worked out on, a value a pixel of the stage: how near its puffs come, which
 * way what shows of them faces, and how much of it there is. */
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

/** How many steps smoke thins out in. */
const COVERS = 8;
/** One ink laid `by` over another. */
function laid(under: number, over: number, by: number): number {
  if (by >= 1) return over;
  const mix = (shift: number) => {
    const from = (under >>> shift) & 255;
    return Math.round(from + (((over >>> shift) & 255) - from) * by) << shift;
  };
  return ((255 << 24) | mix(16) | mix(8) | mix(0)) >>> 0;
}

/** The part of the stage a plume may reach. */
function boundsOf({ x, y, tall, foot, spread, lean }: Plume, width: number, height: number) {
  const widest = foot + tall * spread;
  return {
    left: Math.max(0, Math.floor(x - widest * 1.8)),
    end: Math.min(width - 1, Math.ceil(x + widest * 1.8 + lean * tall)),
    top: Math.max(0, Math.floor(y - tall * 1.1 - widest)),
    last: Math.min(height - 1, Math.floor(y + 1)),
  };
}
/** How far past column `px` of row `py` the next pixel is whose `turn` it is. */
const skip = (px: number, py: number, turn: number | undefined) =>
  turn === undefined ? 0 : (((5 * turn - 15 * py - px) % TURNS) + TURNS) % TURNS;

/** Clears a plume away to `base`: the pixels whose turn it is, or all of them. */
export function wipePlume(
  words: Uint32Array,
  base: Uint32Array,
  width: number,
  height: number,
  plume: Plume,
  turn: number | undefined,
) {
  const { left, end, top, last } = boundsOf(plume, width, height);
  const side = turn === undefined ? 1 : TURNS;
  for (let py = top; py <= last; py++)
    for (let px = left + skip(left, py, turn); px <= end; px += side)
      words[py * width + px] = base[py * width + px] as number;
}

/** Paints a plume as it is at `time`, in seconds, over what `words` holds: the pixels whose
 * turn it is, or all of them. It is made of puffs that are born at the vent, swell as they
 * climb, are bent away by the wind and thin out. */
export function paintPlume(
  words: Uint32Array,
  width: number,
  height: number,
  plume: Plume,
  time: number,
  turn: number | undefined,
  smoke: Smoke,
  { kinds, ink }: Lights,
  { beam, shed, lamp, day, foot: air }: Light,
) {
  const lumps = billows.whole();
  const side = turn === undefined ? 1 : TURNS;
  const { x, y, tall, foot, spread, lean, thick, fire, ash, haze, puffs } = plume;
  const { left, end, top, last } = boundsOf(plume, width, height);
  for (let py = top; py <= last; py++)
    for (let px = left + skip(left, py, turn); px <= end; px += side) {
      const at = py * width + px;
      smoke.near[at] = -1e3;
      smoke.thick[at] = 0;
    }
  for (let n = 0; n < puffs; n++) {
    // The higher a puff the slower it climbs, so they crowd together into a head.
    const turns = time / 150 + n / puffs;
    const born = Math.floor(turns);
    const age = turns - born;
    const chance = (salt: number) => hash(n * 7 + salt, born);
    const rise = tall * (1 - (1 - age ** 1.5) ** 1.9) * (0.86 + 0.24 * chance(1));
    const part = rise / tall;
    const wide = foot + rise * spread;
    const r = wide * (0.26 + 0.3 * chance(2) ** 2 + 0.3 * smooth(0.2, 0, part) + 0.3 * part) + 1;
    const out = (chance(3) + chance(8) - 1) * 0.95;
    const cx = x + lean * tall * part ** 1.8 + out * wide;
    const cy = y - rise;
    const deep = (chance(4) * 2 - 1) * wide * 0.7;
    const share = smooth(0, 0.02, age) * (1 - smooth(0.32, 1, age));
    if (share <= 0) continue;
    const [tileX, tileY] = [chance(5) * TILE, chance(6) * TILE];
    // Low down it boils in small hard lumps; higher they run together, broad and soft.
    const scale = Math.min(2, lerp(30, 13 + 9 * chance(7), smooth(0.05, 0.5, part)) / r);
    const melts = lerp(0.3, 0.75, part);
    const rough = lerp(0.62, 0.2, smooth(0.05, 0.6, part));
    // What only steams is torn by the wind at once.
    const ragged = lerp(1.15, 0.75, part) + 0.9 * (1 - fire);
    const from = Math.max(left, Math.floor(cx - r * 1.2));
    for (let py = Math.max(top, Math.floor(cy - r * 1.2)); py <= Math.min(last, cy + r * 1.2); py++)
      for (let px = from + skip(from, py, turn); px <= Math.min(end, cx + r * 1.2); px += side) {
        const [dx, dy] = [(px + 0.5 - cx) / r, (py + 0.5 - cy) / r];
        const i =
          (((dy * r * scale + tileY) & (TILE - 1)) << 7) + ((dx * r * scale + tileX) & (TILE - 1));
        const lump = lumps.bulge[i] as number;
        const off = dx * dx + dy * dy + (0.62 - lump) * ragged;
        if (off >= 1) continue;
        const round = Math.sqrt(1 - Math.max(0, off));
        const at = py * width + px;
        smoke.thick[at] = (smoke.thick[at] as number) + round * share;
        const near = deep + round * r;
        const was = smoke.near[at] as number;
        const by = smooth(-r * melts, r * melts, near - was);
        if (by <= 0) continue;
        smoke.near[at] = Math.max(was, near);
        const [nx, ny] = [
          dx * 0.62 + (lumps.right[i] as number) * rough,
          -dy * 0.62 + (lumps.up[i] as number) * rough,
        ];
        smoke.right[at] = lerp(smoke.right[at] as number, nx, by);
        smoke.up[at] = lerp(smoke.up[at] as number, ny, by);
        smoke.lump[at] = lerp(
          smoke.lump[at] as number,
          lerp(0.45, lump * (0.55 + 0.45 * round), rough / 0.62),
          by,
        );
      }
  }
  const { cloud, basalt, lava, ember, molten } = kinds;
  // Steam before the sun shines through; ash does not.
  const through = 0.9 * smooth(0.2, 0.7, lamp[2]) * smooth(0, 0.2, day) * smooth(0.3, 0, ash);
  for (let py = top; py <= last; py++) {
    const rise = Math.max(0, y - py);
    const thin = lerp(2.4, 0.95, smooth(0.15, 0.95, rise / tall));
    // Fire lights every billow from below and glows through the folds between them: hard at
    // the vent, and less and less as the column climbs.
    const hard = Math.exp(-rise / (tall * 0.09));
    const soft = Math.exp(-rise / (tall * 0.24));
    for (let px = left + skip(left, py, turn); px <= end; px += side) {
      const at = py * width + px;
      if (smoke.thick[at] === 0) continue;
      const dense = (1 - Math.exp(-(smoke.thick[at] as number) * thin)) * thick;
      // So little would be a scatter of dots.
      if (dense < 0.09) continue;
      const cover = Math.min(COVERS, Math.floor(dense * COVERS + threshold(px, py))) / COVERS;
      if (cover <= 0) continue;
      const [nx, ny] = [smoke.right[at] as number, smoke.up[at] as number];
      const lit = smooth(
        -0.6,
        1,
        nx * lamp[0] + ny * lamp[1] - 0.6 * lamp[2] * Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)),
      );
      const fold = smooth(0.62, 0.2, smoke.lump[at] as number);
      const below = smooth(0.3, -0.9, ny);
      const under = fire * (hard * (0.8 + 0.6 * below) + soft * (0.95 * below + 0.22 * fold));
      const crease = 0.66 + 0.34 * smooth(0.12, 0.6, smoke.lump[at] as number);
      const [ashen, white, red] = [
        ash * (0.7 + 0.3 * fold),
        smooth(1, 1.7, under),
        smooth(0.1, 0.8, under),
      ];
      const hue = (c: 0 | 1 | 2) => {
        const own = lerp(cloud[c], basalt[c] * 1.3, ashen) * crease;
        const flame = lerp(ember[c], lerp(lava[c], molten[c], white), red);
        const v =
          own * beam[c] * (lit * 1.05 + through) +
          shed[c] * (0.74 + 0.36 * ny) * crease * (1 - ash * 0.42) +
          flame * under * 0.86;
        return lerp(v, air[c], haze);
      };
      words[at] = laid(words[at] as number, ink(hue(0), hue(1), hue(2), px, py), cover);
    }
  }
}

/** Where clots of lava are in the air, and what each hides. */
export type Thrown = [at: number, behind: number][];
/** Takes them out of the picture again. */
export function lift(words: Uint32Array, thrown: Thrown) {
  for (let n = thrown.length - 1; n >= 0; n--) {
    const [at, behind] = thrown[n] as Thrown[number];
    words[at] = behind;
  }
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
  for (let n = 0; n < count; n++) {
    const life = 2.2 + 2.2 * hash(n, 7);
    const turns = time / life + hash(n, 3);
    const born = Math.floor(turns);
    const at = turns - born;
    const strong = 0.35 + 0.65 * hash(n, born * 5 + 1) ** 1.5;
    // It comes in gusts.
    const gust = 0.55 + 0.45 * grain(time * 1.3, 5);
    const px = Math.round(x + (hash(n, born * 9 + 2) - 0.5) * size * 1.5 * at * strong);
    const py = Math.round(y - 4 * at * (1 - at) * size * 1.35 * strong * gust);
    if (px < 0 || py < 0 || px >= width || py >= height) continue;
    const heat = 1 - at;
    const hue = heat > 0.6 ? molten : heat > 0.25 ? lava : ember;
    const by = heat > 0.6 ? 1.7 : 1.3;
    const to = py * width + px;
    thrown.push([to, words[to] as number]);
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
