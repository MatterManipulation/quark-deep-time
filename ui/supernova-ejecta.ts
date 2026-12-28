import { smooth } from "./scene-noise.ts";
import type { Steps } from "./steps.ts";
import { slope, turned3, value3 } from "./supernova-noise.ts";
import { EMBER, GOLD, overBall, SEA, type Sheet, sheetOf } from "./supernova-sheet.ts";
import { boundsOf } from "./supernova-tiles.ts";

/** What the star was made of, blown apart: shells within shells, from its heart outward. */
const SHELLS = [0.7, 0.78, 0.85, 0.92] as const;
/** Parcels along each edge of a shell's six sides. */
export const EJECTA = 169;
interface Flow {
  /** How many of its eddies there are to a radius. */
  often: number;
  /** How far it carries the gas, as a share of its own size. */
  strength: number;
}
/** The flows that gather the gas into a web. The broad ones take longer to do it. */
const BROAD: readonly Flow[] = [
  { often: 2.4, strength: 0.21 },
  { often: 4.9, strength: 0.2 },
  { often: 9.7, strength: 0.19 },
];
const FINE: readonly Flow[] = [
  { often: 19, strength: 0.2 },
  { often: 37, strength: 0.2 },
];
/** How much of a flow runs outward, where the blast has stretched it thin. */
const OUTWARD = 0.5;
/** How far the thickest gas, which slows least, runs ahead in fingers. */
const FINGERS = 0.25;

/** Its light by its element: iron's, then sulphur's, then oxygen's. */
const hueOf = (element: number) =>
  Math.min(SEA, Math.max(EMBER, GOLD - 0.5 + (0.16 - element) / 0.28));

/** The gas of the star itself, as it flies apart. Each sheet starts smooth, and `broad` and
 * `fine` say where the flows gather it: into filaments, and into knots where those meet. */
export function* ejectaInSteps(many: number): Steps<Sheet[]> {
  const sheets: Sheet[] = [];
  for (const [shell, own] of SHELLS.entries())
    for (let side = 0; side < 6; side++) {
      const sheet = sheetOf(many, EJECTA);
      yield* overBall(side, many, (i, nx, ny, nz) => {
        const at = i * 3;
        // No star blows up evenly.
        const lobes =
          1 +
          0.34 * value3(nx * 1.25 + 5, ny * 1.25, nz * 1.25, 1) +
          0.3 * value3(nx * 2.7 + 5, ny * 2.7, nz * 2.7, 2);
        const out = (own + 0.16 * value3(nx * 3.1, ny * 3.1, nz * 3.1, 40 + shell)) * lobes;
        let x = nx * out;
        let y = ny * out;
        let z = nz * out;
        let crowd = 0;
        /** Carries the gas along a flow, and keeps how far in `into`. */
        const flow = (flows: readonly Flow[], seed: number, into: Float32Array) => {
          const [fromX, fromY, fromZ] = [x, y, z];
          for (let k = 0; k < flows.length; k++) {
            const { often, strength } = flows[k] as Flow;
            crowd += turned3(x * often, y * often, z * often, seed + k);
            const [sx, sy, sz] = slope as unknown as [number, number, number];
            const up = (1 - OUTWARD) * (sx * nx + sy * ny + sz * nz);
            const much = strength / often;
            x += much * (sx - up * nx);
            y += much * (sy - up * ny);
            z += much * (sz - up * nz);
          }
          into[at] = x - fromX;
          into[at + 1] = y - fromY;
          into[at + 2] = z - fromZ;
        };
        sheet.rest.set([x, y, z], at);
        flow(BROAD, 10, sheet.broad);
        flow(FINE, 14, sheet.fine);
        const spikes = 42 / Math.sqrt(x * x + y * y + z * z);
        const spike = Math.max(0, value3(x * spikes, y * spikes, z * spikes, 21) + 0.1);
        const long = FINGERS * Math.max(0, crowd + 0.1) * spike;
        sheet.fine[at] = (sheet.fine[at] as number) + nx * long;
        sheet.fine[at + 1] = (sheet.fine[at + 1] as number) + ny * long;
        sheet.fine[at + 2] = (sheet.fine[at + 2] as number) + nz * long;
        // It shines where it runs into what lies outside, and most in its knots.
        const region = value3(nx * 2.1 + 9.3, ny * 2.1 + 0.2, nz * 2.1 + 0.4, 30);
        const knots = value3(x * 13, y * 13, z * 13, 20);
        sheet.light[i] =
          (0.03 + smooth(-0.14, 0.42, region)) * (0.18 + 1.9 * smooth(-0.08, 0.5, knots));
        // Sulphur, iron and oxygen came from different depths, and parts of each overtook others.
        const element =
          1.6 * value3(nx * 1.6 + 0.3, ny * 1.6 + 4.2, nz * 1.6 + 0.4, 31) +
          0.7 * value3(x * 5 + 0.4, y * 5 + 0.3, z * 5, 32) +
          (shell - 1.5) * 0.12;
        sheet.hue[i] = hueOf(element);
      });
      sheets.push({ ...sheet, bounds: boundsOf(sheet) });
      yield;
    }
  return sheets;
}
