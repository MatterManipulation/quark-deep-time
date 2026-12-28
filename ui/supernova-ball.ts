import { smooth } from "./scene-noise.ts";
import type { Steps } from "./steps.ts";
import type { Moment } from "./supernova-day.ts";
import { noise3, slope, turned3, turnedValue3, value3 } from "./supernova-noise.ts";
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

/** How many moments of its boiling the face of the ball is worked out for. */
const BOILS = 3;
/** How many ticks one of them takes to become the next. */
const LASTS = 420;
/** How far its glow reaches, in its own radii. */
const GLOW = 5;
/** How far beyond its mean edge the ball may reach. */
const REACH = 1.08;

/** The face as the eye sees it, on a square of so many parcels a `side`. */
export interface Face {
  side: number;
  /** How hot its gas is, 0 in the dark lanes to about 1.2, at each moment. */
  heat: Float32Array[];
  /** When the light breaks through each part of it, 0 to 1. */
  first: Float32Array;
  /** How far its edge lies from the middle in each direction. */
  edge: Float32Array;
  /** How far each part is from where the last giant cell wells up. */
  cell: Float32Array;
  /** Once it is tired, how deep each part lies in a dark lane, and how it glows between them. */
  lanes: Float32Array;
  embers: Float32Array;
}
/** Where the last giant cell wells up, seen from the eye. */
const CELL = [0.3, -0.36, 0.883] as const;
/** Where the dust of the plume it lets go comes to lie before the face. */
const VEILED = [0.62, -0.62] as const;
/** How many directions the edge is worked out for. */
const ROUND = 720;

/** How a place on the face is once the star is tired: how deep in a dark lane it is, and how
 * brightly it still glows between them. Both have grain of every size. */
function tiredAt(x: number, y: number, z: number): [lane: number, ember: number] {
  turned3(x * 3.3, y * 3.3, z * 3.3, 144);
  const a = x + 0.07 * (slope[0] as number);
  const b = y + 0.07 * (slope[1] as number);
  const c = z + 0.07 * (slope[2] as number);
  let creases = 0.45 * turnedValue3(a * 1.6, b * 1.6, c * 1.6, 145);
  let mounds = 0.5 * turnedValue3(a * 3.1, b * 3.1, c * 3.1, 158);
  let size = 1;
  for (let octave = 0; octave < 6; octave++) {
    const often = 2.7 * 2.07 ** octave;
    const own = Math.abs(turnedValue3(a * often, b * often, c * often, 146 + octave));
    creases += size * (0.17 - own);
    // Finer and elsewhere in the noise, or every ember would fill the room between two lanes.
    mounds +=
      size *
      (Math.abs(turnedValue3(b * often * 1.9, c * often * 1.9, a * often * 1.9, 152 + octave)) -
        0.17);
    size *= 0.7;
  }
  return [smooth(-0.05, 0.42, creases), smooth(-0.22, 0.36, mounds)];
}

