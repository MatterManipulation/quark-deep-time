import { pixelArt } from "@matter/ui";
import { CELL, CELLS, type Land, MIDDLE } from "./island-land.ts";
import type { Sea } from "./island-sea.ts";
import { grain } from "./island-view.ts";
import { smooth } from "./scene-noise.ts";

const { hash } = pixelArt;
const lerp = (from: number, to: number, by: number) => from + (to - from) * by;

/** How the reef and its islets stand at `age`, 0–1 each: `made` as the coral reaches the
 * surface, `isles` as storms heap its sand up. */
export const reefAt = (age: number) => ({
  made: smooth(11.2, 15, age),
  isles: smooth(16.2, 19.5, age),
});

/** What lies at each place of the sea by the reef. */
export interface Bed {
  /** Kilometres under the surface. */
  deep: number;
  /** Kilometres out from the reef's edge, below 0 in the lagoon. */
  line: number;
  /** How much living coral covers it, and how much surf can break on it, 0–1. */
  coral: number;
  surf: number;
  /** Over 0 on an islet: how far in from its beach. */
  isle: number;
}
export const bed: Bed = { deep: 2, line: 9, coral: 0, surf: 0, isle: -1 };

/** A map's value between its cells. */
export const read = (map: Float32Array, k: number, j: number) => {
  const ki = k | 0;
  const ji = j | 0;
  const i = ji * CELLS + ki;
  const fk = k - ki;
  const near = (map[i] as number) + ((map[i + 1] as number) - (map[i] as number)) * fk;
  const far =
    (map[i + CELLS] as number) + ((map[i + CELLS + 1] as number) - (map[i + CELLS] as number)) * fk;
  return near + (far - near) * (j - ji);
};
export const inside = (k: number, j: number) => k >= 2 && j >= 2 && k < CELLS - 3 && j < CELLS - 3;

/** How deep in a head of coral a place is, 0–1: round knolls of every size, strewn about. */
function headAt(x: number, y: number, share: number): number {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  let most = 0;
  for (let b = -1; b <= 1; b++)
    for (let a = -1; a <= 1; a++) {
      const chance = hash(i + a, j + b);
      if (chance > share) continue;
      const size = 0.16 + 0.46 * (chance / share) ** 3;
      const dx = x - i - a - 0.2 - 0.6 * hash(i + a + 71, j + b);
      const dy = y - j - b - 0.2 - 0.6 * hash(i + a, j + b + 53);
      most = Math.max(most, 1 - Math.hypot(dx, dy) / size);
    }
  return smooth(0, 0.8, most);
}

