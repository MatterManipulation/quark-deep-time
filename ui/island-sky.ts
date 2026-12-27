import { pixelArt } from "@matter/ui";
import type { Color, Light } from "./island-light.ts";
import { type Eye, grain } from "./island-view.ts";
import { smooth } from "./scene-noise.ts";

const lerp = (from: number, to: number, by: number) => from + (to - from) * by;

/** How far the sky has gone from its foot to its middle, and from there to its height, at a
 * height of `up`, as a slope. */
export const [NEAR, TOP] = [
  [0, 0.15],
  [0.08, 0.4],
] as const;

/** Paints rows `from` to `to` of the sky: its colours, high ice cloud and the sun. */
export function paintSky(
  rgb: Float32Array,
  from: number,
  to: number,
  eye: Eye,
  light: Light,
  fire: Color,
) {
  const { width, horizon, focal, ahead } = eye;
  const { sun, beam, high, middle, foot, away } = light;
  const before = sun[2] > 0.05;
  const [sx, sy] = [sun[0] / sun[2], sun[1] / sun[2]];
  const bearing = Math.atan2(sun[0], sun[2]);
  const towards = Float64Array.from({ length: width }, (_, x) =>
    Math.exp(-((Math.abs(Math.atan((x + 0.5 - ahead) / focal) - bearing) / 0.8) ** 2)),
  );
  for (let y = from; y < to; y++) {
    const up = (horizon - y - 0.5) / focal;
    const [near, top] = [smooth(...NEAR, up), smooth(...TOP, up)];
    for (let x = 0; x < width; x++) {
      const across = (x + 0.5 - ahead) / focal;
      const apart = before ? Math.hypot(across - sx, (up - sy) * 1.5) : 9;
      const toward = towards[x] as number;
      const glow =
        Math.exp(-apart * 6) * 0.34 + Math.exp(-apart * 16) * 0.5 + Math.exp(-apart * 48) * 1.1;
      // High ice, combed out by the wind up there.
      const bend = grain(x * 0.02 + 5, y * 0.05) * 14;
      const wisp =
        smooth(0.5, 0.86, grain(x * 0.055 + y * 0.12 + 3, y * 0.42 - x * 0.05 + bend)) *
        smooth(0.35, 0.65, grain(x * 0.024 + 40, y * 0.05 + 80)) *
        smooth(0.05, 0.13, up);
      const at = (y * width + x) * 3;
      const disc = before && Math.hypot(across - sx, (up - sy) * 1.1) < 0.0135;
      for (let c = 0; c < 3; c++) {
        const low = lerp(away[c] as number, foot[c] as number, toward);
        let v = lerp(lerp(low, middle[c] as number, near), high[c] as number, top);
        v = lerp(v, (beam[c] as number) * 0.8 + low * 0.45, wisp * lerp(0.78, 0.44, light.day));
        v += (beam[c] as number) * glow;
        rgb[at + c] = disc ? (fire[c] as number) * 3 : v;
      }
    }
  }
}

/** The angles a rainbow's violet and red stand at from the point opposite the sun. */
const [VIOLET, RED] = [40.4, 42.5];
/** Hangs a rainbow in the showers of the morning, where the sun behind the eye must put
 * it: it sinks as the sun climbs, and is gone once that stands over 42°. */
export function paintBow(
  rgb: Float32Array,
  from: number,
  to: number,
  { width, focal, horizon, ahead }: Eye,
  far: Float32Array,
  { sun, day }: Light,
  hour: number,
  hues: readonly (readonly number[])[],
) {
  const rain = smooth(7.2, 8.2, hour) * (1 - smooth(9.4, 10.4, hour)) * day;
  if (rain <= 0) return;
  const [inside, outside] = [VIOLET - 9, RED].map((angle) => Math.cos((angle * Math.PI) / 180)) as [
    number,
    number,
  ];
  for (let y = from; y < to; y++) {
    const up = (horizon - y - 0.5) / focal;
    for (let x = 0; x < width; x++) {
      const across = (x + 0.5 - ahead) / focal;
      const near = -(across * sun[0] + up * sun[1] + sun[2]) / Math.hypot(across, up, 1);
      if (near > inside || near < outside) continue;
      const angle = (Math.acos(near) * 180) / Math.PI;
      const part = (angle - VIOLET) / (RED - VIOLET);
      const at = y * width + x;
      const land = far[at] as number;
      // Showers come in curtains, and thin out toward the sea near the eye.
      const curtain =
        smooth(0.3, 0.62, grain(across * 26 + hour * 2, up * 5 + 20)) * smooth(-0.3, -0.06, up);
      const share = rain * curtain * (land > 0 ? 0.6 : 1);
      const i = at * 3;
      if (part < 0) {
        // Inside the bow the drops send back a little white light.
        const by = 1 + 0.12 * share * smooth(-4.5, 0, part);
        for (let c = 0; c < 3; c++) rgb[i + c] = (rgb[i + c] as number) * by;
        continue;
      }
      const hue = hues[
        Math.min(hues.length - 1, Math.floor(part * hues.length))
      ] as readonly number[];
      const by = 0.42 * share * smooth(0, 0.25, part) * smooth(1, 0.8, part);
      for (let c = 0; c < 3; c++)
        rgb[i + c] = lerp(
          rgb[i + c] as number,
          (rgb[i + c] as number) * 0.55 + (hue[c] as number) * 0.8,
          by,
        );
    }
  }
}

