import { pixelArt } from "@matter/ui";
import type { Growing } from "./island-growing.ts";
import { EYE, type Lights, SOUTH } from "./island-light.ts";
import { type Eye, grain } from "./island-view.ts";
import { smooth } from "./scene-noise.ts";

const TURN = Math.PI * 2;
const lerp = (from: number, to: number, by: number) => from + (to - from) * by;

/** The part of the sky that stands due north at midnight, in hours. This is the middle of
 * October's, when the Milky Way lies along the horizon before the eye late in the evening. */
const MIDNIGHT = 1.5;

type Vector = readonly [number, number, number];
const star = (hours: number, degrees: number): Vector => {
  const [a, d] = [(hours / 24) * TURN, (degrees / 360) * TURN];
  return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
};
const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vector, b: Vector): Vector => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** The Milky Way's pole and its middle, in Sagittarius. */
const POLE = star(12.857, 27.13);
const HEART = star(17.76, -28.94);
const SIDE = cross(POLE, HEART);

/** The brightest stars of that part of the sky: right ascension in hours, declination in
 * degrees and magnitude. */
const BRIGHT = [
  [19.846, 8.87, 0.77],
  [18.615, 38.78, 0.03],
  [20.69, 45.28, 1.25],
  [16.49, -26.43, 1.06],
  [17.56, -37.1, 1.62],
  [18.4, -34.38, 1.85],
  [18.92, -26.3, 2.05],
  [22.96, -29.62, 1.16],
  [22.137, -46.96, 1.74],
  [20.427, -56.74, 1.94],
  [17.62, -43, 1.87],
  [19.77, 10.61, 2.72],
  [19.92, 6.41, 3.71],
  [17.58, 12.56, 2.08],
  [21.736, 9.88, 2.39],
  [18.35, -29.83, 2.7],
  [18.466, -25.42, 2.8],
  [19.51, 27.96, 3.05],
  [20.37, 40.26, 2.23],
  [20.77, 33.97, 2.48],
] as const;

export interface Stars {
  at: Vector;
  /** How bright, 0–1, and how warm its light is, −1 blue to 1 amber. */
  light: number;
  warm: number;
}

/** The stars that can be seen, thickest along the Milky Way. */
export function* scatter(count: number): Growing<Stars[]> {
  const next = pixelArt.seeded(0x15a7d);
  const stars: Stars[] = BRIGHT.map(([hours, degrees, size]) => ({
    at: star(hours, degrees),
    light: Math.min(1.25, 1.3 - size * 0.2),
    warm: hours === 16.49 ? 1 : 0,
  }));
  while (stars.length < count) {
    if (stars.length % 4000 === 0) yield;
    const at = star(next() * 24, (Math.asin(next() * 2 - 1) / TURN) * 360);
    const band =
      Math.exp(-((dot(at, POLE) / 0.16) ** 2)) * (0.45 + 0.55 * Math.max(0, dot(at, HEART)));
    if (next() > 0.12 + 0.88 * band) continue;
    stars.push({ at, light: 0.1 + 0.16 * next() + 0.75 * next() ** 11, warm: next() * 2 - 1 });
  }
  return stars;
}

/** The eye's own right, up and ahead among the stars at `hour`. */
function facing(hour: number) {
  const north = ((hour + MIDNIGHT) / 24) * TURN;
  const zenith: Vector = [
    Math.cos(SOUTH) * Math.cos(north),
    Math.cos(SOUTH) * Math.sin(north),
    Math.sin(SOUTH),
  ];
  const east: Vector = [-Math.sin(north), Math.cos(north), 0];
  const up = cross(zenith, east);
  const [c, s] = [Math.cos(EYE), Math.sin(EYE)];
  const ahead = [0, 1, 2].map((n) => up[n as 0] * c + east[n as 0] * s) as unknown as Vector;
  const right = [0, 1, 2].map((n) => east[n as 0] * c - up[n as 0] * s) as unknown as Vector;
  return { right, zenith, ahead };
}

