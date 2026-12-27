import { pixelArt } from "@matter/ui";
import type { Color, Light } from "./andromeda-light.ts";
import { layered, sweep, weave } from "./grain.ts";
import { smooth } from "./noise.ts";
import { fromStage, onStage, type Stage } from "./stage.ts";

const { hash, seeded } = pixelArt;
/** The four pixels round a star. */
export const CROSS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;
/** The rows of art pixels at the top with no bright star. */
const QUIET = 14;
/** The faintest star that is ever seen to glint. */
const FAINT = 0.12;
/** What lies all round: the night's own glow, the thin gas of our galaxy before
 * Andromeda, and the stars. */
export interface Sky {
  glow: Float32Array;
  hydrogen: Float32Array;
  /** The teal arc beside Andromeda, and thin blue-green gas elsewhere. */
  oxygen: Float32Array;
  mist: Float32Array;
  /** Galaxies far behind, as the universe's growth has left them (`farAway`). */
  far: Map<number, Color>;
  /** The stars of our own disc, in front of it all; the fourth number, 0–1, is
   * how soon each is left behind once we are flung out of it. */
  stars: Map<number, readonly [number, number, number, number]>;
  /** The new galaxy's globular clusters: how far it has to have come together
   * for one to show at each pixel, 0–1, or 1–2 for those it gathers later (9
   * where none ever does). */
  born: Float32Array;
  /** The brightest of them, which breathe. */
  bright: { x: number; y: number }[];
  /** Those bright enough to glint now and then: how bright, and how soon each is
   * left behind, as in `stars`. */
  glints: { x: number; y: number; shine: number; when: number }[];
}

