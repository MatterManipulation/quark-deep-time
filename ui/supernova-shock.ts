import { smooth } from "./scene-noise.ts";
import type { Steps } from "./steps.ts";
import { slope, turned3, turnedValue3 } from "./supernova-noise.ts";
import { BLUE, EMBER, GOLD, overBall, SEA, type Sheet, sheetOf } from "./supernova-sheet.ts";
import { boundsOf } from "./supernova-tiles.ts";

/** Every crumple of the front: how many to a radius, how steep, and how far it gathers the
 * gas along the front, which is where threads split and cross. */
const CRUMPLES = [
  { often: 1.4, steep: 0.4, gathers: 0 },
  { often: 2.9, steep: 0.38, gathers: 0.05 },
  { often: 6.1, steep: 0.36, gathers: 0.13 },
  { often: 12.7, steep: 0.25, gathers: 0.17 },
  { often: 26, steep: 0.13, gathers: 0.14 },
  { often: 53, steep: 0.06, gathers: 0.08 },
] as const;
/** The front, and the gas that has cooled behind it: how far
 * out each lies, how strongly it is gathered, how rough it is, and how bright. */
const SKINS = [
  { own: 1, gathered: 0.8, rough: 1, bright: 1 },
  { own: 0.9, gathered: 0.95, rough: 1.45, bright: 0.9 },
] as const;
export const SHOCK = 225;
/** How high its ripples are, in its radii. */
const RIPPLES = 0.028;

/** Its light by how far it has cooled: gold only in passing. */
const hueOf = (cooled: number) =>
  cooled > 0.02
    ? Math.max(EMBER, GOLD - 0.5 + (0.14 - cooled) / 0.12)
    : Math.min(BLUE, SEA - 0.5 + (0.02 - cooled) / 0.32);

/** The front of the blast, a skin round everything it has swept up, crumpled where it met
 * thicker gas, and behind it the gas as it cools. */
export function* shockInSteps(many: number): Steps<Sheet[]> {
  const sheets: Sheet[] = [];
  for (const [skin, { own, gathered, rough, bright }] of SKINS.entries())
    for (let side = 0; side < 6; side++) {
      const sheet = sheetOf(many, SHOCK);
      yield* overBall(side, many, (i, nx, ny, nz) => {
        const at = i * 3;
        let out = own;
        let [x, y, z] = [nx, ny, nz];
        for (const [k, { often, steep, gathers }] of CRUMPLES.entries()) {
          // The two skins share their large shape, and part in the small.
          const v = turned3(x * often, y * often, z * often, 40 + k + (skin && k > 1 ? 9 : 0));
          out += (v * steep * (k > 0 ? rough : 1)) / often;
          const [sx, sy, sz] = slope as unknown as [number, number, number];
          const up = sx * nx + sy * ny + sz * nz;
          const much = (gathers * gathered) / often;
          x += much * (sx - up * nx);
          y += much * (sy - up * ny);
          z += much * (sz - up * nz);
        }
        sheet.rest.set([x * out, y * out, z * out], at);
        // Two sets of ripples, a quarter apart: by turns they run along the skin.
        const [one, other] = [
          RIPPLES * turnedValue3(nx * 7, ny * 7, nz * 7, 58) +
            0.4 * RIPPLES * turnedValue3(nx * 19, ny * 19, nz * 19, 59),
          RIPPLES * turnedValue3(nx * 7, ny * 7, nz * 7, 60) +
            0.4 * RIPPLES * turnedValue3(nx * 19, ny * 19, nz * 19, 61),
        ];
        sheet.broad.set([nx * one, ny * one, nz * one], at);
        sheet.fine.set([nx * other, ny * other, nz * other], at);
        // It shines where it runs into thicker gas, and hardly between.
        const meets =
          turnedValue3(nx * 1.7, ny * 1.7, nz * 1.7, 62) +
          0.45 * turnedValue3(nx * 4.4, ny * 4.4, nz * 4.4, 63);
        // Along a thread its light comes and goes.
        const thick =
          turnedValue3(x * 9, y * 9, z * 9, 64) + 0.5 * turnedValue3(x * 23, y * 23, z * 23, 65);
        sheet.light[i] =
          bright * (0.06 + smooth(-0.16, 0.34, meets)) * (0.3 + 1.5 * smooth(-0.25, 0.5, thick));
        // Oxygen shines just behind the front, and hydrogen and sulphur once the gas has cooled:
        // how long ago that was differs from place to place.
        const cooled =
          turnedValue3(nx * 2.6, ny * 2.6, nz * 2.6, 66) +
          0.55 * turnedValue3(x * 8, y * 8, z * 8, 67) +
          (skin ? 0.16 : -0.1);
        sheet.hue[i] = hueOf(cooled);
      });
      sheets.push({ ...sheet, bounds: boundsOf(sheet) });
      yield;
    }
  return sheets;
}
