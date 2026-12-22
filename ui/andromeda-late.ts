import { pixelArt } from "@matter/ui";
import type { Plate } from "./andromeda-paint.ts";
import type { Shell, Vector } from "./andromeda-tide.ts";
import { sweep } from "./grain.ts";
import { smooth } from "./noise.ts";

const { hash } = pixelArt;
/** How strongly a web of threads shows at (`u`, `v`), 0–1. */
const webAt = (u: number, v: number, seed: number) =>
  smooth(0.72, 0.97, 1 - Math.abs(2 * sweep(u, v, 5, seed) - 1));

/** A disc as it lies on the stage: its middle, how many art pixels a kiloparsec
 * spans, and its own axes and normal as the stage sees them: across, down and
 * toward us. */
export interface Lying {
  x: number;
  y: number;
  scale: number;
  a: Vector;
  b: Vector;
  n: Vector;
}

/** The last gas about the new heart: at first one warped band of dust, as
 * Centaurus A wears it, with a few stars still being born along its rim; and as it
 * `settled`, 0–1, a flat disc with a clean edge and a clear middle. */
export function* drawDust(
  plate: Plate,
  width: number,
  height: number,
  disc: Lying,
  { reach, settled, dust, born }: { reach: number; settled: number; dust: number; born: number },
): Generator<void, void> {
  const { x: cx, y: cy, scale, a, b, n } = disc;
  // Seen on its edge it still has some depth.
  const steep = (n[2] < 0 ? -1 : 1) * Math.max(0.26, Math.abs(n[2]));
  const span = reach * scale * 1.25;
  const [x0, x1] = [Math.max(0, Math.floor(cx - span)), Math.min(width - 1, Math.ceil(cx + span))];
  const [y0, y1] = [Math.max(0, Math.floor(cy - span)), Math.min(height - 1, Math.ceil(cy + span))];
  // The way it lies across the stage, and the way it is thin.
  const long = Math.hypot(n[0], n[1]) + 1e-6;
  const [tx, ty] = [-n[1] / long, n[0] / long];
  // Its own unrest dies away as it settles; the pixel it is seen at stays as large.
  const wild = 1 - settled;
  const edge = Math.max(0.05, 1.2 / (reach * scale));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0, i = y * width + x0; x <= x1; x++, i++) {
      const [px, py] = [(x + 0.5 - cx) / scale / reach, (y + 0.5 - cy) / scale / reach];
      if (px * px + py * py > 1.5) continue;
      const [lean, off] = [px * tx + py * ty, py * tx - px * ty];
      const bend = sweep(lean * 2.2 + 7, off * 2.2, 4, 101) - 0.5;
      const curl = sweep(lean * 5 + 3, off * 6 + 9, 4, 103) - 0.5;
      // Its rim leans one way on one side and the other on the other, an S, and
      // nothing about it is straight.
      const sway = wild * (0.3 * lean * Math.abs(lean) + 0.2 * bend + 0.09 * curl);
      const [dx, dy] = [px + ty * sway, py - tx * sway];
      const dz = -(dx * n[0] + dy * n[1]) / steep;
      const [u, v] = [dx * a[0] + dy * a[1] + dz * a[2], dx * b[0] + dy * b[1] + dz * b[2]];
      const r = Math.sqrt(u * u + v * v);
      if (r > 1.3) continue;
      const lumps = smooth(0.4, 0.68, sweep(lean * 9 + curl * 2, off * 17 - curl * 2, 5, 107));
      let lies = 0;
      if (wild > 0) {
        const web = webAt(lean * 10 + curl * 4, off * 18 + bend * 5 + 40, 109);
        const band = smooth(0, 0.35, r + 0.2 * bend) * (1 - smooth(0.4, 1.15, r + 0.8 * bend));
        lies = wild * band * (0.2 + 0.85 * lumps + 0.4 * web);
      }
      if (settled > 0) {
        // Mottled still, its clouds drawn out round it by its own turning, its rim soft.
        const wound = -2.6 * Math.log(r + 0.25);
        const [c, w] = [Math.cos(wound), Math.sin(wound)];
        const clouds = sweep((u * c + v * w) * 5 + 9, (v * c - u * w) * 5, 4, 157);
        const out = r + 0.36 * (clouds - 0.5);
        const flat = smooth(0.08, 0.55, out) * (1 - smooth(0.66, 1 + edge, out));
        // Its far side has the heart's light before it.
        const near = 0.45 + 0.55 * smooth(-0.35, 0.3, dz);
        lies += settled * flat * near * (0.3 + 0.35 * r + 1.1 * smooth(0.36, 0.66, clouds));
      }
      plate.dust[i] = (plate.dust[i] as number) + dust * lies;
      if (born < 0.02) continue;
      const rim = born * Math.exp(-(((r - 0.72 - 0.2 * bend) / 0.13) ** 2));
      plate.young[i] =
        (plate.young[i] as number) +
        rim * (0.1 + 0.5 * smooth(0.6, 0.8, sweep(lean * 30, off * 40, 2, 113)));
      plate.gas[i] =
        (plate.gas[i] as number) +
        rim * 0.8 * smooth(0.68, 0.8, sweep(lean * 27 + 9, off * 36, 2, 127));
    }
    if (y % 12 === 11) yield;
  }
}

