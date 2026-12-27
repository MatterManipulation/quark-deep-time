import { smooth } from "./scene-noise.ts";
import type { Moment } from "./supernova-day.ts";
import type { Glints } from "./supernova-glints.ts";
import { noise3, slope, value3 } from "./supernova-noise.ts";
import {
  BLUE,
  EMBER,
  GOLD,
  KINDS,
  type Lens,
  type Level,
  type Light,
  SEA,
} from "./supernova-sheet.ts";

/** The stars that light where the blast swept a cloud together: where, in radii of the
 * cloud from the greatest of them, how bright, how late in the night, whether blue or
 * gold, and the disc round it that worlds are made in, by its radius in pixels. */
const BORN = [
  { x: 0, y: 0, z: 0.12, bright: 1, at: 0.1, blue: true, disc: 0 },
  { x: 0.44, y: -0.27, z: 0.05, bright: 0.5, at: 0, blue: false, disc: 0 },
  { x: 0.2, y: 0.33, z: 0.2, bright: 0.3, at: 0.35, blue: false, disc: 10 },
  { x: 0.72, y: 0.13, z: -0.05, bright: 0.62, at: 0.2, blue: true, disc: 0 },
  { x: -0.34, y: 0.17, z: 0.1, bright: 0.26, at: 0.5, blue: false, disc: 0 },
  { x: 0.33, y: -0.56, z: 0.1, bright: 0.3, at: 0.6, blue: false, disc: 7 },
  { x: 0.12, y: -0.13, z: 0.1, bright: 0.28, at: 0.45, blue: true, disc: 0 },
  { x: 0.09, y: 0.1, z: 0.1, bright: 0.2, at: 0.7, blue: true, disc: 0 },
  { x: 0.93, y: -0.16, z: 0.1, bright: 0.24, at: 0.55, blue: false, disc: 0 },
] as const;
/** How deep we look into the cloud, front to back, in its own radii. */
const DEPTHS = [0.2, 0.04, -0.13] as const;
/** The turbulence of the cloud, broad to fine. */
const EDDIES = [
  { often: 1.6, strength: 1 },
  { often: 3.5, strength: 0.6 },
  { often: 7.6, strength: 0.55 },
  { often: 16, strength: 0.42 },
  { often: 34, strength: 0.3 },
] as const;

/** How thick the cloud is at a place, about -1 to 1: torn along the front that swept it
 * together, which came from below on the left. */
function cloudAt(x: number, y: number, z: number): number {
  const along = x * 0.8 - y * 0.6;
  const across = (x * 0.6 + y * 0.8) * 0.62;
  noise3(along * 1.4, across * 1.4, z * 1.4 + 9, 180);
  const a = along + 0.13 * (slope[0] as number);
  const b = across + 0.13 * (slope[1] as number);
  const c = z + 0.13 * (slope[2] as number);
  let sum = 0;
  for (let k = 0; k < EDDIES.length; k++) {
    const { often, strength } = EDDIES[k] as (typeof EDDIES)[number];
    const own = noise3(a * often, b * often, c * often, 181 + k);
    sum += strength * (k < 2 ? own : 0.22 - Math.abs(own));
  }
  return sum;
}

/** Where the greatest of the new stars is, and how large the cloud is, in pixels. */
export function nestAt({ hour, nest }: Moment, { x, y }: Lens, width: number, unit: number) {
  // Past midnight the eye goes to that star, which from two on is the next giant.
  const away = hour > 12 ? 1 : 1 - smooth(0, 2, hour);
  return {
    x: x + Math.min(0.36 * unit, 0.4 * width) * away,
    y: y - 0.12 * unit * away,
    size: nest * unit * 0.62,
  };
}
type Place = ReturnType<typeof nestAt>;

/** So young a star shines unsteadily. How many ticks its light, and with it the cloud's, takes to
 * wax or wane, and by how much; and the same for the quick flicker of the star alone. */
const WAXES = { ticks: 380, much: 0.95 } as const;
const FLICKERS = { ticks: 17, much: 0.9 } as const;
const waxesAt = (tick: number, star: number) =>
  1 + WAXES.much * value3(tick / WAXES.ticks, star * 7.31 + 0.5, 0.5, 192);

const litAt = (born: number, at: number) => smooth(at * 0.8, at * 0.8 + 0.2, born);