/** How big the moon is drawn, in art pixels from its middle, and how far it stands from
 * the sun, as a cosine: a crescent four or five days old. */
const [MOON, YOUNG] = [5.2, Math.cos((54 * Math.PI) / 180)];
/** Paints the young moon: a thin bow of light toward where the sun went down, and the
 * rest of it faint in the Earth's own light. */
export function paintMoon(
  rgb: Float32Array,
  { width, horizon, focal, ahead }: Eye,
  { sun, moon, night, foot }: Light,
  white: Color,
) {
  if (moon[2] < 0.1 || moon[1] < -0.03 || night <= 0) return;
  const [x, y] = [ahead + (focal * moon[0]) / moon[2], horizon - (focal * moon[1]) / moon[2]];
  const [toX, toUp] = [sun[0] / sun[2] - moon[0] / moon[2], sun[1] / sun[2] - moon[1] / moon[2]];
  const long = Math.hypot(toX, toUp);
  const reach = MOON * 7;
  for (let py = Math.max(0, Math.floor(y - reach)); py < Math.min(horizon, y + reach); py++)
    for (let px = Math.max(0, Math.floor(x - reach)); px < Math.min(width, x + reach); px++) {
      const [dx, up] = [(px + 0.5 - x) / MOON, (y - py - 0.5) / MOON];
      const off = Math.hypot(dx, up);
      const at = (py * width + px) * 3;
      const halo = night * 0.2 * Math.exp(-off * 0.75);
      const along = (dx * toX + up * toUp) / long;
      const beside = (dx * toUp - up * toX) / long;
      const lit = off < 1 && along > YOUNG * Math.sqrt(Math.max(0, 1 - beside * beside));
      for (let c = 0; c < 3; c++) {
        const sky = rgb[at + c] as number;
        rgb[at + c] = lit
          ? lerp(sky, (white[c] as number) * 1.7, night)
          : off < 1
            ? lerp(sky, (foot[c] as number) * 0.9 + (white[c] as number) * 0.08, night * 0.7)
            : sky + (white[c] as number) * halo;
      }
    }
}

/** How coarse the shafts of light are worked out, in art pixels, and how many looks toward
 * the sun each takes. */
const [SHAFT, LOOKS] = [4, 26];
/** Lets the sun shine in shafts through the gaps in what stands before it, in rows `from` to
 * `to`: the air takes
 * light only where the way to the sun is open. */
export function paintShafts(
  rgb: Float32Array,
  from: number,
  to: number,
  covered: Uint8Array,
  far: Float32Array,
  { width, height, horizon, focal, ahead }: Eye,
  { sun, beam, day }: Light,
) {
  const strong = smooth(0.02, 0.35, sun[2]) * smooth(-0.02, 0.04, sun[1]);
  if (strong <= 0) return;
  const sx = ahead + (focal * sun[0]) / sun[2];
  const sy = horizon - (focal * sun[1]) / sun[2];
  const wide = Math.ceil(width / SHAFT) + 1;
  const [first, last] = [(from / SHAFT) | 0, Math.ceil(to / SHAFT) + 1];
  const open = new Float32Array(wide * (last - first + 1));
  for (let b = first; b <= last; b++)
    for (let a = 0; a < wide; a++) {
      const [x, y] = [a * SHAFT, b * SHAFT];
      let [dx, dy] = [sx - x, sy - y];
      const long = Math.hypot(dx, dy) || 1;
      // No farther than half the stage, or a shaft would be all average.
      const reach = Math.min(1, (width * 0.5) / long);
      [dx, dy] = [(dx * reach) / LOOKS, (dy * reach) / LOOKS];
      let clear = 0;
      const offset = pixelArt.threshold(a, b);
      for (let n = 0; n < LOOKS; n++) {
        const px = Math.round(x + dx * (n + offset));
        const py = Math.round(y + dy * (n + offset));
        const at = py * width + px;
        const out = px < 0 || py < 0 || px >= width || py >= height;
        if (out || !(covered[at] || (far[at] as number) > 0)) clear++;
      }
      const apart = long / focal;
      open[(b - first) * wide + a] =
        (clear / LOOKS) ** 2 * (0.26 * Math.exp(-apart * 2.6) + 0.12 * Math.exp(-apart * 0.9));
    }
  const share = strong * lerp(1, 0.75, day);
  for (let y = from, at = from * width; y < to; y++) {
    const [b, fy] = [((y / SHAFT) | 0) - first, (y % SHAFT) / SHAFT];
    for (let x = 0; x < width; x++, at++) {
      const [a, fx] = [(x / SHAFT) | 0, (x % SHAFT) / SHAFT];
      const i = b * wide + a;
      const n = lerp(open[i] as number, open[i + 1] as number, fx);
      const s = lerp(open[i + wide] as number, open[i + wide + 1] as number, fx);
      const by = lerp(n, s, fy) * share;
      for (let c = 0; c < 3; c++)
        rgb[at * 3 + c] = (rgb[at * 3 + c] as number) * (1 - by * 0.5) + (beam[c] as number) * by;
    }
  }
}