/** Reads the reef at map place (`k`, `j`) into the one record. */
export function bedAt(
  { shore, passes }: Land,
  { made, isles }: ReturnType<typeof reefAt>,
  k: number,
  j: number,
) {
  bed.deep = 2;
  bed.line = 9;
  bed.coral = bed.surf = 0;
  bed.isle = -1;
  if (made <= 0 || !inside(k, j)) return;
  const out = read(shore, k, j);
  if (out > 2.2) return;
  const bends = grain(k * 0.14, j * 0.14) - 0.5;
  const ragged = grain(k * 0.8, j * 0.8) - 0.5;
  const winds = grain(k * 0.31 + 33, j * 0.36 + 71) - 0.5;
  const fine = grain(k * 2.9 + 11, j * 2.9) - 0.5;
  const line = out - 0.42 - 0.75 * bends - 0.16 * ragged;
  bed.line = line;
  const pass = read(passes, k, j);
  let floor: number;
  if (line > 0) {
    // Outside, spurs of coral with sandy grooves between, then the drop.
    const spur = line < 0.3 ? fine * 0.03 * smooth(0.3, 0, line) : 0;
    floor = 0.003 + line * lerp(0.1, 0.6, smooth(0.05, 0.4, line)) + spur;
    bed.coral = made * (1 - pass) * smooth(0.14, 0, line) * (0.55 + fine);
  } else {
    const inward = -line;
    // A brown flat of coral by the edge, a white apron of sand washed in over it, and a clean
    // drop into the blue, with bars and shoals that never let go of the light.
    const drop = smooth(
      0,
      0.22,
      inward - 0.5 - bends * 1.3 - winds * 1.3 - ragged * 0.6 - fine * 0.12,
    );
    const bars = 1 - Math.abs(grain(k * 0.26 + 9, j * 0.26 + 50) * 2 - 1);
    const shoal = smooth(0.8, 0.97, bars + ragged * 0.22 + fine * 0.06);
    const holes = smooth(
      0.34,
      0.56,
      grain(k * 0.17 + 120, j * 0.17 + 7) + ragged * 0.3 + fine * 0.08,
    );
    floor =
      0.0011 +
      0.0035 * smooth(0.16, 0.6, inward + fine * 0.2) +
      drop * lerp(0.011, 0.04, holes) * (1 - shoal * 0.94);
    const flat =
      smooth(0.26, 0.1, inward + ragged * 0.3 + fine * 0.3) * (0.7 + 0.6 * smooth(-0.1, 0.1, fine));
    const strewn = grain(k * 0.33 + 70, j * 0.33 + 31);
    // Heads of coral stand together in gardens, with clean sand between.
    const heads =
      floor < 0.02
        ? headAt(
            k * 0.34 + ragged * 1.4,
            j * 0.34 + fine * 0.7,
            0.62 * smooth(0.55, 0.72, strewn),
          ) *
          smooth(0.12, 0.3, inward) *
          0.75
        : 0;
    bed.coral = made * (1 - pass) * Math.max(flat * (0.72 + fine * 0.9), heads);
    floor = lerp(floor, Math.min(floor, 0.0025), heads);
  }
  bed.deep = floor + pass * 0.045 * smooth(-1.4, -0.1, line) + (1 - made) * 0.22;
  // Breakers stand off the edge in ranks, and what they throw runs in over the flat.
  const torn = fine + 0.5 * ragged;
  bed.surf =
    made *
    (1 - pass) *
    Math.max(
      smooth(0.07, 0.02, Math.abs(line - 0.05 - torn * 0.05)),
      smooth(0.04, 0.01, Math.abs(line - 0.16 - torn * 0.09)) * 0.8,
      smooth(-0.16, 0.02, line) * smooth(0.06, 0, line) * smooth(-0.12, 0.2, torn) * 0.7,
    );
  if (isles > 0 && line < -0.03 && line > -0.62) {
    // The swell heaps rubble and sand up here and there along the flat, never in a pass.
    const along = grain(k * 0.11 + 60, j * 0.11 + 21) + (grain(k * 0.5, j * 0.5 + 9) - 0.5) * 0.3;
    const wide = smooth(0.03, 0.2, -line) * smooth(0.62, 0.34, -line);
    bed.isle = (along - lerp(0.76, 0.52, isles)) * 4 + wide - 1 - pass * 2 + ragged * 0.4;
  }
}

/** Where palms may stand on the reef's flat, by the map, far ones first: they keep their places
 * as the eye passes. */
const palmsOf = (() => {
  let last: { land: Land; palms: readonly (readonly [number, number])[] } | undefined;
  return (land: Land) => {
    if (last?.land === land) return last.palms;
    const palms: [number, number][] = [];
    for (let j = CELLS - 4; j > 2; j--)
      for (let k = 3; k < CELLS - 3; k++) {
        if (hash(k + 13, j + 5) > 0.5) continue;
        const out = land.shore[j * CELLS + k] as number;
        if (out > -0.8 && out < 1.3) palms.push([k + hash(k, j + 31), j + hash(k + 57, j)]);
      }
    last = { land, palms };
    return palms;
  };
})();

/** Raises the trees of the islets in rows `from` to `to` off their sand: a low thicket of
 * crowns, and here and there a palm standing over it. */