/** The cloud in the light of the stars in it, on rows `from` to `to` of the second level. */
export function shineNest(
  from: number,
  to: number,
  { born }: Moment,
  tick: number,
  place: Place,
  { levels }: Light,
) {
  const { wide, by, light } = levels[1] as Level;
  const stars = BORN.map((star, k) => ({
    ...star,
    gives: star.bright * litAt(born, star.at),
    waxes: waxesAt(tick, k),
  })).filter(({ gives }) => gives > 0);
  for (let row = from; row < to; row++)
    for (let k = 0; k < wide; k++) {
      const x = (k * by - place.x) / place.size;
      const y = (row * by - place.y) / place.size;
      if (x < -1.6 || x > 2.2 || y < -1.6 || y > 1.6) continue;
      const at = (row * wide + k) * KINDS;
      let open = 1;
      for (const z of DEPTHS) {
        let warm = 0;
        let cool = 0;
        let waxes = 0;
        for (let own = 0; own < stars.length; own++) {
          const star = stars[own] as (typeof stars)[number];
          const dx = x - star.x;
          const dy = y - star.y;
          const dz = z - star.z;
          const gives = (star.gives * 0.013) / (0.055 + dx * dx + dy * dy + dz * dz) ** 1.5;
          waxes += gives * star.waxes;
          if (star.blue) cool += gives;
          else warm += gives;
        }
        const reaches = smooth(0.03, 0.09, warm + cool);
        if (reaches <= 0) continue;
        const cloud = cloudAt(x, y, z);
        const thick = smooth(-0.12, 0.8, cloud) ** 1.25;
        // Near a hot star the gas scatters its blue; farther off it glows by itself, red.
        const near = smooth(0.12, 0.7, cool);
        // Its light comes and goes with theirs, but what colour it is does not.
        const shines = (open * thick * reaches * waxes) / (warm + cool);
        light[at + EMBER] =
          (light[at + EMBER] as number) + shines * (warm * 0.7 + cool * (1 - near) * 1.7);
        light[at + GOLD] =
          (light[at + GOLD] as number) + shines * (warm * 0.7 + cool * near * 0.12);
        light[at + SEA] = (light[at + SEA] as number) + shines * cool * near * 0.45;
        light[at + BLUE] = (light[at + BLUE] as number) + shines * cool * near * 0.5;
        // What lies in front hides what is behind it.
        open *= 1 - 0.9 * smooth(0.05, 0.5, cloud);
      }
    }
}

/** The new stars themselves, and the discs of dust round some of them. */
export function shineBorn({ born }: Moment, place: Place, { width, height, levels }: Light) {
  const { wide, light } = levels[0] as Level;
  const add = (x: number, y: number, kind: number, gives: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const at = (Math.floor(y) * wide + Math.floor(x)) * KINDS + kind;
    light[at] = (light[at] as number) + gives;
  };
  for (const star of BORN) {
    const lit = star.bright * litAt(born, star.at);
    if (lit <= 0) continue;
    const [x, y] = [place.x + star.x * place.size, place.y + star.y * place.size];
    const wideness = 1 + 1.5 * star.bright;
    const reach = Math.ceil(wideness * 6);
    for (let j = -reach; j <= reach; j++)
      for (let i = -reach; i <= reach; i++) {
        const [px, py] = [Math.floor(x) + i, Math.floor(y) + j];
        const [dx, dy] = [px + 0.5 - x, py + 0.5 - y];
        const far = Math.hypot(dx, dy) / wideness;
        const gives = (lit ** 0.4 * 3.4) / (1 + far ** 3.4);
        if (gives < 0.03) continue;
        add(px, py, star.blue ? BLUE : GOLD, gives);
        add(px, py, GOLD, star.blue ? gives * 0.3 * Math.exp(-far) : 0);
      }
    const own = star.disc;
    if (own === 0) continue;
    for (let j = -own; j <= own; j++)
      for (let i = -own; i <= own; i++) {
        // Seen aslant, with a gap where a world has swept its way clear.
        const u = i * 0.88 + j * 0.47;
        const v = (j * 0.88 - i * 0.47) / 0.36;
        const far = Math.hypot(u, v) / own;
        if (far > 1 || far < 0.24 || Math.abs(far - 0.62) < 0.09) continue;
        const gives = lit * 2.6 * (1.15 - far);
        add(x + i, y + j, far < 0.62 ? GOLD : EMBER, gives);
      }
  }
}

/** The flicker of the new stars, from one tick to the next. */
export function flickerBorn({ born }: Moment, tick: number, place: Place, glints: Glints) {
  for (const [k, star] of BORN.entries()) {
    const lit = litAt(born, star.at);
    if (lit <= 0) continue;
    const [x, y] = [place.x + star.x * place.size, place.y + star.y * place.size];
    const reach = 4 + 9 * star.bright;
    // It only ever adds light, or the cloud round the star would darken into a disc.
    const flickers =
      FLICKERS.much * smooth(-0.4, 0.5, value3(tick / FLICKERS.ticks, k * 5.17 + 0.5, 0.5, 193));
    for (let py = Math.floor(y - reach); py <= y + reach; py++)
      for (let px = Math.floor(x - reach); px <= x + reach; px++) {
        const far = Math.hypot(px + 0.5 - x, py + 0.5 - y) / reach;
        if (far < 1) glints.swell(px, py, lit * flickers * (1 - far) ** 1.6);
      }
  }
}
