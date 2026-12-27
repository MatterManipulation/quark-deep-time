import { pixelArt } from "@matter/ui";
import { type Gradual, type Growing, gradual } from "./island-growing.ts";
import type { Light, Lights } from "./island-light.ts";
import { type Eye, grain, type Place, type Seen } from "./island-view.ts";
import { once, smooth } from "./scene-noise.ts";

const lerp = (from: number, to: number, by: number) => from + (to - from) * by;

/** A heap of cloud as the eye sees it: how far each pixel bulges toward it, which way it
 * faces, and how much cloud lies behind it. */
interface Heap {
  width: number;
  height: number;
  bulge: Float32Array;
  /** Facing: right, up and toward the eye, three a pixel. */
  facing: Float32Array;
  /** 0 outside the cloud, rising inward. */
  thick: Float32Array;
  /** How far over the ragged foot: under 0 there is none. */
  over: Float32Array;
}

/** Grows a cumulus `width` by `height` pixels: broad puffs along a flat foot, where rising
 * air turns to cloud, towers over the strongest of them, and smaller puffs budding on
 * each. `towers` 0 lies low and wide, 1 piles up. */
function* grow(width: number, height: number, towers: number, seed: number): Growing<Heap> {
  const next = pixelArt.seeded(seed);
  const count = width * height;
  const bulge = new Float32Array(count).fill(-1e3);
  const facing = new Float32Array(count * 3);
  const thick = new Float32Array(count);
  const over = new Float32Array(count);
  const foot = height - 2;
  const offX = seed * 13;
  const puff = (
    x: number,
    y: number,
    z: number,
    r: number,
    lean: readonly number[],
    own: number,
  ) => {
    const reach = r * 1.35;
    const [nearest, solid] = [z + r * 1.22, r / 14];
    for (let py = Math.max(0, Math.floor(y - reach)); py <= Math.min(height - 1, y + reach); py++)
      for (
        let px = Math.max(0, Math.floor(x - reach));
        px <= Math.min(width - 1, x + reach);
        px++
      ) {
        const i = py * width + px;
        // Most of a heap's puffs are inside it: what lies all behind another adds nothing.
        if ((bulge[i] as number) > nearest && (thick[i] as number) >= Math.min(1, solid)) continue;
        const size = 22 / (r + 2.5);
        const wx =
          (grain(px * size + offX, py * size) - 0.5) * 1.15 +
          (grain(px * 6 + offX, py * 6 + 40) - 0.5) * 0.24;
        const wy =
          (grain(px * size + 90, py * size + offX) - 0.5) * 1.15 +
          (grain(px * 6 + 70, py * 6 + offX) - 0.5) * 0.24;
        const dx = (px - x) / r + wx;
        const dy = (py - y) / r + wy;
        const off = dx * dx + dy * dy;
        if (off >= 1) continue;
        const out = Math.sqrt(1 - off);
        const near = z + out * r;
        thick[i] = Math.max(thick[i] as number, Math.min(1, (out * r) / 14));
        const was = bulge[i] as number;
        // Puffs melt together where they meet.
        const by = smooth(-r * 0.22, r * 0.22, near - was);
        if (by <= 0) continue;
        bulge[i] = Math.max(near, was);
        for (const [c, value] of [dx, -dy, out].entries())
          facing[i * 3 + c] = lerp(
            facing[i * 3 + c] as number,
            lerp(lean[c] as number, value, own),
            by,
          );
      }
  };
  const bud = (
    x: number,
    y: number,
    z: number,
    r: number,
    deep: number,
    lean: readonly number[],
  ) => {
    puff(x, y, z, r, lean, deep === 0 ? 1 : 0.55);
    if (deep > 1 || r < 3) return;
    const buds = 5 + Math.floor(next() * 4);
    for (let n = 0; n < buds; n++) {
      const turn = Math.PI * (-0.12 + 1.24 * next());
      const out = 0.55 + 0.45 * next();
      const size = r * (0.3 + 0.32 * next());
      const [ax, ay] = [Math.cos(turn) * out, Math.sin(turn) * out];
      const az = Math.sqrt(Math.max(0, 1 - ax * ax - ay * ay));
      bud(x + ax * r, Math.min(foot - size * 0.3, y - ay * r), z + az * r * 0.8, size, deep + 1, [
        ax,
        ay,
        az,
      ]);
    }
  };
  const heaps = Math.max(3, Math.round(width / 12));
  const peak = 0.3 + 0.4 * next();
  for (let n = 0; n < heaps; n++) {
    yield;
    const at = (n + 0.5 + (next() - 0.5) * 0.7) / heaps;
    const strong = Math.exp(-(((at - peak) / 0.24) ** 2));
    const ends = Math.min(1, Math.min(at, 1 - at) * 4.5);
    const tall =
      height *
      0.8 *
      ends *
      lerp(0.24 + 0.2 * next(), 0.3 + 0.62 * strong * (0.75 + 0.35 * next()), towers);
    const wide = Math.max(
      3,
      Math.min(width * 0.16, height * 0.32) * (0.65 + 0.5 * next()) * (0.4 + 0.6 * ends),
    );
    const x = wide * 1.2 + at * (width - wide * 2.4);
    let y = foot - wide * 0.35;
    let r = wide;
    for (let safe = 0; safe < 9; safe++) {
      yield;
      bud(x + (next() - 0.5) * wide * 0.7, y, (next() - 0.5) * wide, r, 0, [0, 0, 1]);
      if (foot - y + r * 1.6 > tall) break;
      y -= r * 0.75;
      r *= 0.86;
    }
  }
  // The foot is level, and hangs in rags.
  for (let x = 0; x < width; x++)
    for (let y = 0; y < height; y++) {
      const i = y * width + x;
      over[i] = foot - y - grain(x * 1.1 + offX, 7) * 3 - grain(x * 4 + offX, y * 3) * 2.4;
      if ((over[i] as number) < 0) thick[i] = 0;
    }
  return { width, height, bulge, facing, thick, over };
}

