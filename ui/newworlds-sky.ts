import { pixelArt } from "@matter/ui";
import { type Stream, streamOf } from "./newworlds-life.ts";
import type { Eye } from "./newworlds-view.ts";
import type { Plate } from "./newworlds-worlds.ts";
import { smooth, sweep } from "./scene-noise.ts";
import type { Steps } from "./steps.ts";

/** The sky is worked out for blocks of this many pixels. */
const BLOCK = 4;

export interface Sky {
  stars: { x: number; y: number; bright: number; hue: number }[];
  /** How much light each pixel gets of the galaxy's band, of the cold remains of the cloud
   * where stars like this one are born together, and of gas older stars have set glowing. */
  band: Float32Array;
  veil: Float32Array;
  fire: Float32Array;
}

/** Everything far behind. */
export function* skyOf(width: number, height: number): Steps<Sky> {
  const next = pixelArt.seeded(1846);
  const unit = Math.sqrt(width * height);
  const [bw, bh] = [Math.ceil(width / BLOCK) + 1, Math.ceil(height / BLOCK) + 1];
  const [veil, band, fire] = [0, 1, 2].map(() => new Float32Array(bw * bh)) as [
    Float32Array,
    Float32Array,
    Float32Array,
  ];
  for (let y = 0; y < bh; y++) {
    if (y % 4 === 0) yield;
    for (let x = 0; x < bw; x++) {
      const [u, v] = [(x * BLOCK - width / 2) / unit, (y * BLOCK - height / 2) / unit];
      const cloud = sweep(u * 2.2 + 9, v * 2.2 + 3, 5, 3);
      const torn = sweep(u * 5 + 20 + cloud * 2, v * 5 + 8, 4, 9);
      const at = y * bw + x;
      veil[at] = 0.2 * smooth(0.42, 0.85, cloud) * (0.4 + torn);
      const near = Math.exp(-(((u - 0.34) / 0.5) ** 2) - ((v - 0.3) / 0.36) ** 2);
      const wisp = sweep(u * 3 + 40 + cloud * 1.6, v * 3 + torn * 1.2, 5, 15);
      fire[at] = near * smooth(0.3, 0.75, wisp) * (0.5 + torn);
      const off = v + 0.3 - 0.42 * u + 0.1 * (cloud - 0.5);
      const lane = smooth(0.42, 0.62, torn) * Math.exp(-((off / 0.055) ** 2));
      band[at] = 0.22 * Math.exp(-((off / 0.15) ** 2)) * (0.5 + 0.8 * cloud) * (1 - 0.75 * lane);
    }
  }
  const stars = Array.from({ length: Math.round(width * height * 0.0034) }, () => {
    const [x, y] = [Math.floor(next() * width), Math.floor(next() * height)];
    const bright = 0.07 + 1.1 * next() ** 6;
    return { x, y, bright, hue: 0.2 + 0.5 * next() ** 1.5 };
  });
  function* spread(from: Float32Array): Steps<Float32Array> {
    const out = new Float32Array(width * height);
    for (let y = 0; y < height; y++) {
      if (y % 32 === 0) yield;
      const row = Math.floor(y / BLOCK) * bw;
      const fy = (y % BLOCK) / BLOCK;
      for (let x = 0; x < width; x++) {
        const at = row + Math.floor(x / BLOCK);
        const fx = (x % BLOCK) / BLOCK;
        out[y * width + x] =
          ((from[at] as number) * (1 - fx) + (from[at + 1] as number) * fx) * (1 - fy) +
          ((from[at + bw] as number) * (1 - fx) + (from[at + bw + 1] as number) * fx) * fy;
      }
    }
    return out;
  }
  return { stars, band: yield* spread(band), veil: yield* spread(veil), fire: yield* spread(fire) };
}

/** Lays the zodiacal light over rows `from` to `to`: sunlight on the fine dust in the plane
 * of the planets, a long lens each way from the star, fading as it goes. */
