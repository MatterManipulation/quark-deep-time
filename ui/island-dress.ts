import { crown, crownAt } from "./island-forest.ts";
import { AGES, CELL, CELLS, FINE, type Land, MIDDLE, spread, sunkAt } from "./island-land.ts";
import type { Light, Lights } from "./island-light.ts";
import { backlit } from "./island-rays.ts";
import { beachAt } from "./island-shore.ts";
import { type Eye, grain, type Place, type Seen } from "./island-view.ts";
import { smooth } from "./scene-noise.ts";

const COUNT = CELLS * CELLS;
const lerp = (from: number, to: number, by: number) => from + (to - from) * by;

/** What light and life do to the land, a cell of the broad map each. */
export interface Dress {
  /** How much of the sun reaches it past other land, 0–1, and how high over the sea its light
   * passes there. */
  lit: Float32Array;
  roof: Float32Array;
  /** And how high it passes about there, on the whole. */
  eaves: Float32Array;
  /** The mean height of the land about it: less than its own on a ridge, more in a fold. */
  around: Float32Array;
  /** How hot its lava is, and how much lava near by warms it. */
  heat: Float32Array;
  warmth: Float32Array;
  spare: Float32Array;
}
export const makeDress = (): Dress => ({
  lit: new Float32Array(COUNT),
  roof: new Float32Array(COUNT),
  eaves: new Float32Array(COUNT),
  around: new Float32Array(COUNT),
  heat: new Float32Array(COUNT),
  warmth: new Float32Array(COUNT),
  spare: new Float32Array(COUNT),
});

/** Works out how open each cell lies and how much lava warms it, if any is `alight`; and for
 * rays between the peaks, if the sun `shines` through, where the air lies in shadow. */
export function feel(
  land: Float32Array,
  { around, spare, heat, warmth, roof, eaves }: Dress,
  alight: boolean,
  shines: boolean,
) {
  if (shines) spread(roof, CELLS, 13, eaves, spare);
  spread(land, CELLS, 7, around, spare);
  if (alight) spread(heat, CELLS, 9, warmth, spare);
  else warmth.fill(0);
}

/** What the land is painted with. */
export interface Ground {
  eye: Eye;
  seen: Seen;
  place: Place;
  land: Land;
  /** Its heights over the sea, broad and fine. */
  broad: Float32Array;
  fine: Float32Array;
  clothes: Dress;
  age: number;
  lights: Lights;
  light: Light;
  /** How much sun the clouds let through at a place, in kilometres from the eye. */
  shadow: (x: number, z: number) => number;
}

/** Paints rows `from` to `to` of the land as the eye sees it: bare lava, then green from the
 * damp folds up, rock where it is too steep to hold any, and between the ridges the air. */