/** How `light` falls on a heap: for each pixel how much of the sun, and how much of the
 * sky, reaches it, 0–1. */
interface Lit {
  sun: Float32Array;
  sky: Float32Array;
}
function shine({ width, height, bulge, facing, thick }: Heap, { lamp }: Light, lit: Lit) {
  const [sx, sy, away] = lamp;
  const flat = Math.hypot(sx, sy) || 1e-3;
  const [ux, uy] = [sx / flat, -sy / flat];
  const rise = -away / flat;
  const behind = Math.max(0, away);
  for (let y = 0, i = 0; y < height; y++)
    for (let x = 0; x < width; x++, i++) {
      const deep = thick[i] as number;
      if (deep <= 0) continue;
      const nx = facing[i * 3] as number;
      const ny = facing[i * 3 + 1] as number;
      const nz = facing[i * 3 + 2] as number;
      const face = nx * sx + ny * sy - nz * away;
      let blocked = 0;
      const here = bulge[i] as number;
      let reach = 1.6;
      for (let n = 0; n < 7; n++) {
        const px = Math.round(x + ux * reach);
        const py = Math.round(y + uy * reach);
        if (px < 0 || py < 0 || px >= width || py >= height) break;
        const at = py * width + px;
        if ((thick[at] as number) > 0) {
          const over = (bulge[at] as number) - here - rise * reach;
          if (over > 0) blocked += Math.min(1, over / 5) * 0.3;
        }
        reach *= 1.6;
      }
      // Light soaks through where a cloud is thin, and burns at its edge from behind.
      const through = behind * (1 - smooth(0, 0.5, deep)) * 1.15;
      lit.sun[i] = Math.max(0, smooth(-0.35, 0.95, face) * (1 - Math.min(0.92, blocked)) + through);
      lit.sky[i] = 0.8 + 0.26 * ny + 0.14 * nz - 0.28 * smooth(height * 0.45, height, y);
    }
}

/** A cloud over the sea: where it hangs, and the heap it is, grown when first asked for. */
export interface Cloud {
  heap: Gradual<Heap>;
  lit: () => Lit;
  /** Whether the mountain holds it: then it hangs by the middle of the island and by the
   * height of its top, and otherwise by the eye and the sea. */
  caught: boolean;
  /** How far away it hangs, in kilometres, and how high its foot. */
  z: number;
  foot: number;
  /** Its middle: how far across the stage, 0–1 at the start, or right of the mountain's in
   * kilometres. */
  at: number;
  /** How much of the stage it drifts across in an hour. */
  drift: number;
  /** How solid it is, 0–1. */
  solid: number;
  /** How much of it there is through the day: (hour, share) pairs. */
  life: readonly (readonly [number, number])[];
}