/** Works out the star's face as it boils. */
export function* faceInSteps(side: number): Steps<Face> {
  const heat = Array.from({ length: BOILS }, () => new Float32Array(side * side));
  const first = new Float32Array(side * side);
  const cell = new Float32Array(side * side);
  const lanes = new Float32Array(side * side);
  const embers = new Float32Array(side * side);
  for (let row = 0; row < side; row++) {
    for (let k = 0; k < side; k++) {
      const x = ((k + 0.5) / side) * 2 - 1;
      const y = ((row + 0.5) / side) * 2 - 1;
      const flat = x * x + y * y;
      if (flat > 1.02) continue;
      const z = Math.sqrt(Math.max(0, 1 - flat));
      const i = row * side + k;
      for (let boil = 0; boil < BOILS; boil++) {
        // Round a circle in time, so that the last moment runs into the first.
        const turn = (boil / BOILS) * Math.PI * 2;
        const [tx, ty] = [0.16 * Math.cos(turn), 0.16 * Math.sin(turn)];
        const bend = 0.32;
        noise3(x * 2.3 + tx, y * 2.3 + ty, z * 2.3, 100);
        const wx = x + bend * (slope[0] as number) * 0.5;
        const wy = y + bend * (slope[1] as number) * 0.5;
        const wz = z + bend * (slope[2] as number) * 0.5;
        // Gas wells up in mounds, a few of them giant, and sinks along the creases between.
        const giant = value3(wx * 1.15 + tx + 4, wy * 1.15 + ty, wz * 1.15, 101);
        let mounds = 0;
        let size = 1;
        for (let octave = 0; octave < 6; octave++) {
          const often = 2.1 * 2.05 ** octave;
          const own = Math.abs(
            value3(
              wx * often + tx * (octave + 1) * 1.4,
              wy * often + ty * (octave + 1) * 1.4,
              wz * often,
              102 + octave,
            ),
          );
          mounds += size * (Math.min(0.42, own) - 0.16);
          size *= 0.7;
        }
        (heat[boil] as Float32Array)[i] = Math.max(0.02, 0.48 + 0.85 * giant + 1.3 * mounds);
      }
      noise3(x * 3 + 7, y * 3, z * 3, 110);
      const [a, b, c] = [
        x + 0.12 * (slope[0] as number),
        y + 0.12 * (slope[1] as number),
        z + 0.12 * (slope[2] as number),
      ];
      let knots = 0;
      let size = 1;
      for (let octave = 0; octave < 5; octave++) {
        const often = 3.1 * 2 ** octave;
        knots += size * (0.32 - Math.abs(value3(a * often, b * often, c * often, 111 + octave)));
        size *= 0.62;
      }
      const clots = smooth(-0.42, 0.62, knots + 0.5 * value3(a * 1.9, b * 1.9, c * 1.9, 119));
      cell[i] =
        Math.hypot(a - CELL[0], b - CELL[1], c - CELL[2]) +
        0.16 * value3(a * 4.3, b * 4.3, c * 4.3, 121) +
        0.07 * value3(a * 11, b * 11, c * 11, 122);
      const [lane, ember] = tiredAt(x, y, z);
      lanes[i] = lane;
      embers[i] = ember;
      const from = Math.hypot(x + 0.35, y + 0.5, z - 0.72);
      first[i] = Math.min(
        1,
        Math.max(
          0,
          from * 0.42 + 0.5 * value3(a * 2.2, b * 2.2, c * 2.2, 120) + 0.12 - 0.12 * clots,
        ),
      );
    }
    yield;
  }
  const edge = Float32Array.from({ length: ROUND }, (_, k) => {
    const turn = (k / ROUND) * Math.PI * 2;
    const [x, y] = [Math.cos(turn), Math.sin(turn)];
    let out = 0;
    for (let octave = 0; octave < 5; octave++) {
      const f = 1.6 * 2 ** octave;
      out += value3(x * f + 3, y * f, 0.4, 130 + octave) * 0.6 ** octave;
    }
    return 1 + 0.055 * out;
  });
  return { side, heat, first, edge, cell, lanes, embers };
}

/** The same fire as ink on paper, where thin ink would be pale rather than dark: it covers the
 * paper `solid`ly, deep red where the fire is dim, and gives way to gold where it is hot. */
export function onPaper(solid: number, ember: number, gold: number): [number, number] {
  const heat = 1 - Math.exp(-0.75 * ember - 0.7 * gold);
  const thick = solid * (1.5 + 2.2 * (2 * heat - 1) ** 2);
  const share = heat * heat * (3 - 2 * heat);
  return [thick * (1 - share), thick * share];
}

/** Lays the star's own light on rows `from` to `to`, over whatever is there, and the glow round
 * it and the blast that follows. */
