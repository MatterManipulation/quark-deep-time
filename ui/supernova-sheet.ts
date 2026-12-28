import { smooth } from "./scene-noise.ts";
import { turnedValue3 } from "./supernova-noise.ts";

/** The four lights gas gives here, by what gives them. */
export const [EMBER, GOLD, SEA, BLUE] = [0, 1, 2, 3] as const;
export const KINDS = 4;

/** A sheet of gas in space, as a grid of parcels. Where it folds or is seen edge-on, more
 * of it lies behind each pixel, which is what a filament is. */
export interface Sheet {
  across: number;
  down: number;
  /** Where each parcel would be without the others, in radii of the whole. */
  rest: Float32Array;
  /** Two ways it can be carried from there, each as far as a `Pose` says. */
  broad: Float32Array;
  fine: Float32Array;
  light: Float32Array;
  /** Which kind of light it gives: between two whole numbers, some of both. */
  hue: Float32Array;
  /** How many parcels of the finest sheet of its gas each of its own stands for. */
  stands: number;
  /** Where its tiles are, as `boundsOf` found. */
  bounds: Float32Array;
}

/** Where the eye is. */
export interface Lens {
  /** Where the middle of the blast is seen, in pixels. */
  x: number;
  y: number;
  /** How far the eye is from it, in pixels as things are seen there. */
  far: number;
  /** How far it has gone round, in radians, and how far it looks down. */
  turn: number;
  tilt: number;
}

/** How a sheet stands at a moment. */
export interface Pose {
  /** Its radius in pixels. */
  radius: number;
  /** How far its parcels have gone the two ways a sheet lets them. */
  broad: number;
  fine: number;
  /** How brightly each kind of light shines. */
  shine: readonly number[];
  /** A ball that hides what is behind it, by its radius in pixels. */
  ball: number;
  /** How much fainter it is where it faces us than where it is seen edge-on: more than
   * its thinness alone makes it. */
  thin: number;
  /** Draws only every so many parcels, for a sheet seen small. */
  stride: number;
  /** How far light and hue run on from each parcel into the next, 0 to 1. Where a sheet is
   * stretched, parcels of one light each would show as squares, and their hues as a saw. */
  soft: number;
  /** How far the sheet has cleared where we look through its middle, 0 to 1. */
  clears?: number;
  /** A flash from the middle that is just going by, rather than light of its own. */
  flash?: Flash;
}

/** How much longer the way round by a parcel is than straight from the middle, for the flash
 * to be seen on it now, and how long it lasts, both in pixels; and how near the middle its
 * light no longer grows. */
export interface Flash {
  gone: number;
  lasts: number;
  near: number;
  /** The side, seen from the eye, that most of what it lights lies on. */
  most: readonly [x: number, y: number, z: number];
  /** Which way, seen from the eye, the sheet it lights is torn to shreds, if it is. */
  torn?: readonly [x: number, y: number, z: number] | undefined;
}

/** Light on the stage, and on two coarser copies of it for what is spread thin. */
export interface Light {
  width: number;
  height: number;
  levels: Level[];
}
/** `by` pixels of the stage to each of its own. */
export interface Level {
  wide: number;
  high: number;
  by: number;
  light: Float32Array;
}

export function lightOf(width: number, height: number): Light {
  const levels = [1, 2, 4].map((by) => {
    const [wide, high] = [Math.ceil(width / by) + 2, Math.ceil(height / by) + 2];
    return { wide, high, by, light: new Float32Array(wide * high * KINDS) };
  });
  return { width, height, levels };
}

/** The largest piece of a sheet, in square pixels, drawn on each level. */
const FITS = [20, 90] as const;
/** The same for a sheet whose light runs on: a small piece alone on a coarser level is a dim
 * square among its neighbours. */
const FITS_SOFT = [70, 280] as const;
/** The most spots one piece is drawn with, a side. */
const SPOTS = 14;
/** Gas nearer the eye than this share of the way to the blast is not seen. */
export const NEAREST = 0.3;
/** How far off the stage a piece may start and still reach it, in pixels. */
const EDGE = 24;
/** Gas seen this many times larger than at the blast starts to fade, and has gone after so
 * many more. */