export function makeSky(width: number, height: number, stage: Stage, light: Light): Sky {
  const count = width * height;
  const glow = new Float32Array(count);
  const hydrogen = new Float32Array(count);
  const oxygen = new Float32Array(count);
  const mist = new Float32Array(count);
  const [ca, sa] = [Math.cos(38 * (Math.PI / 180)), Math.sin(38 * (Math.PI / 180))];
  for (let y = 0, i = 0; y < height; y++)
    for (let x = 0; x < width; x++, i++) {
      const [u, v] = fromStage(stage, x + 0.5, y + 0.5);
      const broad = sweep(u * 0.9 + 3, v * 0.9, 3, 7);
      const cloud = sweep(u * 1.7 + broad * 1.4, v * 1.7 + broad, 5, 13);
      glow[i] = 0.008 + 0.014 * smooth(0.3, 0.75, broad) + 0.008 * smooth(0.45, 0.8, cloud);
      mist[i] = 0.014 * smooth(0.4, 0.78, 1 - broad) * smooth(0.36, 0.72, cloud);
      // Along Andromeda's length and across it.
      const [a, b] = [u * ca + v * sa, -u * sa + v * ca];
      const bend = sweep(u * 1.3 + 9, v * 1.3, 3, 29) - 0.5;
      const curl = sweep(u * 3 + bend * 3 + 20, v * 3 - bend * 2, 5, 31);
      const strand =
        1 - Math.abs(2 * sweep(a * 1.2 + bend * 2, b * 4.5 + bend * 3 + 40, 5, 37) - 1);
      const veins = 1 - Math.abs(2 * sweep(u * 5 + curl * 4, v * 5 + bend * 5 + 70, 4, 41) - 1);
      hydrogen[i] =
        0.08 *
          smooth(0.42, 0.72, broad * 0.5 + curl * 0.5) *
          (0.07 + 0.3 * smooth(0.55, 0.98, strand) + 0.14 * smooth(0.7, 0.99, veins)) +
        0.002 * smooth(0.35, 0.7, broad);
      // The teal arc found beside Andromeda in 2022, a degree and more to its south-east.
      const along = (a + 0.03) / 0.36;
      const off = (b - 0.36 + 0.05 * along * along + 0.05 * bend) / 0.052;
      const fibre =
        0.45 + 0.8 * smooth(0.35, 0.8, layered(a * 3 + 30, b * 26 + bend * 8 + 60, 256, 4, 43));
      oxygen[i] =
        0.05 * Math.exp(-(off * off) * (off > 0 ? 1.6 : 0.5)) * Math.exp(-(along ** 4)) * fibre;
    }
  const stars: Sky["stars"] = new Map();
  const bright: Sky["bright"] = [];
  const glints: Sky["glints"] = [];
  const next = seeded(0x5e11a);
  const { star, hot, cool } = light.kinds;
  for (let n = Math.round(count / 5); n > 0; n--) {
    const [x, y, size, hue, keep, when] = [
      next() * width,
      next() * height,
      next(),
      next(),
      next(),
      next(),
    ];
    const bunch = smooth(0.3, 0.75, weave(x / 60, y / 60, 256, 47));
    if (keep > 0.45 + 0.55 * bunch) continue;
    // For each star so bright there are several half as bright.
    const most = y < QUIET ? 0.3 : 2.4;
    const shine = Math.min(most, 0.022 * (1 - 0.9999 * size) ** -0.68);
    const own = hue < 0.3 ? hot : hue < 0.58 ? star : cool;
    const put = (dx: number, dy: number, by: number) => {
      const [px, py] = [Math.floor(x) + dx, Math.floor(y) + dy];
      if (px < 0 || py < 0 || px >= width || py >= height) return;
      stars.set(py * width + px, [own[0] * by, own[1] * by, own[2] * by, shine > 0.5 ? 1 : when]);
    };
    put(0, 0, shine);
    if (shine > FAINT)
      glints.push({
        x: Math.floor(x),
        y: Math.floor(y),
        shine,
        when: shine > 0.5 ? 1 : when,
      });
    if (shine < 1.1) continue;
    bright.push({ x: Math.floor(x), y: Math.floor(y) });
    for (const [dx, dy] of CROSS) put(dx, dy, (shine - 0.8) * 0.3);
  }
  const born = new Float32Array(count).fill(9);
  // Globular clusters: small sharp points, crowding toward the middle.
  for (let n = Math.round(count / 420); n > 0; n--) {
    const [out, turn, when] = [0.05 + 1.25 * next() ** 1.7, next() * Math.PI * 2, 0.98 * next()];
    const [x, y] = onStage(stage, out * Math.cos(turn), out * 0.85 * Math.sin(turn));
    const [px, py] = [Math.floor(x), Math.floor(y)];
    if (px >= 0 && py >= QUIET && px < width && py < height) born[py * width + px] = when;
  }
  // And those that come with every small galaxy it takes in, until they are a swarm.
  for (let n = Math.round(count / 170); n > 0; n--) {
    const [out, turn, when] = [0.05 + 1.1 * next() ** 2.2, next() * Math.PI * 2, 1 + next()];
    const [x, y] = onStage(stage, out * Math.cos(turn), out * 0.8 * Math.sin(turn));
    const [px, py] = [Math.floor(x), Math.floor(y)];
    if (px < 0 || py < QUIET || px >= width || py >= height) continue;
    const at = py * width + px;
    if ((born[at] as number) > when) born[at] = when;
  }
  return {
    glow,
    hydrogen,
    oxygen,
    mist,
    stars,
    bright,
    glints,
    born,
    far: new Map(),
  };
}

