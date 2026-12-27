import { pixelArt } from "@matter/ui";
import { CELL, type Land, MIDDLE } from "./island-land.ts";
import type { Color, Light, Lights } from "./island-light.ts";
import { backlit } from "./island-rays.ts";
import { bed, bedAt, inside, read, reefAt } from "./island-reef.ts";
import { layersAt } from "./island-sky.ts";
import {
  CHAIN,
  FACES,
  join,
  LEAN_X,
  LEAN_Z,
  ROLLING,
  type Swell,
  slopeAt,
  standing,
  TRAINS,
} from "./island-swell.ts";
import { type Eye, grain, type Place, type Seen } from "./island-view.ts";
import { smooth } from "./scene-noise.ts";

const { hash } = pixelArt;
const lerp = (from: number, to: number, by: number) => from + (to - from) * by;

/** Where the next island of the chain is born, from the last. */
export const NEXT: Place = { back: CHAIN, aside: 2.6 };

/** Light that comes back out of the sea for each depth, by the metre's root: sand near the
 * surface shows its own colour, and red goes first. */
function depths({ kinds }: Lights, light: Light): Float32Array {
  const { beam, shed, lamp, night } = light;
  const table = new Float32Array(256 * 3);
  const into = 0.5 + 0.5 * Math.max(0, lamp[1]);
  for (let n = 0; n < 256; n++) {
    const metres = (n / 12) ** 2;
    const [a, b, c, d] = [
      smooth(0.2, 2.6, metres),
      smooth(1.8, 11, metres),
      smooth(9, 38, metres),
      smooth(30, 150, metres),
    ];
    // A low sun before the eye lights the shallows from within.
    const within = 1 + 0.22 * backlit(light) * a * (1 - c);
    for (let q = 0; q < 3; q++) {
      const at = (kind: Color) => kind[q] as number;
      let hue = lerp(at(kinds.sand), at(kinds.shallow), a);
      hue = lerp(hue, at(kinds.lagoon), b);
      hue = lerp(hue, at(kinds.channel), c);
      hue = lerp(hue, at(kinds.ocean), d);
      table[n * 3 + q] =
        hue *
        within *
        ((beam[q] as number) * into * 0.85 + (shed[q] as number) * (0.8 + 0.25 * night));
    }
  }
  return table;
}

/** What moves on the sea between two paintings of it: a pixel, when its turn comes, what
 * light it takes on then, three numbers, and how much of it, and the inks this makes. */
interface Moving {
  at: number[];
  turn: number[];
  light: number[];
  most: number[];
  inks: number[];
}
const nothing = (): Moving => ({ at: [], turn: [], light: [], most: [], inks: [] });
export interface Living {
  /** Where swell breaks on the reef: four inks a pixel, from hardly any foam to all. */
  surf: Moving;
  /** Glints of sun and sparks of plankton: an ink off and an ink on. */
  glint: Moving;
}
export const nothingLiving = (): Living => ({ surf: nothing(), glint: nothing() });

const FOAM = [0.12, 0.4, 0.7, 1] as const;
/** Works out the inks of what moves, once the picture under it is whole. */
export function settle(rgb: Float32Array, width: number, { ink }: Lights, { surf, glint }: Living) {
  const lay = ({ at, light, most, inks }: Moving, shares: readonly number[]) => {
    for (const [n, i] of at.entries())
      for (const share of shares) {
        const by = share * (most[n] as number);
        inks.push(
          ink(
            lerp(rgb[i * 3] as number, light[n * 3] as number, by),
            lerp(rgb[i * 3 + 1] as number, light[n * 3 + 1] as number, by),
            lerp(rgb[i * 3 + 2] as number, light[n * 3 + 2] as number, by),
            i % width,
            (i / width) | 0,
          ),
        );
      }
  };
  lay(surf, FOAM);
  lay(glint, [0, 1]);
}

/** What the sea is painted with. */
export interface Sea {
  eye: Eye;
  seen: Seen;
  land: Land;
  ground: Float32Array;
  /** Where the land lies, and the reef, which is the old island's until the eye has left it. */
  place: Place;
  reefPlace: Place;
  /** How far the eye has come along the chain, in kilometres. */
  gone: number;
  reefAge: number;
  lights: Lights;
  light: Light;
  shadow: (x: number, z: number) => number;
  /** A fire over it: where, in kilometres from the eye, and how strong, 0–1. */
  fire?: { x: number; y: number; z: number; strong: number };
}