/** When the clouds out at sea have thinned away for the night: those that come up after
 * it need not stand where the last ones went. */
const CLEAR = 2.5;
const OUT = [
  [CLEAR - 1.3, 1],
  [CLEAR - 0.1, 0],
  [CLEAR + 0.1, 0],
  [CLEAR + 1.3, 1],
] as const;
/** The cloud a mountain gathers in the day, and lets go in the evening. */
const CAP: Cloud["life"] = [
  [7.2, 0],
  [8.6, 0.8],
  [10.5, 1],
  [14.5, 1],
  [15.8, 0.75],
  [17, 0],
];

/** The clouds of the place: `size` in kilometres, across and up. */
function gather(focal: number, small: boolean): Cloud[] {
  const cloud = (
    at: number,
    z: number,
    foot: number,
    size: readonly [number, number],
    towers: number,
    seed: number,
    drift: number,
  ): Cloud => {
    // On a phone the far ones would be specks.
    const scale = (focal / z) * (small ? 1.25 : 1);
    return make(size, scale, towers, seed, { at, z, foot, drift, caught: false, solid: 1 });
  };
  /** One the mountain holds: `z` is from the island's middle. */
  const held = (
    at: number,
    z: number,
    foot: number,
    size: readonly [number, number],
    towers: number,
    seed: number,
    solid: number,
  ): Cloud =>
    make(size, focal / (11 + z), towers, seed, { at, z, foot, drift: 0, caught: true, solid });
  const make = (
    size: readonly [number, number],
    scale: number,
    towers: number,
    seed: number,
    where: Pick<Cloud, "at" | "z" | "foot" | "drift" | "caught" | "solid">,
  ): Cloud => {
    const [width, height] = [Math.round(size[0] * scale), Math.round(size[1] * scale)];
    const heap = gradual(() => grow(width, height, towers, seed));
    const lit = once(() => ({
      sun: new Float32Array(width * height),
      sky: new Float32Array(width * height),
    }));
    return { heap, lit, life: where.caught ? CAP : OUT, ...where };
  };
  return [
    cloud(0.06, 170, 1.3, [22, 7], 0.6, 21, 0.03),
    cloud(0.3, 180, 1.3, [30, 6], 0.4, 22, 0.03),
    cloud(0.55, 170, 1.3, [18, 7.5], 0.8, 23, 0.03),
    cloud(0.83, 175, 1.3, [34, 6], 0.5, 24, 0.03),
    cloud(0.87, 92, 1.3, [22, 8.6], 0.9, 25, 0.05),
    cloud(0.2, 84, 1.3, [17, 6], 0.8, 26, 0.05),
    cloud(0.72, 60, 1.3, [12, 4.4], 0.6, 27, 0.07),
    cloud(0.02, 64, 1.3, [15, 8], 1, 28, 0.07),
    held(-1.6, 5, -0.95, [9.5, 3.6], 0.85, 31, 1),
    held(2.6, 3.4, -0.85, [6.5, 2.7], 1, 35, 1),
    held(-0.4, 2.7, -0.7, [4.2, 1], 0.35, 32, 0.8),
    held(1.9, -0.5, -0.72, [2.4, 0.55], 0.2, 33, 0.7),
    held(-2.3, -0.9, -1.15, [2.6, 0.5], 0.2, 34, 0.6),
  ];
}

/** The clouds for a stage: a new theme, or a new hour, finds them grown. */
export const cloudsFor = (() => {
  let last: { focal: number; small: boolean; clouds: Cloud[] } | undefined;
  return (focal: number, small: boolean): readonly Cloud[] => {
    if (last?.focal !== focal || last.small !== small)
      last = { focal, small, clouds: gather(focal, small) };
    return last.clouds;
  };
})();