const [NEAR, FADES] = [1.12, 0.36] as const;
export const FADED = NEAR + FADES;
/** Light too weak to be seen, a pixel. */
const FAINTEST = 0.004;
/** The same for a sheet whose light runs on, where a piece left out would show as a hole. */
const FAINTEST_SOFT = 0.0005;
/** Pieces along each side of a tile, which is drawn or passed over as one. */
export const TILE = 28;
const WIDE = TILE + 1;

/** How many tiles a sheet has. */
export const tilesOf = ({ across, down }: Pick<Sheet, "across" | "down">) =>
  Math.ceil((across - 1) / TILE) * Math.ceil((down - 1) / TILE);

/** Where each parcel of a tile is seen, and how much larger for being near; 0 where it
 * isn't seen. */
const seenX = new Float64Array(WIDE * WIDE);
const seenY = new Float64Array(WIDE * WIDE);
const nearer = new Float64Array(WIDE * WIDE);
/** How much of its light each gives now. */
const lit = new Float64Array(WIDE * WIDE);
/** Between how far from the middle, in its radii, a sheet clears. */
const CLEARS = [0.52, 0.86] as const;
/** How near a tear, as the cosine of the angle, a sheet starts to be torn and is all shreds, and
 * how many shreds there are to a radius. */
const TEARS = [0.92, 0.975] as const;
const SHREDS = 11;

/** Adds the light of some of a sheet's tiles. */
export function shineSheet(
  sheet: Sheet,
  some: readonly number[],
  lens: Lens,
  pose: Pose,
  light: Light,
) {
  const tiles = Math.ceil((sheet.across - 1) / TILE);
  for (const tile of some) {
    const left = (tile % tiles) * TILE;
    const top = Math.floor(tile / tiles) * TILE;
    const columns = Math.min(TILE, sheet.across - 1 - left);
    const rows = Math.min(TILE, sheet.down - 1 - top);
    if (!place(sheet, left, top, columns, rows, lens, pose, light)) continue;
    shineTile(sheet, left, top, columns, rows, pose, light);
  }
}

/** How far the gas is gone at a place in a torn sheet, 0 to 1. */
const gapAt = (x: number, y: number, z: number) =>
  smooth(-0.22, 0.12, turnedValue3(x * SHREDS, y * SHREDS, z * SHREDS, 70));

/** Works out where a tile's parcels are seen, and says whether any is on the stage. */
function place(
  { across, rest, broad, fine }: Sheet,
  left: number,
  top: number,
  columns: number,
  rows: number,
  lens: Lens,
  { radius, broad: wide, fine: small, ball, stride, soft, clears = 0, flash }: Pose,
  { width, height }: Light,
): boolean {
  const ct = Math.cos(lens.turn);
  const st = Math.sin(lens.turn);
  const cl = Math.cos(lens.tilt);
  const sl = Math.sin(lens.tilt);
  const { far, x: middle, y: level } = lens;
  const nearest = far * NEAREST;
  const hides = ball * ball;
  let isLit = flash === undefined;
  let [west, east, north, south] = [1e9, -1e9, 1e9, -1e9];
  for (let row = 0; row <= rows; row += stride)
    for (let k = 0; k <= columns; k += stride) {
      const at = ((top + row) * across + left + k) * 3;
      const x = (rest[at] as number) + wide * (broad[at] as number) + small * (fine[at] as number);
      const y =
        (rest[at + 1] as number) +
        wide * (broad[at + 1] as number) +
        small * (fine[at + 1] as number);
      const z =
        (rest[at + 2] as number) +
        wide * (broad[at + 2] as number) +
        small * (fine[at + 2] as number);
      const aside = (x * ct + z * st) * radius;
      const deep = z * ct - x * st;
      const near = (deep * cl + y * sl) * radius;
      const down = (y * cl - deep * sl) * radius;
      const gap = far - near;
      const own = row * WIDE + k;
      if (gap < nearest || (near < 0 && aside * aside + down * down < hides)) {
        nearer[own] = 0;
        continue;
      }
      lit[own] =
        clears > 0
          ? 1 - clears * smooth(CLEARS[1], CLEARS[0], Math.hypot(aside, down) / radius)
          : 1;
      if (flash) {
        const away = Math.sqrt(aside * aside + near * near + down * down);
        const ago = (flash.gone - away + near) / flash.lasts;
        const passes = ago > 0 && ago < 1 ? ago * (1 - ago) ** 2 * 6.75 : 0;
        const [mx, my, mz] = flash.most;
        const side = (aside * mx + down * my + near * mz) / away;
        const thick =
          side < -0.35 ? 0.07 : side > 0.45 ? 1 : 0.07 + 0.93 * ((side + 0.35) / 0.8) ** 2;
        lit[own] = (passes * thick) / (1 + (away / flash.near) ** 2);
        if (passes > 0 && soft > 0 && flash.torn) {
          const [tx, ty, tz] = flash.torn;
          const tears = smooth(TEARS[0], TEARS[1], (aside * tx + down * ty + near * tz) / away);
          if (tears > 0) lit[own] = (lit[own] as number) * (1 - soft * tears * gapAt(x, y, z));
        }
        if (passes > 0) isLit = true;
      }
      const larger = far / gap;
      const sx = middle + aside * larger;
      const sy = level + down * larger;
      seenX[own] = sx;
      seenY[own] = sy;
      nearer[own] = larger;
      if (sx < west) west = sx;
      if (sx > east) east = sx;
      if (sy < north) north = sy;
      if (sy > south) south = sy;
    }
  return isLit && east > 0 && west < width && south > 0 && north < height;
}