export function layZodiac(
  { width, light, warm }: Plate,
  { star, right, up, lens }: Eye,
  much: number,
  from: number,
  to: number,
) {
  // Along the plane, across the way we look, as it lies on the stage.
  const [ax, ay] = [right[1], up[1]];
  const size = Math.hypot(ax, ay);
  const [wx, wy] = [ax / size, ay / size];
  for (let y = from; y < to; y++)
    for (let x = 0; x < width; x++) {
      const [px, py] = [(x + 0.5 - star.x) / lens, (star.y - y - 0.5) / lens];
      const along = Math.abs(px * wx + py * wy);
      const off = Math.abs(py * wx - px * wy);
      // The dust lies in a lens: we look through the most of it along the plane.
      const lens2 = (along / 0.2) ** 2 + (off / (0.05 + 0.07 * along)) ** 2;
      const core = (along / 0.05) ** 2 + (off / 0.03) ** 2;
      const gives = much * (0.62 / (1 + lens2) ** 0.72 + 0.4 / (1 + core) ** 1.2);
      if (gives < 0.003) continue;
      const at = y * width + x;
      light[at] = (light[at] as number) + gives;
      warm[at] = (warm[at] as number) + gives * (0.4 + 0.095 / (1 + lens2 * 0.15));
    }
}

/** The winds that leave the poles of a star being born, in knots, each a shock where a gust
 * runs into the one before. Tells where gas streams along them. */
export function* drawJets(
  { width, height, light, warm }: Plate,
  eye: Eye,
  much: number,
  long: number,
  tick: number,
  /** How much of what lies behind the disc shows at a pixel. */
  behind: (x: number, y: number) => number,
): Steps<Stream> {
  const stream = streamOf(0.32, 13);
  if (much <= 0) return stream;
  const { star } = eye;
  const far = Math.hypot(eye.from.x, eye.from.y, eye.from.z);
  // The way the poles point on the stage.
  const [ax, ay] = [eye.right[2], eye.up[2]];
  const size = Math.hypot(ax, ay);
  const [wx, wy] = [ax / size, ay / size];
  const scale = (eye.lens / far) * size;
  const reach = long * 3.3 * scale;
  const gusts = [1, -1].map((way) =>
    Array.from({ length: 6 }, (_, k) => {
      const uneven = pixelArt.hash(k + 3, way + 9);
      const moved = (k + 0.8 * uneven + (((tick / 9600) % 6) + 6)) % 6;
      const at = (moved / 6) ** 1.15;
      return {
        at,
        strong: (0.3 + pixelArt.hash(k, way + 4)) * smooth(0, 0.1, at) * smooth(1, 0.84, at),
        wide: 0.7 + 0.7 * pixelArt.hash(k + 8, way + 2),
      };
    }),
  );
  // Short jets are thin ones.
  const unit = Math.min(Math.sqrt(width * height), reach * 1.5);
  for (let y = 0; y < height; y++) {
    if (y % 24 === 0) yield;
    for (let x = 0; x < width; x++) {
      const [px, py] = [x + 0.5 - star.x, star.y - y - 0.5];
      const along = px * wx + py * wy;
      const off = px * wy - py * wx;
      const a = Math.abs(along) / reach;
      if (a > 1.06 || Math.abs(off) > unit * (0.03 + 0.22 * a)) continue;
      const side = along > 0 ? 0 : 40;
      const curl = sweep((along / unit) * 7 + side, (off / unit) * 7 + 9, 4, 21) - 0.5;
      const torn = sweep((along / unit) * 16 + side, (off / unit) * 44 + 30 + curl * 6, 3, 33);
      const b = off + (Math.sin(a * 7 + side) * 0.007 + curl * 0.05 * a) * unit;
      const wide = unit * (0.0024 + 0.009 * a);
      const beam =
        0.75 *
        Math.exp(-((b / wide) ** 2)) *
        smooth(1, 0.15, a) *
        smooth(0.25, 0.6, torn + 0.25 * (1 - a));
      let shock = 0;
      for (const { at, strong, wide: own } of (along > 0 ? gusts[0] : gusts[1]) ?? []) {
        // Each shock is a bow, torn as it runs, and its wings trail back toward the star.
        const spread = unit * (0.008 + 0.055 * at) * own;
        const bow = a - at + 0.075 * (0.25 + at) * (b / spread) ** 2 + 0.09 * curl * (0.3 + at);
        if (bow > 0.06 || bow < -0.5) continue;
        const front =
          bow > 0
            ? Math.exp(-((bow / 0.011) ** 2))
            : 0.65 * Math.exp(bow / 0.022) + 0.35 * Math.exp(bow / 0.09);
        shock += strong * front * Math.exp(-((b / spread) ** 2) * 0.8);
      }
      const gives =
        much * (beam + shock * 1.25 * smooth(0.28, 0.72, torn)) * (along < 0 ? behind(x, y) : 1);
      if (gives < 0.004) continue;
      const at = y * width + x;
      light[at] = (light[at] as number) + gives;
      warm[at] =
        (warm[at] as number) + gives * (0.93 - 0.32 * Math.min(1, gives) - 0.5 * a * (1 - torn));
      if (gives < 0.05) continue;
      stream.at.push(at);
      stream.gives.push(0.9 * gives);
      stream.along.push(Math.abs(along) + 4 * curl);
      stream.lane.push(side);
    }
  }
  return stream;
}