/** The galaxies far behind, whole and small: a few in groups, and strays. */
export function farGalaxies(width: number, height: number) {
  const next = seeded(0x3d15);
  const area = width * height;
  const list: {
    x: number;
    y: number;
    r: number;
    flat: number;
    angle: number;
    kind: number;
    bright: number;
    seed: number;
  }[] = [];
  const add = (x: number, y: number, r: number, shine = 1) =>
    list.push({
      x,
      y,
      r,
      flat: 0.25 + 0.75 * next(),
      angle: next() * Math.PI,
      kind: next(),
      bright: shine * (0.45 + 0.55 * next()),
      seed: next() * 60,
    });
  for (let n = Math.round(area / 9000); n > 0; n--) {
    const [cx, cy, spread] = [next() * width, next() * height, 5 + 16 * next()];
    add(cx, cy, 2.4 + 3.4 * next() ** 2);
    // Most of a group are too small to tell from the dark, and they lie far apart, so
    // it never looks like a flock of equal dots.
    for (let k = 3 + next() * 9; k > 0; k--) {
      const [turn, out, size] = [next() * Math.PI * 2, 3.2 * spread * next(), next()];
      const [dx, dy] = [out * Math.cos(turn), 0.6 * out * Math.sin(turn)];
      add(cx + dx, cy + dy, 0.7 + 3.2 * size ** 5, 0.12 + 0.88 * size ** 3);
    }
  }
  for (let n = Math.round(area / 1100); n > 0; n--)
    add(next() * width, next() * height, 0.6 + 2.2 * next() ** 4);
  for (let n = Math.round(area / 26000); n > 0; n--)
    add(next() * width, next() * height, 5 + 4 * next());
  return list;
}
export type FarGalaxy = ReturnType<typeof farGalaxies>[number];

/** Lays the far galaxies once space has grown `farther` times: each smaller, fainter and redder. */
export function farAway(
  list: readonly FarGalaxy[],
  farther: number,
  width: number,
  height: number,
  light: Light,
): Map<number, Color> {
  const { old, young, gas, ember } = light.kinds;
  const far = new Map<number, Color>();
  const red = smooth(1, 3, farther);
  for (const g of list) {
    const r = g.r / farther ** 0.4;
    const bright = g.bright / farther ** 0.35;
    // Spirals are blue about a gold heart, with spots of pink; the rest are old and
    // gold, and those farthest off ember red.
    const heartOf = light.dark && g.kind > 0.8 ? ember : old;
    const [c, s] = [Math.cos(g.angle), Math.sin(g.angle)];
    const span = Math.ceil(r * 1.6);
    for (let j = -span; j <= span; j++)
      for (let i = -span; i <= span; i++) {
        const [px, py] = [Math.floor(g.x) + i, Math.floor(g.y) + j];
        if (px < 0 || py < 0 || px >= width || py >= height) continue;
        const [a, b] = [(i * c + j * s) / r, (j * c - i * s) / (r * Math.max(g.flat, 0.7 / r))];
        const q = Math.hypot(a, b);
        if (q > 1.5) continue;
        const heart = Math.exp(-((q / 0.3) ** 1.2));
        const arm =
          g.kind < 0.55
            ? 0.5 + 0.5 * Math.cos(2 * Math.atan2(b, a) + 5 * Math.log(q + 0.12) + g.seed)
            : 0;
        const disc =
          g.kind < 0.55
            ? Math.exp(-1.5 * q) * (0.25 + 0.9 * arm ** 1.6)
            : 0.7 * Math.exp(-2.6 * q ** 0.8);
        const edge = 1 - smooth(0.8, 1.5, q);
        const [w, y] = [
          1.3 * bright * (heart + (g.kind < 0.55 ? 0.05 : 1) * disc) * edge,
          g.kind < 0.55 ? 1.6 * bright * disc * edge : 0,
        ];
        if (w + y < 0.03) continue;
        const spot = light.dark && r > 2 && hash(px, py) > 0.76 ? gas : young;
        const k = py * width + px;
        const was = far.get(k);
        const mixed = [0, 1, 2].map(
          (n) =>
            (was?.[n] ?? 0) +
            w *
              ((heartOf[n] as number) * (1 - 0.4 * red) +
                ((light.dark ? ember : old)[n] as number) * 0.4 * red) +
            y * (spot[n] as number),
        );
        far.set(k, mixed as unknown as Color);
      }
  }
  return far;
}