export function shineBall(
  /** Only wanted while it is still a star's. */
  face: Face | undefined,
  from: number,
  to: number,
  moment: Moment,
  tick: number,
  lens: Lens,
  radius: number,
  isPaper: boolean,
  { width, levels }: Light,
) {
  const { wide, high, light } = levels[0] as Level;
  const glow =
    moment.solid *
    Math.max(moment.breaks, 0.6 * moment.red) *
    smooth(0.6, 0.2, radius / Math.sqrt(width * high));
  const reach = radius * (glow > 0 ? GLOW : REACH);
  const [top, foot] = [
    Math.max(from, Math.floor(lens.y - reach)),
    Math.min(to, Math.ceil(lens.y + reach)),
  ];
  const [left, right] = [
    Math.max(0, Math.floor(lens.x - reach)),
    Math.min(width, Math.ceil(lens.x + reach)),
  ];
  const { torn, red, breaks, wells, welling, tires } = moment;
  // How far it still stands apart from what was there before.
  const stirs = Math.min(1, wells * 4) * smooth(8.45, 7.9, moment.hour);
  const at = ((tick % (LASTS * BOILS)) / LASTS + BOILS) % BOILS;
  const [now, then] = [Math.floor(at), (Math.floor(at) + 1) % BOILS];
  const by = smooth(0, 1, at - now);
  const pick = (from: Float32Array, u: number, v: number) => {
    const [xi, yi] = [Math.min(side - 2, u | 0), Math.min(side - 2, v | 0)];
    const [fx, fy] = [u - xi, v - yi];
    const i = yi * side + xi;
    return (
      ((from[i] as number) * (1 - fx) + (from[i + 1] as number) * fx) * (1 - fy) +
      ((from[i + side] as number) * (1 - fx) + (from[i + side + 1] as number) * fx) * fy
    );
  };
  const { side = 0, heat: boils = [] } = face ?? {};
  const [a, b] = [boils[now] as Float32Array, boils[then] as Float32Array];
  for (let y = top; y < foot; y++)
    for (let x = left; x < right; x++) {
      const [dx, dy] = [x + 0.5 - lens.x, y + 0.5 - lens.y];
      const far = Math.sqrt(dx * dx + dy * dy) / radius;
      const o = (y * wide + x) * KINDS;
      if (glow > 0 && far < GLOW) {
        const soft = glow * 0.5 * Math.exp(-1.5 * far) * (1 - far / GLOW);
        light[o + EMBER] = (light[o + EMBER] as number) + soft;
        light[o + GOLD] = (light[o + GOLD] as number) + soft * Math.exp(-0.8 * far);
      }
      if (!face || far > REACH) continue;
      const turn = (Math.atan2(dy, dx) / (Math.PI * 2) + 1) % 1;
      const k = Math.floor(turn * ROUND) % ROUND;
      const own = far / (face.edge[k] as number);
      const soft = 1.4 / radius + 0.012;
      const solid = moment.solid * (1 - torn) * smooth(1 + soft * 0.4, 1 - soft, own);
      if (solid <= 0) continue;
      const inside = Math.min(0.995, own);
      const [px, py] = [(dx / radius / far) * inside, (dy / radius / far) * inside];
      const [u, v] = [(px * 0.5 + 0.5) * side - 0.5, (py * 0.5 + 0.5) * side - 0.5];
      const rise = Math.sqrt(1 - inside * inside);
      let heat: number;
      if (stirs > 0) {
        // What wells up pushes what was there aside, and a dark lane forms where they meet.
        const away = pick(face.cell, u, v);
        const [ax, ay] = [px - CELL[0], py - CELL[1]];
        const aside = -0.5 * stirs * Math.exp(-(ax * ax + ay * ay) / (wells * wells + 0.01));
        const [p, q] = [u + (ax * aside * side) / 2, v + (ay * aside * side) / 2];
        const boil = pick(a, p, q) * (1 - by) + pick(b, p, q) * by;
        const within = smooth(wells * 1.05, wells * 0.55, away);
        const lane = Math.exp(-(((away - wells * 1.08) / (0.05 + 0.12 * wells)) ** 2));
        heat = Math.max(
          0.02,
          boil + within * welling * (0.3 + 0.75 * boil) - 0.42 * lane * Math.max(0, welling) * boil,
        );
      } else heat = pick(a, u, v) * (1 - by) + pick(b, u, v) * by;
      if (tires > 0) {
        const lane = pick(face.lanes, u, v);
        const most = smooth(1.5, 0.3, Math.hypot(px - VEILED[0], py - VEILED[1]));
        // Its lanes darken, and between them embers go on glowing where it was dark already.
        const ember = 0.12 + 0.72 * pick(face.embers, u, v);
        heat += tires * 0.85 * most * (1 - lane) * Math.max(0, ember - heat);
        heat *= 1 - tires * (0.12 + 0.62 * lane * (0.45 + 0.55 * most));
      }
      // A star's edge is darker, for there we look along its cooler air.
      const dark = 0.24 + 0.76 * rise ** 0.7;
      const through = smooth(0.02, 0.2, breaks * 1.25 - pick(face.first, u, v));
      const keep = 1 - solid;
      const cool = heat * dark;
      const warm = solid * red * (1 - through);
      const hot = solid * (1 - red) ** 3 * (0.5 + 0.8 * rise);
      // On its way from blue to red it is golden all over.
      const golden = solid * red * (1 - red) * 5 * (0.4 + 0.6 * rise);
      const blaze = solid * through;
      const glows = blaze * 4.6 * (heat * (0.35 + 0.65 * rise)) ** 1.8 * rise;
      let ember = warm * (0.1 + 0.95 * cool) + blaze * (0.12 + 0.75 * heat * (0.4 + 0.6 * rise));
      let gold = warm * 2.6 * Math.max(0, cool - 0.46) + glows;
      if (isPaper) [ember, gold] = onPaper(warm + blaze, ember, gold);
      light[o + EMBER] = (light[o + EMBER] as number) * keep + ember;
      light[o + GOLD] = (light[o + GOLD] as number) * keep + gold + hot * 0.35 + golden;
      light[o + SEA] = (light[o + SEA] as number) * keep;
      light[o + BLUE] = (light[o + BLUE] as number) * keep + hot * 1.5;
    }
}
