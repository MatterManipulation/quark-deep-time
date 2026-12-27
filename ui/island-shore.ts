import { pixelArt } from "@matter/ui";
import { CELL, MIDDLE } from "./island-land.ts";
import { reefAt } from "./island-reef.ts";
import type { Living, Sea } from "./island-sea.ts";
import { grain } from "./island-view.ts";
import { smooth } from "./scene-noise.ts";

const { hash } = pixelArt;
const lerp = (from: number, to: number, by: number) => from + (to - from) * by;

/** Where the one long beach lies from the island's middle, in kilometres, and how far it
 * reaches. */
const BAY = { x: -2.5, z: -4.6, wide: 0.75, deep: 2.4 } as const;
/** How far in the bay a place is, 0–1: there the shore is low and sand comes to rest. */
export const beachAt = (x: number, z: number) =>
  smooth(1, 0.55, Math.hypot((x - BAY.x) / BAY.wide, (z - BAY.z) / BAY.deep));

/** How exposed the coast is about a place on the fine map, 0–1. */
const exposed = (k: number, j: number) => {
  const open = smooth(0.36, 0.6, grain(k * 0.17 + 11, j * 0.17 + 5));
  return open > 0 ? open * (1 - beachAt((k / 2 - MIDDLE) * CELL, (j / 2 - MIDDLE) * CELL)) : 0;
};

/** How much higher the land stands for being cut off in a cliff, at a place on the fine map
 * that lies `high` over the sea. */
export const cliffAt = (k: number, j: number, high: number) =>
  0.13 *
  exposed(k, j) *
  smooth(0.1, 0.75, grain(k * 0.55, j * 0.55 + 90)) *
  smooth(0, 0.014, high) *
  smooth(0.4, 0.04, high);

/** How high a rock stands out of the shallows at a place on the fine map, or below 0. */
const APART = 13;
export function rockAt(k: number, j: number): number {
  const [a, b] = [Math.floor(k / APART), Math.floor(j / APART)];
  const chance = hash(a + 17, b);
  if (chance > 0.65 || chance > 0.65 * exposed(k, j)) return -1;
  const size = 1.4 + 4 * hash(a, b + 91) ** 2;
  const x = k - (a + 0.3 + 0.4 * hash(a + 5, b + 3)) * APART;
  const y = j - (b + 0.3 + 0.4 * hash(a + 8, b + 6)) * APART;
  const off = Math.hypot(x, y) / size;
  return off >= 1 ? -1 : (0.02 + 0.075 * hash(a + 2, b + 44) ** 2) * (1 - off ** 3);
}

/** Breaks the swell along the shore, before there is a reef to break it: white water
 * thrown up the rocks and drawn back off them, spray in the air over it, and on the beach
 * thin lines of foam running in. */