/** A place on the sea and all that lights it, but for how the swell tilts it. */
const spot = {
  x: 0,
  y: 0,
  z: 0,
  /** Its place across the sea, and how far right of straight ahead. */
  wx: 0,
  across: 0,
  under: 2,
  deep: 2,
  sunny: 1,
  /** 1 in the lagoon, and how much sea runs there. */
  sheltered: 0,
  calm: 1,
  gusts: 0,
  /** How what is too small to roll by tilts it, and how rough it is under a pixel. */
  leanX: 0,
  leanZ: 0,
  rough: 0,
  net: 0,
  haze: 0,
  toward: 0,
  /** The rolling trains there: how far each has turned, and how steep it is. */
  turns: new Float64Array(ROLLING),
  steeps: new Float64Array(ROLLING),
};
/** What a spot sends to the eye, and how much of it is sun or fire glittering. */
const seenAs = { hue: new Float64Array(3), glitter: 0, flame: 0 };

/** Everything about a sea that is the same all over it, and how to read and light a spot. */
function reader(sea: Sea) {
  const { eye, land, ground, place, reefPlace, gone, reefAge, lights, light, shadow, fire } = sea;
  const { width, focal, horizon, ahead, up } = eye;
  const { kinds } = lights;
  const { sun, lamp, beam, high, middle, foot, away, night, day } = light;
  const table = depths(lights, light);
  const reef = reefAt(reefAge);
  const bearing = Math.atan2(sun[0], sun[2]);
  const shining = smooth(-0.03, 0.03, lamp[1]);

  /** What holds along row `y`. */
  const row = (y: number) => {
    const z = (focal * up) / (y + 0.5 - horizon);
    // How much sea a pixel covers: waves too short to show there only roughen it.
    const [wide, deepen] = [z / focal, (z * z) / (focal * up)];
    let lost = 0.0035;
    const trains = TRAINS.map((train) => {
      const turns = (train.kz * deepen + Math.abs(train.kx) * wide) / (2 * Math.PI);
      const shows = smooth(0.52, 0.2, turns);
      lost += (train.steep * train.steep * (1 - shows * shows)) / 2;
      return { ...train, shows };
    });
    return {
      z,
      lost,
      trains,
      deepen,
      haze: 1 - Math.exp(-Math.max(0, z - 2) / 38),
      ruffled: smooth(0.12, 0.02, deepen),
      rolls: (trains[1]?.shows ?? 0) > 0.05,
      j: (z - place.back) / CELL + MIDDLE,
      rj: (z - reefPlace.back) / CELL + MIDDLE,
    };
  };

  /** Reads the place `x` along a row into the spot, and the reef under it into its bed. */
  const readSpot = (x: number, y: number, along: ReturnType<typeof row>) => {
    const { z, trains, ruffled, lost, deepen } = along;
    const across = (x + 0.5 - ahead) / focal;
    const wx = across * z;
    const wz = z + gone;
    const k = (wx - place.aside) / CELL + MIDDLE;
    const rk = (wx - reefPlace.aside) / CELL + MIDDLE;
    bedAt(land, reef, rk, along.rj);
    const under = inside(k, along.j) ? -read(ground, k, along.j) : 2;
    const deep = Math.min(bed.deep, Math.max(0, under));
    const sheltered = bed.line < 0 ? reef.made * smooth(0, -0.3, bed.line) : 0;
    const calm = lerp(1, 0.16, sheltered);
    // Swell comes in sets, and no crest runs straight for long.
    const sets = grain(wx * 5 + 30, wz * 6.4 + wx * 2);
    const bent = grain(wx * 7 + 80, wz * 6.4 - wx * 3 + 40);
    let [leanX, leanZ] = [0, 0];
    for (let n = 0; n < trains.length; n++) {
      const { kx, kz, dx, dz, steep, shows } = trains[n] as (typeof trains)[number];
      const odd = n & 1;
      const strong = steep * shows * calm * (0.35 + 1.3 * (odd ? sets : bent));
      const turn = kx * wx + kz * wz + (odd ? bent : sets) * 9;
      if (n < ROLLING) {
        spot.turns[n] = turn;
        spot.steeps[n] = strong;
      } else if (shows > 0.02) {
        const slope = strong * slopeAt(turn);
        leanX += slope * dx;
        leanZ += slope * dz;
      }
    }
    // Gusts darken the water in patches as they pass, and leave slicks between.
    const gusts = grain(wx * 2.2 + 130, wz * 6.4 + wx * 1.5 + 9) - 0.5;
    // Ripples are drawn out along the wind, or they too would lie in level lines from here.
    const chop =
      (grain(wx * 90 + wz * 12.8, wz * 32) * 0.5 +
        grain(wx * 620 - wz * 128, wz * 422.4 + wx * 90) * 0.9 -
        0.7) *
      ruffled *
      calm;
    spot.x = x;
    spot.y = y;
    spot.z = z;
    spot.wx = wx;
    spot.across = across;
    spot.under = under;
    spot.deep = deep;
    spot.sunny = shadow(wx, z);
    spot.sheltered = sheltered;
    spot.calm = calm;
    spot.gusts = gusts;
    spot.leanX = leanX + chop * 0.2;
    spot.leanZ = leanZ + chop * 0.4;
    spot.rough = lost * calm + 0.004 * Math.max(0, 0.5 + gusts * 2.4);
    spot.haze = along.haze;
    spot.toward = Math.exp(-(((Math.atan(across) - bearing) / 0.7) ** 2));
    // Ripples gather the sun into a net of light on shallow sand.
    spot.net =
      deep < 0.012 && deepen < 0.07 && day > 0
        ? smooth(0.78, 1, 1 - Math.abs(grain(rk * 7 + chop * 9, along.rj * 7) * 2 - 1)) *
          smooth(0.012, 0.003, deep) *
          smooth(0.07, 0.03, deepen) *
          day *
          spot.sunny
        : 0;
  };

  /** Lights the spot as the swell tilts it by `sx` and `sz`. Calm water
   * mirrors the stars already in `rgb`. */
  const lightSpot = (rgb: Float32Array, swellX: number, swellZ: number, crest: number) => {
    const { wx, z, sunny, sheltered, calm, gusts, rough, toward, haze, deep, net } = spot;
    const sx = spot.leanX + swellX;
    const sz = spot.leanZ + swellZ;
    const far = Math.hypot(wx, up, z);
    const [vx, vy, vz] = [-wx / far, up / far, -z / far];
    const long = 1 / Math.hypot(sx, 1, sz);
    // What faces away is hidden by the wave before it, so nothing is seen quite edge on.
    const leans = (vy - vx * sx - vz * sz) * long;
    const facing = 0.03 + (leans + Math.sqrt(leans * leans + 0.0016)) / 2;
    const glance = Math.min(0.62, 0.02 + 0.98 * (1 - facing) ** (5 + rough * 90));
    const rise = Math.max(0.01, 2 * facing * long - vy) + Math.sqrt(rough) * 0.7;
    const [near, top] = layersAt(rise / Math.sqrt(Math.max(0.05, 1 - rise * rise)));

    // Sun, moon and fire are thrown back by every ripple that leans the right way.
    const spread = rough * 1.3 + 0.0012;
    const thrown = (lx: number, ly: number, lz: number) => {
      const hy = vy + ly;
      if (hy <= 0.02) return 0;
      const [offX, offZ] = [-(vx + lx) / hy - sx, -(vz + lz) / hy - sz];
      return (
        Math.exp(-(offX * offX * 1.5 + offZ * offZ) / (2 * spread)) / (spread * (0.25 + vy * 3))
      );
    };
    const glitter = Math.min(
      2.2,
      0.028 * shining * sunny * calm * thrown(lamp[0], lamp[1], lamp[2]),
    );
    let flame = 0;
    if (fire && fire.z > z) {
      const [ax, ay, az] = [fire.x - wx, fire.y, fire.z - z];
      const away = Math.hypot(ax, ay, az);
      flame =
        fire.strong *
        Math.min(1.3, 0.013 * thrown(ax / away, ay / away, az / away)) *
        smooth(0, 0.8, az);
    }
    // Light comes through a crest that stands between the eye and it.
    const through = Math.max(0, sz) * crest ** 3 * (1 - sheltered) * 3.6;
    // A face turned to the sun takes more of it in.
    const turned = Math.max(0.4, 1 - (sx * lamp[0] + sz * lamp[2]) * 2.4 * day);
    const body =
      (1 - glance) *
      lerp(0.5, 1, sunny) *
      (1 - bed.coral * 0.35) *
      (1 + net * 0.4 - gusts * 0.4) *
      lerp(0.72, 1.14, crest) *
      turned;
    const n = Math.min(255, (Math.sqrt(deep * 1000) * 12) | 0) * 3;
    const above =
      (Math.max(0, horizon - 2 - Math.round((spot.y - horizon) * 0.9)) * width + spot.x) * 3;
    const stars = sheltered * night * 0.8;
    seenAs.glitter = glitter;
    seenAs.flame = flame;
    for (let c = 0; c < 3; c++) {
      const low = lerp(away[c] as number, foot[c] as number, toward);
      const sky = lerp(lerp(low, middle[c] as number, near), high[c] as number, top);
      const over = stars > 0 ? lerp(sky, rgb[above + c] as number, stars) : sky;
      const water = lerp(
        table[n + c] as number,
        (kinds.coral[c] as number) * lerp(1, table[n + c] as number, 0.35),
        bed.coral * 0.72,
      );
      const v =
        water * body +
        (table[100 * 3 + c] as number) * through +
        over * glance * (0.86 + 0.14 * sunny) +
        (beam[c] as number) * glitter * 0.62 +
        (kinds.lava[c] as number) * flame;
      seenAs.hue[c] = lerp(v, low * 0.94, haze);
    }
  };
  return { row, readSpot, lightSpot };
}