function shineTile(
  sheet: Sheet,
  left: number,
  top: number,
  columns: number,
  rows: number,
  pose: Pose,
  { width, height, levels }: Light,
) {
  const { across, light, hue, stands } = sheet;
  const { shine, stride, thin, radius, soft } = pose;
  const right = width + EDGE;
  const foot = height + EDGE;
  const covers = stride * stride;
  // Of a piece that faces us from where the blast is.
  const whole = ((radius * Math.PI) / 2 / (across - 1)) ** 2 * covers;
  const under = stride * WIDE;
  const [faintest, fits] = soft > 0 ? [FAINTEST_SOFT, FITS_SOFT] : [FAINTEST, FITS];
  for (let row = 0; row + stride <= rows; row += stride)
    for (let k = 0; k + stride <= columns; k += stride) {
      const a = row * WIDE + k;
      const b = a + under;
      const larger = nearer[a] as number;
      if (larger === 0) continue;
      const i = (top + row) * across + left + k;
      const which = Math.round(hue[i] as number);
      const own = (light[i] as number) * (lit[a] as number);
      let each = larger * larger * covers * stands;
      let gives = own * (shine[which] as number) * each;
      if (gives < 1e-4 || !nearer[a + stride] || !nearer[b] || !nearer[b + stride]) continue;
      const x0 = seenX[a] as number;
      const y0 = seenY[a] as number;
      if (x0 < -EDGE || y0 < -EDGE || x0 > right || y0 > foot) continue;
      const x1 = seenX[a + stride] as number;
      const y1 = seenY[a + stride] as number;
      const x2 = seenX[b] as number;
      const y2 = seenY[b] as number;
      const x3 = seenX[b + stride] as number;
      const y3 = seenY[b + stride] as number;
      const size = Math.abs((x3 - x0) * (y2 - y1) - (x2 - x1) * (y3 - y0)) * 0.5;
      let share = 1 / (1 + (thin * size) / (whole * larger * larger));
      // Right before the eye a sheet is too large to be more than a veil.
      if (larger > NEAR) share *= Math.max(0, 1 - (larger - NEAR) / FADES);
      gives *= share;
      if (gives < size * faintest) continue;
      const level = levels[size < fits[0] ? 0 : size < fits[1] ? 1 : 2] as Level;
      const { by } = level;
      const along = Math.max((x1 - x0) ** 2 + (y1 - y0) ** 2, (x3 - x2) ** 2 + (y3 - y2) ** 2);
      const downward = Math.max((x2 - x0) ** 2 + (y2 - y0) ** 2, (x3 - x1) ** 2 + (y3 - y1) ** 2);
      const many = Math.min(SPOTS, Math.ceil((Math.sqrt(along) * 0.75) / by) || 1);
      const lines = Math.min(SPOTS, Math.ceil((Math.sqrt(downward) * 0.75) / by) || 1);
      const spots = many * lines * by * by;
      gives /= spots;
      each *= share / spots;
      const shift = by === 1 ? -0.5 : 0;
      // The tiniest are a pixel each, and run on anyway.
      const runsOn = soft > 0 && size > TINY;
      if (runsOn)
        runOn(sheet, left + k, top + row, k, row, columns, rows, pose, size, whole * larger ** 2);
      for (let q = 0; q < lines; q++) {
        const v = (q + 0.5) / lines;
        const lx = x0 + (x2 - x0) * v;
        const ly = y0 + (y2 - y0) * v;
        const sx = (x1 + (x3 - x1) * v - lx) / many;
        const sy = (y1 + (y3 - y1) * v - ly) / many;
        for (let p = 0; p < many; p++) {
          const x = (lx + sx * (p + 0.5)) / by + shift;
          const y = (ly + sy * (p + 0.5)) / by + shift;
          if (!runsOn) {
            lay(level, x, y, which, gives);
            continue;
          }
          const u = (p + 0.5) / many;
          const bright = each * between(brights, u, v);
          const at = between(hues, u, v);
          const first = Math.min(KINDS - 2, at | 0);
          const second = at - first;
          lay(level, x, y, first, bright * (1 - second) * (shine[first] as number));
          if (second > 0)
            lay(level, x, y, first + 1, bright * second * (shine[first + 1] as number));
        }
      }
    }
}

