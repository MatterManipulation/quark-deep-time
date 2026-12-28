/** The greatest birth of the day in the star nursery: a knot of dust that gathers all
 * afternoon, glows through its seams, and tears open, so that its star's light runs out
 * along the folds of the gas. */
import { pixelArt } from "@matter/ui";
import type { Form, Newborn } from "./nursery-form.ts";
import { billows, eddies, heaps, type Steps } from "./nursery-gas.ts";
import { paced, swell } from "./nursery-glimmer.ts";
import { smooth } from "./scene-noise.ts";

const { hash } = pixelArt;

/** Ticks to a second, and to an hour. */
const SECOND = 8;
export const HOUR = 3600 * SECOND;
/** How many ticks it takes, from the first seam that opens until the light is everywhere. */
export const BIRTH = 180 * SECOND;
/** How long the knot takes to tear to nothing. */
const TORN = 75 * SECOND;
/** The hours before it when the dust begins to gather, and when it begins to glow. */
const GATHERS = 4;
export const KINDLES = 1.6;
/** How strongly the star warms what is round it, by hours to its birth, 0–1. */
export const kindled = (age: number) => smooth(-KINDLES, -0.05, age) ** 0.7;

/** How long the light takes to come up at a place it has got to, in ticks. */
const EASES = 20 * SECOND;
/** When it leaves the knot, and how much later it gets to the farthest place. */
const [LEAVES, RUNS] = [14 * SECOND, 100 * SECOND];
/** How much of the light there is at a place so many ticks after it got there. */
const ARRIVES = Float32Array.from({ length: EASES + 1 }, (_, t) => smooth(0, EASES, t));
export const arrived = (since: number) =>
  since <= 0 ? 0 : since >= EASES ? 1 : (ARRIVES[since] as number);
/** A fold is brightest as the light first runs along it. */
const CREST = Float32Array.from(
  { length: 60 * SECOND },
  (_, t) => smooth(0, 9 * SECOND, t) * smooth(60 * SECOND, 12 * SECOND, t),
);
export const crest = (since: number) => (since <= 0 ? 0 : (CREST[since] ?? 0));
/** How the star itself flashes as it breaks through, by ticks since the first seam opened. */
export const flash = (since: number) =>
  since <= 0
    ? 0
    : smooth(14 * SECOND, 42 * SECOND, since) *
      Math.exp(-Math.max(0, since - 42 * SECOND) / (45 * SECOND));
/** How much of the star there is to see by then. */
export const risen = (since: number) => smooth(10 * SECOND, 45 * SECOND, since);

/** How many ticks after the first seam opens the light gets to each pixel. It runs fast along
 * the bright folds of the gas and slowly between them, so it goes out in streams. */
export function* makeRuns(
  { unit, dust, near, far }: Form,
  { x: sx, y: sy }: Newborn,
  width: number,
  height: number,
): Steps<Uint16Array> {
  const size = Math.max(2, Math.round(3 * unit));
  const [wide, high] = [Math.ceil(width / size) + 1, Math.ceil(height / size) + 1];
  const slow = new Float32Array(wide * high);
  for (let cy = 0, c = 0; cy < high; cy++) {
    yield;
    for (let cx = 0; cx < wide; cx++, c++) {
      let [fold, solid] = [0, 0];
      for (let y = cy * size; y < Math.min(height, (cy + 1) * size); y++)
        for (let x = cx * size; x < Math.min(width, (cx + 1) * size); x++) {
          const i = y * width + x;
          fold = Math.max(fold, near.edge[i] as number, 0.8 * (far.edge[i] as number));
          for (const { hides } of dust) solid = Math.max(solid, hides[i] as number);
        }
      const own = billows((cx * size) / unit / 26, (cy * size) / unit / 26, 2, 733);
      slow[c] = 1 / (0.16 + 1.5 * fold * (1 - 0.6 * solid) + 0.5 * Math.max(0, own - 0.35));
    }
  }
  const took = new Float32Array(wide * high).fill(1e6);
  took[Math.round(sy / size) * wide + Math.round(sx / size)] = 0;
  // Swept from each corner by turns, until every way round has been tried.
  for (let turn = 0; turn < 16; turn++) {
    const [vx, vy] = [turn & 1 ? -1 : 1, turn & 2 ? -1 : 1];
    for (let n = 0, y = vy > 0 ? 0 : high - 1; n < high; n++, y += vy)
      for (let m = 0, x = vx > 0 ? 0 : wide - 1; m < wide; m++, x += vx) {
        const c = y * wide + x;
        const own = slow[c] as number;
        let best = took[c] as number;
        if (m > 0) best = Math.min(best, (took[c - vx] as number) + own);
        if (n > 0) best = Math.min(best, (took[c - vy * wide] as number) + own);
        if (m > 0 && n > 0)
          best = Math.min(best, (took[c - vx - vy * wide] as number) + own * Math.SQRT2);
        if (m < wide - 1 && n > 0)
          best = Math.min(best, (took[c + vx - vy * wide] as number) + own * Math.SQRT2);
        took[c] = best;
      }
    yield;
  }
  const most = took.reduce((a, b) => Math.max(a, b), 1);
  const runs = new Uint16Array(width * height);
  for (let y = 0, i = 0; y < height; y++) {
    yield;
    const cy = Math.floor(y / size);
    const fy = y / size - cy;
    for (let x = 0; x < width; x++, i++) {
      const cx = Math.floor(x / size);
      const fx = x / size - cx;
      const c = cy * wide + cx;
      const over = (took[c] as number) * (1 - fx) + (took[c + 1] as number) * fx;
      const under = (took[c + wide] as number) * (1 - fx) + (took[c + wide + 1] as number) * fx;
      const far = (over + (under - over) * fy) / most;
      runs[i] = LEAVES + RUNS * far ** 0.9 + 3 * SECOND * hash(i, 77);
    }
  }
  return runs;
}