/** Paints the sea in rows `from` to `to`, over everything but the land, as it lies at
 * `seconds`. */
export function paintSea(
  rgb: Float32Array,
  from: number,
  to: number,
  sea: Sea,
  living: Living,
  seconds: number,
) {
  const { eye, seen, reefPlace, reefAge, lights, light } = sea;
  const { width, horizon } = eye;
  const { kinds } = lights;
  const { beam, shed, night, day } = light;
  const { row, readSpot, lightSpot } = reader(sea);
  const stand = () => standing(eye, spot.z, spot.across, spot.turns, spot.steeps, seconds);
  // Plankton lights where the water is stirred, once it is dark enough to see.
  const alive = night * smooth(12, 20, reefAge) * (1 - smooth(25.5, 26.5, reefAge));
  for (let y = Math.max(from, horizon); y < to; y++) {
    const along = row(y);
    const { z, rj, deepen, haze } = along;
    for (let x = 0; x < width; x++) {
      const at = y * width + x;
      if ((seen.far[at] as number) > 0) continue;
      readSpot(x, y, along);
      const { x: sx, z: sz, high } = stand();
      lightSpot(rgb, sx, sz, high);
      const { wx, sunny, sheltered, gusts } = spot;
      const { hue, glitter, flame } = seenAs;
      const { line, isle } = bed;
      const rk = (wx - reefPlace.aside) / CELL + MIDDLE;
      // Here and there the wind tips a crest over.
      const cap =
        sheltered < 0.1 && deepen < 0.05 && gusts > 0
          ? smooth(0.1, 0.2, sz + spot.leanZ) *
            smooth(0.6, 0.85, high) *
            smooth(
              0.55,
              0.64,
              grain(wx * 130, (z + sea.gone) * 153.6) * 0.55 +
                grain(wx * 520, (z + sea.gone) * 512) * 0.45,
            ) *
            smooth(0.04, 0.16, gusts) *
            (day * 0.8 + 0.1)
          : 0;
      const surf = Math.max(bed.surf, cap * 0.8);
      const surfing = surf > 0.05 && isle <= 0;
      const spark = hash(x, y);
      const stirred =
        spark < 0.14 * alive * sheltered * smooth(0.6, 0.78, grain(rk * 0.5 + 20, rj * 0.5));
      const glints =
        isle <= 0 && !surfing && (spark < Math.min(0.4, (glitter + flame) * 0.3) || stirred);
      const seenAt = at * 3;
      const palms = smooth(0.16, 0.24, isle);
      const shade = 1.4 * grain(rk * 9, rj * 9) - 0.3;
      for (let c = 0; c < 3; c++) {
        let v = hue[c] as number;
        if (isle > 0) {
          const bright = (beam[c] as number) * 0.8 * sunny + (shed[c] as number) * 0.66;
          const leaf = lerp(kinds.forest[c] as number, kinds.meadow[c] as number, shade);
          v = lerp((kinds.sand[c] as number) * 1.15, leaf, palms) * bright;
        }
        rgb[seenAt + c] = v;
      }
      if (!surfing && !glints) continue;
      const moving = surfing ? living.surf : living.glint;
      moving.at.push(at);
      if (surfing) {
        const uneven = grain(rk * 0.6 + 13, rj * 0.6) * 0.8 + grain(rk * 2.3 + 3, rj * 2.3) * 0.6;
        moving.most.push(
          Math.min(1, surf * smooth(lerp(0.2, 0.5, alive), 0.8, uneven) * 1.5) * (1 - haze),
        );
        moving.turn.push(grain(rk * 0.22 + 40, rj * 0.22) * 5 + line * 4.5);
        for (let c = 0; c < 3; c++) {
          const lit =
            ((beam[c] as number) * 1.5 * sunny + (shed[c] as number) * 1.3) *
            (kinds.foam[c] as number);
          moving.light.push(lerp(lit, kinds.glow[c] as number, alive * 0.8));
        }
        continue;
      }
      moving.most.push(1 - haze * 0.6);
      moving.turn.push(spark * 97);
      for (let c = 0; c < 3; c++) {
        const thrown =
          flame > glitter
            ? (kinds.molten[c] as number) * 0.7
            : (beam[c] as number) * (0.7 + glitter * 0.6);
        moving.light.push(stirred ? (kinds.glow[c] as number) : (hue[c] as number) + thrown);
      }
    }
  }
}

