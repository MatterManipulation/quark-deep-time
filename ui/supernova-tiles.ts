import {
  FADED,
  type Lens,
  type Light,
  NEAREST,
  type Pose,
  type Sheet,
  TILE,
  tilesOf,
} from "./supernova-sheet.ts";

/** What is kept of each tile: the middle of its parcels at rest and of the two ways they are
 * carried, and how far from each of those any of them lies. */
const HAS = 12;

/** Finds the balls that a sheet's tiles lie in, however it stands. */
export function boundsOf(sheet: Omit<Sheet, "bounds">): Float32Array {
  const { across, down, rest, broad, fine } = sheet;
  const tiles = Math.ceil((across - 1) / TILE);
  const bounds = new Float32Array(tilesOf(sheet) * HAS);
  for (let tile = 0; tile * HAS < bounds.length; tile++) {
    const left = (tile % tiles) * TILE;
    const top = Math.floor(tile / tiles) * TILE;
    const right = Math.min(across - 1, left + TILE);
    const foot = Math.min(down - 1, top + TILE);
    bounds.set(ballOf(rest, across, left, top, right, foot), tile * HAS);
    bounds.set(ballOf(broad, across, left, top, right, foot), tile * HAS + 4);
    bounds.set(ballOf(fine, across, left, top, right, foot), tile * HAS + 8);
  }
  return bounds;
}

/** The middle of a tile's places, and how far from it any of them lies. */
function ballOf(
  of: Float32Array,
  across: number,
  left: number,
  top: number,
  right: number,
  foot: number,
): [x: number, y: number, z: number, reach: number] {
  let [x, y, z, most] = [0, 0, 0, 0];
  for (let row = top; row <= foot; row++)
    for (let k = left; k <= right; k++) {
      const at = (row * across + k) * 3;
      x += of[at] as number;
      y += of[at + 1] as number;
      z += of[at + 2] as number;
    }
  const many = (right - left + 1) * (foot - top + 1);
  x /= many;
  y /= many;
  z /= many;
  for (let row = top; row <= foot; row++)
    for (let k = left; k <= right; k++) {
      const at = (row * across + k) * 3;
      const aside = (of[at] as number) - x;
      const down = (of[at + 1] as number) - y;
      const near = (of[at + 2] as number) - z;
      most = Math.max(most, aside * aside + down * down + near * near);
    }
  // A little over, for what rounding takes.
  return [x, y, z, Math.sqrt(most) * 1.0001 + 1e-5];
}

/** The tiles of a sheet that may be seen: on the stage, before the ball, not too near the eye, and
 * where a flash is going by. */
export function seenTiles(
  { bounds }: Sheet,
  lens: Lens,
  { radius, broad, fine, ball, flash }: Omit<Pose, "stride">,
  { width, height }: Light,
): number[] {
  const [ct, st] = [Math.cos(lens.turn), Math.sin(lens.turn)];
  const [cl, sl] = [Math.cos(lens.tilt), Math.sin(lens.tilt)];
  const { far, x: middle, y: level } = lens;
  const seen: number[] = [];
  for (let at = 0; at < bounds.length; at += HAS) {
    const own = (k: number) =>
      (bounds[at + k] as number) +
      broad * (bounds[at + 4 + k] as number) +
      fine * (bounds[at + 8 + k] as number);
    const [x, y, z] = [own(0), own(1), own(2)];
    const reach =
      radius *
      ((bounds[at + 3] as number) +
        Math.abs(broad) * (bounds[at + 7] as number) +
        Math.abs(fine) * (bounds[at + 11] as number));
    const aside = (x * ct + z * st) * radius;
    const deep = z * ct - x * st;
    const near = (deep * cl + y * sl) * radius;
    const down = (y * cl - deep * sl) * radius;
    // Behind the ball.
    if (near + reach < 0 && Math.hypot(aside, down) + reach < ball) continue;
    // Between the eye and where gas is first seen.
    const farthest = far - near + reach;
    if (farthest * FADED < far) continue;
    // How much larger its farthest and its nearest gas is seen.
    const least = far / farthest;
    const most = far / Math.max(far * NEAREST, far - near - reach);
    const out = (by: number) => by * (by > 0 ? most : least);
    if (middle + out(aside + reach) <= 0 || middle - out(reach - aside) >= width) continue;
    if (level + out(down + reach) <= 0 || level - out(reach - down) >= height) continue;
    if (flash) {
      const ago = flash.gone - Math.hypot(aside, near, down) + near;
      if (ago + 2 * reach <= 0 || ago - 2 * reach >= flash.lasts) continue;
    }
    seen.push(at / HAS);
  }
  return seen;
}