/** From what size on a piece takes its light from all round its corners, in square pixels, and how
 * much brighter than the piece itself a corner may be. */
const LARGE = [6, 16] as const;
const MOST_THIN = 3;
/** Up to what size a piece is drawn plainly. */
const TINY = 1.5;
/** What a piece has at its first parcel, and how much more beside, below and across from it. */
const brights = new Float64Array(4);
const hues = new Float64Array(4);
const corners = new Float64Array(4);

/** Works out how the light and hue of a piece run on into the pieces round it. `flat` is the size
 * it would have facing us. */
function runOn(
  { across, light, hue }: Sheet,
  column: number,
  line: number,
  k: number,
  row: number,
  columns: number,
  rows: number,
  { stride, thin, soft }: Pose,
  size: number,
  flat: number,
) {
  // Of a large piece the eye sees the inside, so its corners are as thin as the gas on all sides
  // of them, and the next piece starts where it ends.
  const large = smooth(LARGE[0], LARGE[1], size);
  const full = size * (flat + thin * size);
  for (let corner = 0; corner < 4; corner++) {
    const [aside, down] = [(corner & 1) * stride, (corner >> 1) * stride];
    const i = (line + down) * across + column + aside;
    let own = (light[i] as number) * (lit[(row + down) * WIDE + k + aside] as number);
    if (large > 0) {
      const room = roomAt(k + aside, row + down, columns, rows, stride) ?? size;
      const thinner = Math.min(MOST_THIN, full / (room * (flat + thin * room) + 1e-6));
      own *= 1 + large * (thinner - 1);
    }
    corners[corner] = own;
    hues[corner] = hue[i] as number;
  }
  slopes(corners, soft, brights);
  slopes(hues, soft, hues);
}

/** How much room on the stage the gas round a parcel takes for each piece, in square pixels, if
 * all of it is seen. */
function roomAt(k: number, row: number, columns: number, rows: number, stride: number) {
  const [west, east] = [Math.max(0, k - stride), Math.min(columns, k + stride)];
  const [north, south] = [Math.max(0, row - stride), Math.min(rows, row + stride)];
  const [a, b, c, d] = [row * WIDE + west, row * WIDE + east, north * WIDE + k, south * WIDE + k];
  if (!nearer[a] || !nearer[b] || !nearer[c] || !nearer[d]) return undefined;
  const across =
    ((seenX[b] as number) - (seenX[a] as number)) * ((seenY[d] as number) - (seenY[c] as number)) -
    ((seenX[d] as number) - (seenX[c] as number)) * ((seenY[b] as number) - (seenY[a] as number));
  return (Math.abs(across) * stride * stride) / ((east - west) * (south - north));
}