/** Lays the Milky Way over rows `from` to `to` of the sky. */
export function paintMilkyWay(
  rgb: Float32Array,
  from: number,
  to: number,
  eye: Eye,
  hour: number,
  night: number,
  { kinds }: Lights,
) {
  if (night <= 0) return;
  const { width, horizon, focal, ahead: middle } = eye;
  const { right, zenith, ahead } = facing(hour);
  const { milk, dust, sand } = kinds;
  for (let y = from; y < Math.min(to, horizon); y++) {
    const up = (horizon - y - 0.5) / focal;
    // Air swallows the stars near the horizon.
    const clear = smooth(-0.01, 0.09, up) * night;
    for (let x = 0; x < width; x++) {
      const across = (x + 0.5 - middle) / focal;
      const way: Vector = [
        right[0] * across + zenith[0] * up + ahead[0],
        right[1] * across + zenith[1] * up + ahead[1],
        right[2] * across + zenith[2] * up + ahead[2],
      ];
      const long = Math.hypot(across, up, 1);
      const high = dot(way, POLE) / long;
      const heart = dot(way, HEART) / long;
      const along = Math.atan2(dot(way, SIDE) / long, heart);
      const bulge = Math.exp(-((along / 0.5) ** 2));
      const wide = lerp(0.05, 0.1, bulge);
      const soft = grain(along * 30 + 300, high * 44 + 60);
      // Light of stars too many to tell apart, a bright spine in a wide faint band.
      const band =
        (0.24 * Math.exp(-((high / (wide * 2)) ** 2)) + 0.9 * Math.exp(-((high / wide) ** 2))) *
        (0.36 + 0.9 * bulge) *
        (0.5 + soft);
      // The great rift: dust before them in torn threads, thickest just off the middle.
      const drift = high + 0.05 * (grain(along * 20 + 80, 7) - 0.5);
      const threads =
        0.46 * grain(along * 34 + drift * 60, drift * 95 + 20) +
        0.32 * grain(along * 95 + 40, drift * 210 - along * 40) +
        0.22 * grain(along * 260, drift * 520 + 90);
      const spine = Math.exp(-(((drift - 0.014) / 0.034) ** 2));
      const rift = smooth(0.52, 0.72, threads + spine * 0.27) * smooth(1.8, 0.6, Math.abs(along));
      // Seen by the pixel they still sparkle: some hold a star and most do not.
      const dots = 0.78 + 0.8 * pixelArt.hash(x, y) ** 6;
      const at = (y * width + x) * 3;
      const light = Math.max(0, band - 0.05) * clear * dots;
      for (let c = 0; c < 3; c++) {
        const hue = lerp(milk[c] as number, sand[c] as number, bulge * 0.6 + 0.1);
        rgb[at + c] =
          (rgb[at + c] as number) * (1 - rift * band * 0.35 * clear) +
          light * 0.8 * (hue * (1 - rift * 0.93) + (dust[c] as number) * rift * 0.07);
      }
    }
  }
}

/** Lays the stars themselves on the sky. */
export function paintStars(
  rgb: Float32Array,
  { width, horizon, focal, ahead: middle }: Eye,
  hour: number,
  night: number,
  stars: readonly Stars[],
  { kinds }: Lights,
) {
  if (night <= 0) return;
  const { right, zenith, ahead } = facing(hour);
  const { milk, star: white, sand } = kinds;
  for (const { at, light, warm } of stars) {
    const deep = dot(at, ahead);
    if (deep < 0.3) continue;
    const x = Math.floor(middle + (focal * dot(at, right)) / deep);
    const up = dot(at, zenith) / deep;
    const y = Math.floor(horizon - focal * up);
    if (x < 1 || x >= width - 1 || y < 1 || y >= horizon - 1) continue;
    const shine = light * night * smooth(0, 0.07, up);
    const lay = (px: number, py: number, by: number) => {
      const i = (py * width + px) * 3;
      for (let c = 0; c < 3; c++) {
        const hue = lerp(
          white[c] as number,
          (warm > 0 ? sand : milk)[c] as number,
          Math.abs(warm) * 0.7,
        );
        rgb[i + c] = Math.max(rgb[i + c] as number, (rgb[i + c] as number) + hue * by);
      }
    };
    lay(x, y, shine * 1.25);
    if (light > 0.86)
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const)
        lay(x + dx, y + dy, shine * 0.3);
  }
}