export function raisePalms(rgb: Float32Array, from: number, to: number, sea: Sea) {
  const { eye, seen, land, reefPlace, reefAge, lights, light } = sea;
  const { width, focal, horizon, ahead, up } = eye;
  const reef = reefAt(reefAge);
  if (reef.isles <= 0) return;
  const { forest, crowns } = lights.kinds;
  const { beam, shed } = light;
  const leaf = (x: number, y: number, bright: number) => {
    const at = (y * width + x) * 3;
    if (x < 0 || x >= width || y < 0) return;
    for (let c = 0; c < 3; c++)
      rgb[at + c] =
        lerp(forest[c] as number, crowns[c] as number, bright) *
        ((beam[c] as number) * bright * 1.2 + (shed[c] as number) * (0.4 + 0.4 * bright));
  };
  const first = Math.max(from, horizon + 4);
  const standing = new Map<number, (readonly [number, number])[]>();
  for (const palm of palmsOf(land)) {
    const z = (palm[1] - MIDDLE) * CELL + reefPlace.back;
    const y = z > 0 ? Math.floor(horizon + (focal * up) / z) : -1;
    if (y < first || y >= to) continue;
    const row = standing.get(y);
    if (row) row.push(palm);
    else standing.set(y, [palm]);
  }
  for (let y = first; y < to; y++) {
    const z = (focal * up) / (y + 0.5 - horizon);
    const rj = (z - reefPlace.back) / CELL + MIDDLE;
    if (rj < 2 || rj > CELLS - 3) continue;
    const tall = (focal * 0.04) / z;
    for (let x = 0; x < width; x++) {
      const at = y * width + x;
      if ((seen.far[at] as number) > 0) continue;
      const rk = (((x + 0.5 - ahead) / focal) * z - reefPlace.aside) / CELL + MIDDLE;
      bedAt(land, reef, rk, rj);
      const edge = smooth(0.16, 0.5, bed.isle);
      if (edge <= 0) continue;
      const crown = grain(rk * 2.6, rj * 2.6) * 0.65 + grain(rk * 6.5 + 40, rj * 6.5) * 0.35;
      const rise = Math.round(tall * edge * (0.35 + 1.1 * crown));
      for (let n = 0; n <= rise; n++) {
        // Crowns stand close over each other, each with its own light top and dark foot.
        const tops =
          grain(rk * 3.4 + 20, rj * 1.3 - n * 0.3) * 0.5 +
          grain(rk * 9.3, rj * 3.1 - n * 0.9) * 0.55;
        leaf(x, y - n, smooth(0.34, 0.74, tops) * smooth(-3, rise, n));
      }
    }
    if (tall < 1.6) continue;
    for (const [k, j] of standing.get(y) ?? []) {
      const x = Math.round((((k - MIDDLE) * CELL + reefPlace.aside) * focal) / z + ahead);
      if (x < 0 || x >= width || (seen.far[y * width + x] as number) > 0) continue;
      bedAt(land, reef, k, j);
      if (bed.isle < 0.2) continue;
      const high = Math.round(tall * (0.8 + 0.6 * hash(k | 0, (j | 0) + 9)));
      const leans = (hash((k | 0) + 3, j | 0) - 0.35) * 0.4;
      const reach = Math.max(1, Math.round(tall * 0.34));
      for (let n = 0; n < high; n++) leaf(x + Math.round(leans * n * (n / high)), y - n, 0.12);
      const [cx, cy] = [x + Math.round(leans * high), y - high];
      // Its fronds arch over and hang, brightest where they turn up to the light.
      for (let d = -reach; d <= reach; d++) {
        const droop = Math.round((d / reach) ** 2 * reach * 0.7);
        leaf(cx + d, cy + droop, 0.75 - 0.45 * Math.abs(d / reach));
        if (reach > 2 && d % 2) leaf(cx + d, cy + droop + 1, 0.2);
      }
    }
  }
}