/** Works out the inks of rows `from` to `to` of the rolling sea, once the picture is whole. */
export function gatherSwell(
  rgb: Float32Array,
  from: number,
  to: number,
  sea: Sea,
  still: Uint8Array,
  swell: Swell,
  seconds: number,
) {
  const { eye, seen, lights } = sea;
  const { width, horizon } = eye;
  const { row, readSpot, lightSpot } = reader(sea);
  swell.eye = eye;
  for (let y = Math.max(from, horizon); y < to; y++) {
    const along = row(y);
    if (!along.rolls) continue;
    for (let x = 0; x < width; x++) {
      const at = y * width + x;
      if (still[at] || (seen.far[at] as number) > 0) continue;
      readSpot(x, y, along);
      if (bed.isle > -0.2 || spot.sheltered > 0.7) continue;
      const n = join(swell, at, spot.turns, spot.steeps);
      const most = swell.most[n] as number;
      // Whatever has been laid over the water since it was painted stays on it as it rolls.
      const now = standing(eye, spot.z, spot.across, spot.turns, spot.steeps, seconds);
      lightSpot(rgb, now.x, now.z, now.high);
      const laid = seenAs.hue.map((value, c) => (rgb[at * 3 + c] as number) - value);
      for (const [face, [tilt, high]] of FACES.entries()) {
        lightSpot(rgb, tilt * most * LEAN_X, tilt * most * LEAN_Z, high);
        const [r, g, b] = seenAs.hue.map((value, c) => Math.max(0, value + (laid[c] as number)));
        swell.inks[n * FACES.length + face] = lights.ink(
          r as number,
          g as number,
          b as number,
          x,
          y,
        );
      }
    }
  }
}