/** Turns what four corners have into what the first has and how much more the others do. */
function slopes(of: Float64Array, soft: number, into: Float64Array) {
  const [own, beside, below, across] = of as unknown as [number, number, number, number];
  into[0] = own;
  into[1] = soft * (beside - own);
  into[2] = soft * (below - own);
  into[3] = soft * (across - beside - below + own);
}
const between = (of: Float64Array, u: number, v: number) =>
  (of[0] as number) + (of[1] as number) * u + ((of[2] as number) + (of[3] as number) * u) * v;

/** Adds light at a place on a level, shared by the four spots round it. */
function lay({ wide, high, light }: Level, x: number, y: number, kind: number, gives: number) {
  if (!(x >= 0 && y >= 0 && x < wide - 1 && y < high - 1)) return;
  const xi = x | 0;
  const yi = y | 0;
  const fx = x - xi;
  const o = (yi * wide + xi) * KINDS + kind;
  const u = o + wide * KINDS;
  const lower = gives * (y - yi);
  const upper = gives * (1 - (y - yi));
  light[o] = (light[o] as number) + upper * (1 - fx);
  light[o + KINDS] = (light[o + KINDS] as number) + upper * fx;
  light[u] = (light[u] as number) + lower * (1 - fx);
  light[u + KINDS] = (light[u + KINDS] as number) + lower * fx;
}

/** Where the parcels of a sheet round the middle lie: one of the six sides of a cube,
 * blown up into a ball. Calls `each` with the direction of every one. */
export function* overBall(
  side: number,
  many: number,
  each: (i: number, x: number, y: number, z: number) => void,
): Generator<void, void> {
  for (let row = 0; row < many; row++) {
    for (let k = 0; k < many; k++) {
      const u = Math.tan((k / (many - 1) - 0.5) * 1.5707963);
      const v = Math.tan((row / (many - 1) - 0.5) * 1.5707963);
      const s = 1 / Math.sqrt(1 + u * u + v * v);
      const sign = side & 1 ? -1 : 1;
      if (side < 2) each(row * many + k, sign * s, u * s, v * s);
      else if (side < 4) each(row * many + k, u * s, sign * s, v * s);
      else each(row * many + k, u * s, v * s, sign * s);
    }
    yield;
  }
}

/** A sheet yet to be filled, on a grid that may be coarser than the `finest` of its gas. */
export function sheetOf(many: number, finest: number): Omit<Sheet, "bounds"> {
  const parcels = many * many;
  return {
    across: many,
    down: many,
    stands: ((finest - 1) / (many - 1)) ** 2,
    rest: new Float32Array(parcels * 3),
    broad: new Float32Array(parcels * 3),
    fine: new Float32Array(parcels * 3),
    light: new Float32Array(parcels),
    hue: new Float32Array(parcels),
  };
}

/** Brings what lies on the coarser levels to rows `from` to `to` of the finest. */
export function settle({ width, levels }: Light, from: number, to: number) {
  const [{ wide, light }, ...coarser] = levels as [Level, ...Level[]];
  for (let y = from; y < to; y++) {
    const row = y * wide * KINDS;
    for (const { by, wide: across, light: coarse } of coarser) {
      const v = (y + 0.5) / by;
      const yi = v | 0;
      const fy = v - yi;
      const upper = yi * across * KINDS;
      const lower = upper + across * KINDS;
      for (let kind = 0; kind < KINDS; kind++) {
        let a = 0;
        let b = 0;
        for (let xi = -1; xi * by < width; xi++) {
          // Between two coarse columns there are `by` pixels.
          const next = (xi + 1) * KINDS + kind;
          a = b;
          b = (coarse[upper + next] as number) * (1 - fy) + (coarse[lower + next] as number) * fy;
          if (a + b < 1e-4 || xi < 0) continue;
          for (let p = 0; p < by; p++) {
            const x = xi * by + p;
            if (x >= width) break;
            const at = row + x * KINDS + kind;
            light[at] = (light[at] as number) + a + ((b - a) * (p + 0.5)) / by;
          }
        }
      }
    }
  }
}