type Lay = (x: number, y: number, color: pixelArt.Rgb, share: number, sheet: number) => void;

/** What there is at a place in the knot. */
interface Clot {
  /** How deep in the dust it is, under 0 outside. */
  deep: number;
  /** How late it tears there, 0–1, least along the seams. */
  late: number;
  /** How much of the heart's light falls on it, 0–1. */
  facing: number;
}
const NOTHING: Clot = { deep: -1, late: 1, facing: 0 };

/** The knot of dust the star is born in. */
export function makeCocoon(
  form: Form,
  { x, y, sheet }: Newborn,
  /** Its dust in the shade, and where the heart lights it. */
  [shade, lit]: readonly [pixelArt.Rgb, pixelArt.Rgb],
  /** What glows in it, from embers to white. */
  heat: readonly pixelArt.Rgb[],
  lay: Lay,
) {
  const { heart } = form;
  // On a small stage it is bigger beside the rest, or there would be nothing to make out.
  const unit = Math.max(0.8, form.unit);
  const r = 17 * unit;
  const box = Math.ceil(r * 2.2);
  const wide = 2 * box + 1;
  // It trails away from the heart, whose light blows on it.
  const lee = Math.atan2(y - heart.y, x - heart.x);
  const [ux, uy] = [Math.cos(lee), Math.sin(lee)];
  const carried = eddies({ size: 0.04, turns: 2, by: 1.3, seed: 811 });
  const deepAt = (px: number, py: number) => {
    const [a, b] = [(px * ux + py * uy) / r, (py * ux - px * uy) / r];
    const out = Math.hypot(a > 0 ? a / 1.9 : a / 0.9, b * (1 + 0.5 * Math.max(0, a)));
    const [u, v] = [(px * 0.8 - py * 0.6) / unit, (px * 0.6 + py * 0.8) / unit];
    return 0.9 - out + 1.3 * (billows(u * 0.065, v * 0.065, 4, 981) - 0.5);
  };
  const span = 3 * unit;
  const clots: Clot[] = [];
  for (let py = -box; py <= box; py++)
    for (let px = -box; px <= box; px++) {
      const deep = deepAt(px, py);
      if (deep <= 0) {
        clots.push(NOTHING);
        continue;
      }
      const [u, v] = carried(px / unit + 40, py / unit + 9);
      const seam = heaps((u * 0.8 - v * 0.6) * 0.052, (u * 0.6 + v * 0.8) * 0.052, 3, 1281);
      const late = Math.min(1, 1.15 * seam + 0.28 * (Math.hypot(px, py) / r));
      // How the dust slopes toward the heart, with its own small heaps.
      const rises =
        Math.sqrt(deep) - Math.sqrt(Math.max(0, deepAt(px - ux * span, py - uy * span)));
      const facing = smooth(0.02, 0.4, rises);
      clots.push({ deep, late, facing });
    }
  /** Its places from the top on, without those where there never is any. */
  const places = clots.flatMap((clot, i) =>
    clot === NOTHING ? [] : [{ clot, px: (i % wide) - box, py: Math.floor(i / wide) - box }],
  );
  const blend = (from: pixelArt.Rgb, to: pixelArt.Rgb, by: number): pixelArt.Rgb => [
    from[0] + (to[0] - from[0]) * by,
    from[1] + (to[1] - from[1]) * by,
    from[2] + (to[2] - from[2]) * by,
  ];
  const heatAt = (at: number): pixelArt.Rgb => {
    const place = Math.min(heat.length - 1.001, Math.max(0, at) * (heat.length - 1));
    const n = Math.floor(place);
    return blend(heat[n] as pixelArt.Rgb, heat[n + 1] as pixelArt.Rgb, place - n);
  };
  /** Lays it as it is so many ticks after its first seam opened, or before. */
  return (since: number, tick: number) => {
    const age = since / HOUR;
    if (age < -GATHERS || since >= TORN) return;
    // It gathers from its middle out.
    const lacks = 0.75 * (1 - smooth(-GATHERS, -0.8, age));
    const warm = kindled(age);
    const tear = Math.max(0, since / TORN);
    const beat = paced(tick, 2.2);
    const put = ({ deep, late, facing }: Clot, px: number, py: number) => {
      const thick = smooth(0, 0.3, deep - lacks);
      if (thick < 0.03) return;
      const gone = smooth(late - 0.12, late + 0.1, tear * 1.12);
      if (gone >= 1) return;
      // It glows where it is about to give, and no longer once it has.
      const seam = smooth(0.12 + 0.24 * warm + 0.4 * tear, 0, late - tear);
      const stirs = 0.75 + 0.25 * swell(beat + late * 90 + px * 1.5);
      const inside = smooth(0.05, 0.5, deep);
      const glow = warm * stirs * inside * Math.max(seam, 0.68 * (1 - late));
      const dust = blend(shade, lit, facing);
      const color = blend(dust, heatAt(glow ** 1.5), Math.min(1, glow * 1.5));
      lay(x + px, y + py, color, thick * (1 - gone) * 0.94, sheet);
    };
    if (tear === 0) {
      for (const { clot, px, py } of places) put(clot, px, py);
      return;
    }
    // What is torn off drifts out as it thins.
    const drift = 1 / (1 + 0.5 * tear * tear);
    const reach = Math.floor(box / drift);
    for (let py = -reach; py <= reach; py++)
      for (let px = -reach; px <= reach; px++) {
        const at = Math.round(py * drift + box) * wide + Math.round(px * drift + box);
        const clot = clots[at] ?? NOTHING;
        if (clot !== NOTHING) put(clot, px, py);
      }
  };
}
