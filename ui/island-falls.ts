import { pixelArt } from "@matter/ui";
import { CELL, FINE, MIDDLE, STEP } from "./island-land.ts";
import { read } from "./island-reef.ts";
import type { Living, Sea } from "./island-sea.ts";
import { grain } from "./island-view.ts";
import { smooth } from "./scene-noise.ts";

const { hash } = pixelArt;
const lerp = (from: number, to: number, by: number) => from + (to - from) * by;

/** How much water each fall carries, the great one first: the others are there to be found. */
const FULL = [1, 0.5, 0.42, 0.34] as const;

/** Where a fall shows on the stage at each row down from its lip. */
interface Row {
  x: number;
  y: number;
  z: number;
  /** How sheer it drops there, and how deep in its gully, 0–1. */
  sheer: number;
  deep: number;
}

/** Follows a fall down the stage: it drops straight from ledge to ledge, and moves along its
 * gully between them. */
function rowsOf(way: readonly number[], n: number, sea: Sea, fine: Float32Array): Row[] {
  const { eye, place } = sea;
  const { focal, horizon, ahead, up } = eye;
  const points = way.map((_, step) => {
    // Water runs smoother than the cells of the map it is found on.
    const about = way.slice(Math.max(0, step - 2), step + 3);
    const mean = (of: (at: number) => number) =>
      about.reduce((sum, at) => sum + of(at), 0) / about.length;
    const k = (mean((at) => at % FINE) - 0.5) / 2;
    const z = place.back + ((mean((at) => (at / FINE) | 0) - 0.5) / 2 - MIDDLE) * CELL;
    return {
      x: ahead + (((k - MIDDLE) * CELL + place.aside) / z) * focal,
      y: horizon + ((up - mean((at) => fine[at] as number)) / z) * focal,
      z,
      // The land wears on, and here and there leaves the way it once ran high and dry.
      deep: mean((at) => {
        const beside = ((fine[at - 5] as number) + (fine[at + 5] as number)) / 2;
        return smooth(-0.01, 0.025, beside - (fine[at] as number));
      }),
    };
  });
  const rows: Row[] = [];
  for (const [step, b] of points.entries()) {
    const a = points[step - 1];
    if (!a) continue;
    for (let y = rows.at(-1)?.y ?? Math.round(a.y) - 1; y + 1 <= b.y; ) {
      y++;
      const by = Math.min(1, Math.max(0, (y - a.y) / Math.max(1e-3, b.y - a.y)));
      const sheer = smooth(0.8, 2.4, ((b.y - a.y) / focal) * (b.z / STEP));
      rows.push({
        x: lerp(a.x, b.x, by),
        y,
        z: lerp(a.z, b.z, by),
        sheer,
        deep: lerp(a.deep, b.deep, by),
      });
    }
  }
  const tall = focal / place.back;
  let ledge = 0;
  let next = 0;
  return rows.map((row, at) => {
    if (at >= next) {
      ledge = at;
      next = at + Math.max(3, Math.round(tall * (0.05 + 0.13 * hash(at, n + 7))));
    }
    const held = ((rows[ledge] as Row).x - row.x) * smooth(next, next - 2, at);
    return { ...row, x: row.x + Math.max(-2, Math.min(2, held)) };
  });
}

/** Lets the falls run down the wall of the amphitheatre once it is green: each a thread at
 * its lip that widens, parts into strands, goes behind ribs and trees, and is spray before
 * it is down. */