/** How much of a cloud there is at `hour`, by its `life`. */
function shareAt(life: Cloud["life"], hour: number): number {
  let next = 0;
  while (next < life.length && hour > (life[next] as readonly [number, number])[0]) next++;
  const before = life[Math.max(0, next - 1)] as readonly [number, number];
  const after = life[Math.min(life.length - 1, next)] as readonly [number, number];
  if (before === after) return before[1];
  return lerp(before[1], after[1], (hour - before[0]) / (after[0] - before[0]));
}

/** How much of a cloud there is at `hour`, over a mountain `peak` high: it takes one to hold
 * a cloud. */
const showing = ({ caught, life }: Cloud, hour: number, peak: number) =>
  shareAt(life, hour) * (caught ? smooth(0.6, 1.5, peak) : 1);

/** Lights a cloud anew, if it shows, before it is painted. */
export function lightCloud(cloud: Cloud, light: Light, hour: number, peak: number) {
  if (showing(cloud, hour, peak) > 0) shine(cloud.heap.whole(), light, cloud.lit());
}

/** Paints a cloud as it was lit where nothing nearer hides it, and marks what it covers. */
export function paintCloud(
  rgb: Float32Array,
  covered: Uint8Array,
  eye: Eye,
  seen: Seen,
  place: Place,
  cloud: Cloud,
  { kinds }: Lights,
  light: Light,
  hour: number,
  peak: number,
) {
  const { width, height } = eye;
  const { caught, at, drift, solid } = cloud;
  const share = showing(cloud, hour, peak);
  if (share <= 0) return;
  const [heap, lit] = [cloud.heap.whole(), cloud.lit()];
  const z = caught ? place.back + cloud.z : cloud.z;
  const foot = caught ? peak + cloud.foot : cloud.foot;
  const { sun, beam, shed, away } = light;
  const span = width + heap.width;
  const along = hour < CLEAR ? hour + 24 : hour;
  const middle = caught
    ? eye.ahead + ((place.aside + at) * eye.focal) / z
    : (((((at + drift * along) * width + heap.width / 2) % span) + span) % span) - heap.width / 2;
  const left = Math.round(middle - heap.width / 2);
  const top = Math.round(eye.horizon + (eye.focal * (eye.up - foot)) / z) - heap.height;
  const haze = 1 - Math.exp(-Math.max(0, z - 4) / 110);
  const scale = z / eye.focal;
  const need = lerp(0.8, 0, share);
  const bearing = Math.atan2(sun[0], sun[2]);
  // One the mountain holds is for ever blown off it and made anew.
  const blown = caught ? hour * 26 : along * 4;
  for (let y = 0, i = 0; y < heap.height; y++)
    for (let x = 0; x < heap.width; x++, i++) {
      const deep = heap.thick[i] as number;
      const [px, py] = [left + x, top + y];
      if (px < 0 || py < 0 || px >= width || py >= height || deep <= 0) continue;
      const rags = grain(x * 1.6 + blown, y * 1.6 + z * 9);
      const thick =
        smooth(
          need,
          need + lerp(0.5, 0.16, solid) + (1 - share) * 0.5,
          deep * (0.62 + 0.76 * rags),
        ) *
        smooth(0, solid < 1 ? 4 + heap.height * 0.7 * rags : 6, heap.over[i] as number) *
        lerp(0.35 + 0.65 * smooth(0.35, 0.65, rags), 1, solid) *
        solid *
        smooth(0.05, 0.6, share);
      if (thick < 0.02) continue;
      const to = py * width + px;
      const far = (seen.far[to] as number) || (seen.beyond[to] as number);
      if (far > 0 && far < z - (heap.bulge[i] as number) * scale) continue;
      const sunny = lit.sun[i] as number;
      const sky = lit.sky[i] as number;
      const toward = Math.exp(-(((Math.atan((px - eye.ahead) / eye.focal) - bearing) / 0.7) ** 2));
      if (thick > 0.4) covered[to] = 1;
      for (let c = 0; c < 3; c++) {
        const air = lerp(away[c] as number, light.foot[c] as number, toward);
        // Its shaded side shows the sky about it as much as the sky overhead.
        const own = (beam[c] as number) * (kinds.cloud[c] as number) * sunny * 1.15;
        const hue = lerp(own + lerp(shed[c] as number, air, 0.42) * sky * 0.86, air, haze);
        rgb[to * 3 + c] = lerp(rgb[to * 3 + c] as number, hue, thick);
      }
    }
}