/** Lays the land's own image on the calm water before it, broken by ripples, in columns `from`
 * to `to`. */
export function mirrorLand(
  rgb: Float32Array,
  from: number,
  to: number,
  { eye, seen, land, reefPlace, reefAge }: Sea,
) {
  const { width, height, focal, horizon, ahead, up } = eye;
  const reef = reefAt(reefAge);
  if (reef.made <= 0) return;
  const taken = new Uint8Array(height);
  for (let x = from; x < to; x++) {
    taken.fill(0);
    let was = 0;
    let deepest = 0;
    // Up the column, so what stands nearer takes its place in the water first.
    for (let y = height - 1; y >= 0; y--) {
      const at = y * width + x;
      const far = seen.far[at] as number;
      if (far <= 0) continue;
      const shore = horizon + (focal * up) / far;
      const row = Math.min(height - 1, Math.round(shore * 2 - y));
      const from = Math.abs(far - was) < 0.5 ? deepest + 1 : Math.ceil(shore);
      was = far;
      deepest = row;
      for (let down = from; down <= row; down++) {
        const to = down * width + x;
        if (taken[down] || (seen.far[to] as number) > 0) continue;
        taken[down] = 1;
        const z = (focal * up) / (down + 0.5 - horizon);
        const k = (((x + 0.5 - ahead) / focal) * z - reefPlace.aside) / CELL + MIDDLE;
        const j = (z - reefPlace.back) / CELL + MIDDLE;
        const out = inside(k, j) ? read(land.shore, k, j) : 9;
        const share =
          0.5 *
          reef.made *
          smooth(0, -0.6, out) *
          smooth(0.25, 0.6, grain(k * 0.9, down * 5.3)) *
          smooth(70, 0, down - shore);
        if (share < 0.02) continue;
        for (let c = 0; c < 3; c++)
          rgb[to * 3 + c] = lerp(rgb[to * 3 + c] as number, rgb[at * 3 + c] as number, share);
      }
    }
  }
}