export function paintFalls(
  rgb: Float32Array,
  sea: Sea,
  fine: Float32Array,
  sunlit: Float32Array,
  { glint }: Living,
) {
  const { eye, seen, land, place, reefAge, lights, light } = sea;
  const { width, height, focal } = eye;
  const flows = smooth(9.2, 10.6, reefAge) * (1 - smooth(13.4, 14.6, reefAge));
  if (flows <= 0) return;
  const { beam, shed } = light;
  const { foam } = lights.kinds;
  const scale = focal / place.back;
  const lay = (at: number, hue: readonly number[], share: number) => {
    for (let c = 0; c < 3; c++)
      rgb[at * 3 + c] = lerp(rgb[at * 3 + c] as number, hue[c] as number, share);
  };
  for (const [n, way] of land.falls.entries()) {
    const full = FULL[n] as number;
    const rows = rowsOf(way, n, sea, fine);
    let shown: Row | undefined;
    for (const [step, { x: middle, y, z, sheer, deep }] of rows.entries()) {
      if (y < 0 || y >= height) continue;
      const down = step / rows.length;
      // Trees lean over it where the ground is less steep.
      const open = smooth(0.64, 0.44, grain(y * 0.24 + n * 31, n * 13 + 5) - 0.12 * sheer);
      // Where it slides aside over the rock it is thin, and white only where it drops.
      const slant = Math.abs((rows[step + 3]?.x ?? middle) - (rows[step - 3]?.x ?? middle)) / 6;
      const share =
        flows *
        deep *
        (1 - 0.6 * smooth(0.3, 0.8, slant)) *
        lerp(0.6, 0.9, full) *
        open *
        (1 - 0.8 * smooth(0.6, 1, down));
      const wide = scale * full * lerp(0.007, 0.05, down ** 1.3);
      const strands = [0, 1, 2].map((strand) => ({
        // They part a little way down, and wander over the rock.
        x:
          middle +
          (strand ? (strand === 1 ? 1.1 : -1.5) * wide : 0) +
          (grain(y * 0.11, n * 19 + strand * 41) - 0.5) * (0.6 + wide * 2.6),
        half: Math.max(
          0.2,
          wide * (strand ? 0.12 : 0.36) * (0.6 + 0.8 * grain(y * 0.3, strand * 9 + n)),
        ),
        strong: strand
          ? smooth(0.22, 0.45, down) *
            0.75 *
            smooth(0.36, 0.56, grain(y * 0.13, n * 7 + strand * 23))
          : 1,
      }));
      const reach = Math.ceil(wide * 2.6 + 1);
      for (let x = Math.round(middle) - reach; x <= middle + reach; x++) {
        if (x < 0 || x >= width) continue;
        const at = y * width + x;
        const far = seen.far[at] as number;
        if (far <= 0 || far < z - 0.05 || far > z + 0.07) continue;
        const cover = strands.reduce(
          (most, { x: at, half, strong }) =>
            Math.max(most, strong * Math.min(1, Math.max(0, half + 0.6 - Math.abs(x - at)))),
          0,
        );
        const torn = lerp(
          1,
          smooth(0.25, 0.65, grain(x * 1.9 + n * 9, y * 0.7)),
          0.35 + 0.5 * down,
        );
        const off = (x - middle) / (wide * 1.1 + 0.5);
        const veil = 0.24 * smooth(0.1, 0.7, down) * Math.exp(-off * off);
        const by = share * Math.max(cover * torn, veil * (0.4 + torn));
        if (by < 0.03) continue;
        const sun = read(sunlit, seen.k[at] as number, seen.j[at] as number);
        const lit = [0, 1, 2].map(
          (c) =>
            (foam[c] as number) *
            ((beam[c] as number) * (0.3 + 0.6 * sun) + (shed[c] as number) * 1.35),
        );
        lay(at, lit, by);
        shown = rows[step];
        if (by < 0.3) continue;
        glint.at.push(at);
        glint.turn.push(n * 0.37 + x * 0.21 - y * 0.045);
        glint.most.push(0.35 * by);
        glint.light.push(...lit.map((value) => value * 1.2));
      }
    }
    if (!shown) continue;
    // Mist drifts from its foot up the wall and down the wind, in the shade of the rock.
    const shade = [0, 1, 2].map(
      (c) => (foam[c] as number) * ((beam[c] as number) * 0.12 + (shed[c] as number) * 1.15),
    );
    const size = scale * lerp(0.1, 0.2, full);
    for (let y = Math.floor(shown.y - size * 3); y < Math.min(height, shown.y + size); y++)
      for (let x = Math.floor(shown.x - size * 3); x < shown.x + size * 2; x++) {
        if (x < 0 || x >= width || y < 0) continue;
        const at = y * width + x;
        if ((seen.far[at] as number) < shown.z - 0.35) continue;
        const rise = (shown.y - y) / size;
        const aside = (x - shown.x) / size + Math.max(0, rise) * 0.35;
        const off = aside ** 2 * 0.9 + rise ** 2 * (rise > 0 ? 0.35 : 3);
        const rags = grain((x / size) * 3 + n * 30, (y / size) * 3 + reefAge * 60);
        const by = 0.42 * flows * full ** 0.7 * Math.exp(-off * 1.5) * smooth(0.15, 0.8, rags);
        if (by > 0.01) lay(at, shade, by);
      }
  }
}