export function paintLand(rgb: Float32Array, from: number, to: number, ground: Ground) {
  const { eye, seen, place, land, broad, fine, clothes, age, lights, light, shadow } = ground;
  const { fresh, wet } = land;
  const { foot, away, sun, lamp, beam, shed } = light;
  const { kinds } = lights;
  const { forest, crowns, meadow, rock, basalt, sand, ember, lava, molten } = kinds;
  const bearing = Math.atan2(sun[0], sun[2]);
  const greening = (0.25 * smooth(4.8, 6.2, age) + 0.75 * smooth(5.4, 10.2, age)) * 1.9;
  // In time every place that holds soil is green.
  const young = 1 - 0.85 * smooth(8.4, 11, age);
  const beaches = smooth(10.5, 13, age);
  const old = smooth(7.5, 11.5, age);
  const TILT = 1 / CELL;
  const behind = backlit(light);
  const sunX = eye.ahead + (eye.focal * sun[0]) / Math.max(0.1, sun[2]);
  const sunY = eye.horizon - (eye.focal * sun[1]) / Math.max(0.1, sun[2]);
  for (let at = from * eye.width; at < to * eye.width; at++) {
    const far = seen.far[at] as number;
    if (far <= 0) continue;
    const k = seen.k[at] as number;
    const j = seen.j[at] as number;
    const i = (j | 0) * CELLS + (k | 0);
    const [fk, fj] = [k - (k | 0), j - (j | 0)];
    const read = (map: Float32Array) => {
      const n = (map[i] as number) + ((map[i + 1] as number) - (map[i] as number)) * fk;
      const f =
        (map[i + CELLS] as number) +
        ((map[i + CELLS + 1] as number) - (map[i + CELLS] as number)) * fk;
      return n + (f - n) * fj;
    };
    const x = k * 2 + 0.5;
    const y = j * 2 + 0.5;
    const f = (y | 0) * FINE + (x | 0);
    const [fx, fy] = [x - (x | 0), y - (y | 0)];
    const sample = (o: number) => {
      const n = (fine[o] as number) + ((fine[o + 1] as number) - (fine[o] as number)) * fx;
      const s =
        (fine[o + FINE] as number) +
        ((fine[o + FINE + 1] as number) - (fine[o + FINE] as number)) * fx;
      return n + (s - n) * fy;
    };
    const high = sample(f);
    const gx = (sample(f + 1) - sample(f - 1)) * TILT;
    const gz = (sample(f + FINE) - sample(f - FINE)) * TILT;
    const steep = Math.hypot(gx, gz);
    const long = 1 / Math.sqrt(1 + gx * gx + gz * gz);
    const mottle = grain(k * 0.55 + 90, j * 0.55 + 40) - 0.5;
    // On a cliff what is finer goes by its height, or it would be drawn out down it.
    const sheer = smooth(0.8, 1.7, steep);
    const face = Math.abs(gx) > Math.abs(gz) ? j : k;
    const speck = lerp(grain(k * 5.3, j * 5.3), grain(face * 5.3, high * 118 + 9), sheer) - 0.5;
    const small = high - read(broad);
    const open = (read(broad) - read(clothes.around)) * 5 + small * 9;
    const damp = read(wet);
    const newly = read(fresh);
    // Green comes first to old ash in damp folds, last to new lava on dry ridges.
    const need =
      young *
      (0.4 * (1 - damp) +
        0.75 * smooth(0.62, 1, newly) +
        open * 0.5 +
        mottle * 0.9 +
        speck * 0.6 +
        high * 0.12);
    const grown = smooth(0, 0.3, greening - need - 0.1);
    const bare = smooth(1.7, 2.7, steep + mottle * 1.6 + speck * 1.1 + open * 0.35 - damp * 0.3);
    // Salt and spray keep the green off the rocks of the shore.
    const salt = smooth(0.012, 0.05, high + speck * 0.03);
    const cover = grown * (1 - bare * 0.9) * salt;
    // Forest fills the wet folds and the lower slopes; what is high, dry and open is grass.
    const grass = smooth(
      0.54,
      1.12,
      0.02 +
        0.34 * smooth(0.1, 0.9, high) +
        open * 0.72 +
        mottle * 1.1 +
        speck * 0.4 +
        high * 0.13 -
        damp * 0.2,
    );
    crownAt(k * CELL, high * 1.25 + j * CELL * 0.1);
    const wooded = (1 - grass) * cover;
    const bay = beachAt((k - MIDDLE) * CELL, (j - MIDDLE) * CELL);
    const beach = Math.max(
      beaches * (1 - smooth(0.004, 0.014, high + speck * 0.006)),
      old * 0.86 * smooth(0.25, 0.6, bay) * (1 - smooth(0.026, 0.036, high + speck * 0.012)),
    );
    // Old flows show in a cliff as level ledges.
    const ledge = grain(high * 150 + mottle * 6, (k + j) * 0.3) - 0.5;
    const worn = 0.62 + 0.75 * (1 - newly) + 0.5 * smooth(-0.1, 0.3, mottle);
    const stone =
      (0.9 + ledge * 0.9 * old + speck * 0.7) *
      lerp(worn, 1, old) *
      lerp(0.42, 1, smooth(0.006, 0.03, high));
    // A crown is bright on its top and toward the light, and between crowns it is dark.
    const facing = crown.right * lamp[0] + crown.up * (0.45 + 0.4 * lamp[1]);
    const leafy = crown.dome === 0 ? 0.5 : 0.68 + 0.3 * crown.dome + 0.34 * facing;
    // The rocks the sea washes are black.
    const inland = smooth(0.05, 0.2, high + speck * 0.08);
    const leaf = lerp(1 + speck * 0.7, leafy, 1 - grass);
    const top = smooth(0.35, 1.3, crown.dome * 0.4 + facing * 0.6 + crown.pale * 0.5);
    const wx = (k - CELLS / 2) * CELL + place.aside;
    const sunny = read(clothes.lit) * shadow(wx, far);
    const nl = (-gx * lamp[0] + lamp[1] - gz * lamp[2]) * long + facing * 0.34 * wooded;
    // A crown of leaves catches light its slope would not.
    const direct = (Math.max(0, nl) * 0.94 + 0.06 * cover * Math.max(0, lamp[1])) * sunny;
    const px = at % eye.width;
    const across = (px + 0.5 - eye.ahead) / eye.focal;
    const apart = Math.atan(across) - bearing;
    // With the sun beyond it an edge toward it burns, and leaves let the light through.
    let rim = 0;
    if (behind > 0 && at >= eye.width) {
      const row = (at - px) / eye.width;
      const [toX, toY] = [sunX - px, sunY - row];
      const long = Math.max(Math.abs(toX), Math.abs(toY), 1);
      const other = seen.far[at + Math.round(toX / long) + Math.round(toY / long) * eye.width];
      if (other === 0 || (other as number) > far + 0.3)
        rim =
          behind *
          Math.exp(-Math.abs(apart) * 1.5) *
          smooth(0.1, 0.5, high) *
          smooth(0.28, 0.58, grain(k * 0.8 + 7, j * 0.8 + high * 20));
    }
    const glows = behind * cover * sunny * 0.5;
    const hollow = Math.min(1.15, Math.max(0.3, 0.82 + open * 0.34));
    const ambient = (0.55 + 0.45 * long) * hollow;
    const near = Math.min(1, read(clothes.warmth) * 2.4);
    // Lava crusts over as it goes: it shows through the cracks, whitest where it is hottest.
    const heat = read(clothes.heat);
    const cracks = grain(k * 7, j * 7) * 0.6 + grain(k * 22, j * 22 + 30) * 0.5;
    const hot = heat <= 0.02 ? 0 : smooth(0.62, 1.05, heat * 0.85 + cracks * 0.62);
    const toward = Math.exp(-((apart / 0.7) ** 2));
    // Damp air lies low, and thickens behind each ridge.
    const haze =
      1 -
      Math.exp(
        -(
          Math.max(0, far - 2.5) *
          (0.7 + toward * (0.4 + 0.5 * light.day)) *
          // The rays that stand in it are painted for themselves.
          (1 - 0.5 * behind)
        ) /
          (20 + 22 * high),
      );
    for (let c = 0; c < 3; c++) {
      const earth =
        lerp(basalt[c] as number, rock[c] as number, old * (0.7 + mottle) * inland) *
        Math.max(0.2, stone);
      const tree = lerp(forest[c] as number, crowns[c] as number, top);
      const green = lerp(tree, meadow[c] as number, grass) * leaf;
      const hue = lerp(lerp(earth, green, cover), sand[c] as number, beach);
      // Leaves and wet rock throw a little of the sky itself back, so shade is blue.
      const own =
        (shed[c] as number) * ambient * 0.09 +
        hue *
          ((beam[c] as number) * (direct * 1.5 + glows + rim) +
            (shed[c] as number) * ambient * 1.05 +
            (lava[c] as number) * near * Math.max(0, 0.42 + speck * 1.4));
      const burns = (molten[c] as number) * rim;
      const fire =
        hot *
        lerp(
          (ember[c] as number) * 0.9,
          lerp((lava[c] as number) * 1.5, (molten[c] as number) * 1.9, smooth(0.7, 1, hot)),
          smooth(0.25, 0.75, hot),
        );
      const air =
        lerp(away[c] as number, foot[c] as number, toward) * (0.84 + 0.2 * toward * light.day);
      rgb[at * 3 + c] = lerp(own * (1 - hot * 0.7) + fire, air, haze) + burns;
    }
  }
}