/** One shell as it is drawn, all of it but its size fixed by which swing made it. */
const arcOf = ({ radius, side, bright, half }: Shell) => {
  // A few hold most of the stars, and one in three is no rim at all but a fan, its
  // stars still spread along the way they fell.
  const share = hash(half, 23) ** 2.4;
  const fan = hash(half, 29) < 0.3;
  const wide = fan ? 0.42 + 0.25 * hash(half, 3) : 0.17 + 0.26 * hash(half, 3);
  return {
    half,
    side,
    fan,
    bright: bright * (fan ? 0.5 + 0.5 * share : 0.16 + 2 * share),
    // Where along the rim it is brightest, and how far to either side it goes.
    turn: 2 * (hash(half, 19) - 0.5),
    wide: [wide * (0.5 + hash(half, 4)), wide * (0.5 + hash(half, 5))] as const,
    // How far in its light reaches, against its own size.
    deep: fan ? 0.34 : 0.05 + 0.13 * hash(half, 6),
    // Its stars fell a little to one side, so it is not quite round the heart.
    offX: 0.07 * radius * (hash(half, 7) - 0.5),
    offY: 0.07 * radius * (hash(half, 8) - 0.5),
    // Rounder or flatter than a circle about the heart, as the pull there is.
    size: radius * (0.93 + 0.14 * hash(half, 9)),
    flat: 0.25 * (hash(half, 10) - 0.35),
  };
};

/** Shells, each a stretch of rim where many stars turn back at once: crisp on its
 * outside and soft inward, for they fell in from one side and few swing alike;
 * and among them fans of stars not yet turned. Their radii are in art pixels. */
export function* drawShells(
  plate: Plate,
  width: number,
  height: number,
  middle: { x: number; y: number; along: readonly [number, number] },
  shells: readonly Shell[],
): Generator<void, void> {
  const [ax, ay] = middle.along;
  const arcs = shells.map(arcOf);
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i++) {
      const [mx, my] = [x + 0.5 - middle.x, y + 0.5 - middle.y];
      let light = 0;
      for (const arc of arcs) {
        const { half, side, size, fan, turn, wide, deep } = arc;
        const [dx, dy] = [mx - arc.offX, my - arc.offY];
        const far2 = dx * dx + dy * dy;
        if (far2 > 1.7 * size * size || far2 < 9) continue;
        const [on, off] = [side * (dx * ax + dy * ay), side * (dy * ax - dx * ay)];
        const angle = Math.atan2(off, on) - turn;
        const spread = Math.abs(angle) / (angle < 0 ? wide[0] : wide[1]);
        if (spread > 2.8) continue;
        // Never quite round, yet always bending one way: noise would give it corners.
        const uneven =
          0.012 * Math.sin(2.1 * angle + half * 1.7) + 0.006 * Math.sin(4.7 * angle + half * 2.9);
        // It swells and thins along its length, and dies away at both ends.
        const along =
          Math.exp(-1.3 * spread * spread) *
          (0.3 + 1.4 * smooth(0.25, 0.75, sweep(angle * 2.2 + half * 3, half * 1.7, 2, 139)));
        const rim = size * (1 + arc.flat * angle * angle + uneven);
        const inside = rim - Math.sqrt(far2);
        if (inside < -1.5) continue;
        // Crisp within a pixel or two, then softer the farther in; a fan just thins out.
        const crisp = smooth(-1.5, fan ? 0.3 * size : 1, inside);
        const depth = inside / (deep * size);
        const sheer = fan
          ? Math.exp(-depth) * (0.35 + 1.1 * sweep(angle * 16 + half, 0.02 * inside, 3, 137))
          : 0.6 * Math.exp(-depth * 3.2) + 0.4 * Math.exp(-depth);
        const [u, v] = [(9 * dx) / size + half * 5, (9 * dy) / size];
        const mottled = 0.65 + 0.7 * sweep(u, v, 4, 151);
        light += arc.bright * crisp * sheer * along * mottled;
      }
      plate.stream[i] = (plate.stream[i] as number) + light;
    }
    if (y % 12 === 11) yield;
  }
}