export function breakShore(rgb: Float32Array, sea: Sea, { surf }: Living) {
  const { eye, seen, place, age, lights, light, shadow } = sea;
  const { width, height, focal, horizon, ahead, up } = eye;
  const open = 1 - 0.92 * reefAt(age).made;
  if (open < 0.2) return;
  const { beam, shed, day, night } = light;
  const { foam, glow } = lights.kinds;
  // Plankton lights where the water is stirred, once the lava is out and it is dark enough.
  const alive = 0.75 * night * smooth(5.6, 7.2, age);
  // How much is thrown up at each column of the stage, where, and how large it is there.
  const thrown = new Float32Array(width);
  const feet = new Float32Array(width);
  const sizes = new Float32Array(width);
  const isShore = (x: number, y: number) =>
    (seen.far[y * width + x] as number) <= 0 && (seen.far[(y - 1) * width + x] as number) > 0;
  for (let x = 0; x < width; x++)
    for (let y = height - 2; y > horizon && !feet[x]; y--) if (isShore(x, y)) feet[x] = y;
  // White water thins out toward the end of a headland, where the shore steps back.
  const ends = feet.map((foot, x) => {
    let near = 1;
    for (let n = 1; n < 6; n++)
      for (const other of [feet[x - n], feet[x + n]])
        if (other !== undefined && Math.abs(other - foot) > 1 + n * 0.5)
          near = Math.min(near, n / 6);
    return near;
  });
  for (let x = 0; x < width; x++)
    for (let y = height - 2; y > horizon; y--) {
      const at = y * width + x;
      if (!isShore(x, y)) continue;
      const far = seen.far[at - width] as number;
      const z = (focal * up) / (y + 0.5 - horizon);
      if (Math.abs(far - z) > 1) continue;
      const scale = focal / z;
      const wx = ((x + 0.5 - ahead) / focal) * z - place.aside;
      const wz = z - place.back;
      const bay = beachAt(wx, wz);
      // Along the coast, and not by depth: that jumps far with each row.
      const k = (((x + 0.5 - ahead) / focal) * (place.back - 5) - place.aside) / CELL;
      // It comes in gusts of all sizes: a whole headland takes it, and each rock its own.
      const strong =
        open *
        smooth(0.36, 0.76, grain(k * 0.55 + 7, 3) * 0.6 + grain(k * 3.1, 60) * 0.5) *
        lerp(0.45, 1, day) *
        (ends[x] as number) *
        lerp(1, 0.35, bay);
      const sunny = shadow(wx + place.aside, z);
      const lit = [0, 1, 2].map((c) =>
        lerp(
          (foam[c] as number) *
            ((beam[c] as number) * (0.35 + 0.85 * sunny) + (shed[c] as number) * 1.1),
          glow[c] as number,
          alive,
        ),
      ) as [number, number, number];
      // Each wave goes up in a few fans, some high, most low.
      const fan = smooth(0.42, 0.8, grain(k * 2.6 + 50, 31) * 0.7 + grain(k * 9, 77) * 0.4);
      const rise = scale * 0.085 * strong * fan;
      const run = Math.max(1, scale * 0.036 * (strong + bay * 0.8));
      const turn = grain(k * 0.4 + 90, 3) * 6;
      const lay = (row: number, most: number, later: number) => {
        const to = row * width + x;
        if (row < 0 || row >= height || most < 0.08) return;
        // Some of it is always white.
        for (let c = 0; c < 3; c++)
          rgb[to * 3 + c] = lerp(rgb[to * 3 + c] as number, lit[c] as number, most * 0.4);
        surf.at.push(to);
        surf.turn.push(turn - later);
        surf.most.push(most);
        surf.light.push(...lit);
      };
      for (let n = 0; n < run; n++) {
        const lace = smooth(0.38, 0.6, grain(k * 6, (y + n) * 5.3));
        if ((seen.far[at + n * width] as number) > 0) break;
        lay(
          y + n,
          Math.min(1, strong * 1.2 + bay * 0.6) * (n ? lace * 0.85 : 0.5 + 0.5 * lace),
          -n * 0.05,
        );
      }
      for (let n = 1; n <= rise; n++)
        lay(y - n, Math.min(1, strong * 1.2) * (1 - (0.6 * n) / (rise + 1)), n * 0.03);
      thrown[x] = Math.max(thrown[x] as number, strong);
      sizes[x] = scale;
    }
  // Spray hangs along the coast, drifts together and takes the light.
  if (day <= 0) return;
  const REACH = 9;
  for (let x = 0; x < width; x++) {
    let [mist, foot, size, weight] = [0, 0, 0, 0];
    for (let n = Math.max(0, x - REACH); n <= Math.min(width - 1, x + REACH); n++) {
      if (!feet[n]) continue;
      const share = 1 - Math.abs(n - x) / (REACH + 1);
      mist += (thrown[n] as number) ** 1.5 * share;
      foot += (feet[n] as number) * share;
      size += (sizes[n] as number) * share;
      weight += share;
    }
    if (weight < 1) continue;
    [mist, foot, size] = [mist / weight, foot / weight, size / weight];
    const tall = size * 0.24;
    for (let y = Math.max(0, Math.floor(foot - tall)); y < foot; y++) {
      const at = (y * width + x) * 3;
      if ((seen.far[y * width + x] as number) <= 0) continue;
      const high = Math.min(1, (foot - y) / tall);
      const share =
        0.62 * day * mist * (1 - high) ** 1.5 * smooth(0.2, 0.75, grain(x * 0.5, y * 0.8 + 30));
      for (let c = 0; c < 3; c++)
        rgb[at + c] = lerp(
          rgb[at + c] as number,
          (foam[c] as number) * ((beam[c] as number) * 0.7 + (shed[c] as number)),
          share,
        );
    }
  }
}