/** The age the neighbour is seen at: a high island already worn to its bones. */
const WORN = 15;
/** Paints an older island of a sister chain, far off, in columns `from` to `to`: the same
 * land turned about, sunk lower through its `age`, and mostly air. `shows` is how much of it
 * comes through that air, 0–1. */
export function paintNeighbour(
  rgb: Float32Array,
  { beyond }: Seen,
  from: number,
  to: number,
  { width, focal, horizon, ahead, up }: Eye,
  { back, aside }: Place,
  { heights }: Land,
  age: number,
  shows: number,
  { kinds }: Lights,
  { sun, lamp, beam, shed, foot, away }: Light,
) {
  if (back < 12) return;
  const sunk = sunkAt(WORN) + age * 0.014;
  const land = heights[AGES.indexOf(WORN)] as Float32Array;
  const bearing = Math.atan2(sun[0], sun[2]);
  const half = CELLS / 2;
  for (let x = from; x < to; x++) {
    const slope = (x + 0.5 - ahead) / focal;
    const toward = Math.exp(-(((Math.atan(slope) - bearing) / 0.7) ** 2));
    let top = Math.floor(horizon + (focal * up) / back);
    for (let j = 8; j < CELLS - 8; j += 2) {
      const z = back + (j - half) * CELL;
      const k = Math.round((slope * z - aside) / CELL + half);
      if (k < 8 || k > CELLS - 9) continue;
      const i = (CELLS - 1 - j) * CELLS + (CELLS - 1 - k);
      const high = (land[i] as number) - sunk;
      if (high <= 0) continue;
      const row = Math.round(horizon + (focal * (up - high)) / z);
      if (row >= top) continue;
      const gx = ((land[i - 2] as number) - (land[i + 2] as number)) / (4 * CELL);
      const gz = ((land[i - 2 * CELLS] as number) - (land[i + 2 * CELLS] as number)) / (4 * CELL);
      const nl = Math.max(
        0,
        (-gx * lamp[0] + lamp[1] - gz * lamp[2]) / Math.sqrt(1 + gx * gx + gz * gz),
      );
      const haze = 1 - Math.exp(-z / (15 + 40 * high));
      for (let y = Math.max(0, row); y < top; y++) {
        if (shows > 0.5) beyond[y * width + x] = z;
        for (let c = 0; c < 3; c++) {
          const own =
            (kinds.forest[c] as number) * ((beam[c] as number) * nl * 1.6 + (shed[c] as number));
          const air = lerp(away[c] as number, foot[c] as number, toward) * 0.8;
          const at = (y * width + x) * 3 + c;
          rgb[at] = lerp(rgb[at] as number, lerp(own, air, haze), shows);
        }
      }
      top = row;
    }
  }
}