/** Comets still fall: their gas blows straight from the star, their dust lags in a curve.
 * Tells where their tails stream. */
export function drawComet(
  { width, height, light, warm }: Plate,
  star: { x: number; y: number },
  { x, y }: { x: number; y: number },
  long: number,
  much: number,
  bend: number,
): Stream {
  const stream = streamOf(0.42, 9);
  if (much <= 0) return stream;
  const far = Math.hypot(x - star.x, y - star.y);
  const [dx, dy] = [(x - star.x) / far, (y - star.y) / far];
  const lay = (px: number, py: number, amount: number, hue: number) => {
    const [xi, yi] = [Math.floor(px), Math.floor(py)];
    if (xi < 0 || yi < 0 || xi >= width || yi >= height) return -1;
    const at = yi * width + xi;
    light[at] = (light[at] as number) + amount;
    warm[at] = (warm[at] as number) + amount * hue;
    return at;
  };
  for (let y0 = Math.floor(-long); y0 <= long; y0++)
    for (let x0 = Math.floor(-long); x0 <= long; x0++) {
      const along = (x0 * dx + y0 * dy) / long;
      if (along < -0.02 || along > 1) continue;
      const off = x0 * dy - y0 * dx;
      const gas = Math.exp(-((off / (0.8 + 1.8 * along)) ** 2)) * (1 - along) ** 1.6 * 0.5;
      const lag = off - bend * long * along * along;
      const dust = Math.exp(-((lag / (1 + long * 0.13 * along)) ** 2)) * (1 - along) ** 2 * 0.5;
      if (gas + dust < 0.01) continue;
      const hue = (gas * 0.25 + dust * 0.52) / (gas + dust);
      const at = lay(x + x0, y + y0, much * (gas + dust), hue);
      if (at < 0 || gas + dust < 0.03) continue;
      stream.at.push(at);
      stream.gives.push(much * (0.9 * gas + 0.55 * dust));
      stream.along.push(along * long);
      // Gas and dust both go in threads, the dust more evenly.
      stream.lane.push(gas > dust ? Math.round(off / 1.6) : 20 + Math.round(lag / 2.5));
    }
  for (const [ox, oy, amount] of [
    [0, 0, 1.6],
    [1, 0, 0.5],
    [-1, 0, 0.5],
    [0, 1, 0.5],
    [0, -1, 0.5],
  ] as const)
    lay(x + ox, y + oy, much * amount, 0.45);
  return stream;
}
