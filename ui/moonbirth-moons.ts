import { pixelArt } from "@matter/ui";
import { type createImpact, FIRST } from "./moonbirth-impact.ts";
import { type Inks, TONES } from "./moonbirth-inks.ts";
import {
  chipMap,
  craterMap,
  grained,
  landMap,
  noise3,
  plateMap,
  read,
  spot,
  unfold,
  WIDE,
} from "./moonbirth-maps.ts";
import { type Marks, stirring } from "./moonbirth-stir.ts";
import { CLASH, MOON, type Moment } from "./moonbirth-story.ts";
import { back, clamp, type Turn, turned, type Vector, type View } from "./moonbirth-view.ts";
import { smooth } from "./scene-noise.ts";

const { hash } = pixelArt;
const mix = (a: number, b: number, by: number) => a + (b - a) * by;

/** Where the Moon goes round when it is made, in Earth radii, just past where the Earth would tear
 * it apart; and how far round from straight behind the Earth it stands, as the eye goes round
 * with it. */
export const LANE = 3.7;
const ASIDE = 0.5;

/** Something in the ring that gathers the grains about it: how far out it goes round, how far
 * from the Moon, how wide it grows, when it begins and when the Moon takes it in. */
interface Clump {
  out: number;
  ahead: number;
  wide: number;
  begins: number;
  ends: number;
}
const MOONLETS = 34;
/** The Moon, first, and those it takes in: most lie near it, none evenly. */
export const CLUMPS: readonly Clump[] = [
  { out: LANE, ahead: 0, wide: 0.27, begins: 12.5, ends: 99 },
  ...Array.from({ length: MOONLETS }, (_, n) => {
    const [a, b, c, d] = [hash(n, 3), hash(n, 17), hash(n, 29), hash(n, 41)];
    return {
      out: 2.75 + 1.75 * a,
      ahead: (b - 0.5) * 5.6,
      wide: n < 15 ? 0.035 + 0.1 * c ** 2.2 : 0.016 + 0.03 * c,
      begins: 12.4 + 0.9 * d,
      ends: 14 + 1.7 * (0.3 * a + 0.7 * hash(n, 53)),
    };
  }),
];

export interface Placed {
  far: number;
  turn: number;
  wide: number;
  tone: number;
}
/** Where the clumps are at an hour, as the eye goes round by `round`; one the Moon has taken in
 * is where the Moon is. */
export function clumpsAt(hour: number, round: number): Placed[] {
  const own = round - ASIDE;
  return CLUMPS.map(({ out, ahead, wide, begins, ends }, n) => {
    const grown = n ? smooth(begins, begins + 1.3, hour) : MOON.grown(hour);
    const joined = smooth(ends - 0.55, ends, hour);
    // What goes round nearer goes faster, and gains on the Moon.
    const drift = ahead - 0.34 * (hour - 13.4) * (LANE - out);
    return {
      far: mix(out, LANE, joined),
      turn: own + drift * (1 - joined),
      wide: joined >= 1 ? 0 : wide * grown,
      tone: MOON.heat(hour) - 0.06 * hash(n, 5),
    };
  });
}

/** A ball in space as the eye sees it. */
export interface Ball {
  /** Where its middle is: right, up and away. */
  at: Vector;
  wide: number;
  /** Turns what the eye sees to the ball's own ground. */
  skin: Turn;
  /** How hot it is within, how much of its skin is open, how pale and how scarred it is. */
  heat: number;
  open: number;
  pale: number;
  scars: number;
  /** How strongly the Sun shows on it: a small far one would be lost. */
  shines: number;
  /** Light of the hot Earth on it, and toward the Earth. */
  ember: number;
  /** Whether it is but a lump of the ring: dark, and lit by the hot Earth. */
  lump: boolean;
  /** How far from round it is. */
  rough: number;
  /** Shown only at so many places in all, while something else takes over from it. */
  share: number;
}

/** What stands where on the picture: a place as shares of it, and how far off, as a place in space. */
const toward = (view: View, across: number, down: number, far: number): Vector => [
  (((across - 0.5) * view.width) / view.lens) * far,
  (((0.5 - down) * view.height) / view.lens) * far,
  far,
];
const between = (a: Vector, b: Vector, by: number): Vector => [
  mix(a[0], b[0], by),
  mix(a[1], b[1], by),
  mix(a[2], b[2], by),
];

/** The balls beside the Earth at an hour: the world that is coming, then the clumps and the Moon. */
export function ballsAt(
  now: Moment,
  view: View,
  impact: ReturnType<typeof createImpact>,
  small: boolean,
): Ball[] {
  const { hour } = now;
  const world = back(view.turn);
  const seen = (p: Vector): Vector => {
    const [x, y, z] = turned(view.turn, p);
    return [x + view.earth[0], y + view.earth[1], z + view.earth[2]];
  };
  const [across, down] = small ? [0.72, 0.17] : [0.79, 0.24];
  const span = small ? view.width * 1.28 : Math.min(view.height, view.width * 0.8);
  if (hour < 9) {
    const share = 1 - smooth(8.75, 8.95, hour);
    if (share <= 0) return [];
    // It comes in on the way it fell in the run, and before that from where the last day's Moon
    // was lost.
    const [p, q] = [impact.theia(FIRST), impact.theia(FIRST + 0.2)];
    const t = CLASH(Math.max(8.2, hour));
    const late = t < FIRST ? (t - FIRST) / 0.2 : 0;
    const at = t < FIRST ? between(p, q, late) : impact.theia(t);
    const px = MOON.coming(hour) * span;
    const far = (0.545 * view.lens) / px;
    const place = between(toward(view, across, down, far), seen(at), smooth(7.6, 8.7, hour));
    return [
      {
        at: place,
        wide: 0.545,
        skin: world,
        heat: 0.5 + 0.12 * smooth(6, 9, hour),
        open: 0.1 + 0.12 * smooth(7, 8.9, hour),
        // At midnight it is as pale as the Moon it follows on from.
        pale: smooth(5.4, 2.4, hour),
        scars: 0.5,
        shines: 1 + 1.3 * smooth(5.4, 2.4, hour),
        ember: 0,
        lump: false,
        rough: 0,
        share,
      },
    ];
  }
  const balls: Ball[] = [];
  if (hour > 12.4) {
    const leaves = smooth(16.6, 20, hour);
    for (const [n, { far, turn, wide, tone }] of clumpsAt(hour, now.round).entries()) {
      if (wide < 0.004) continue;
      let at = seen([far * Math.cos(turn), far * Math.sin(turn), 0]);
      // Drawn larger than it is, as a long lens would have it.
      let size = wide * 1.42;
      if (!n && leaves > 0) {
        const px = MOON.leaving(hour) * span;
        const off = (0.27 * view.lens) / px;
        at = between(at, toward(view, across, down, off), leaves);
        size = mix(size, 0.27, leaves);
      }
      balls.push({
        at,
        wide: size,
        skin: world,
        heat: tone,
        open: n ? 0.8 : MOON.open(hour),
        pale: n ? 0 : MOON.pale(hour),
        scars: n ? 0 : smooth(16, 18, hour),
        shines: 1 + 1.3 * smooth(22.5, 24, hour),
        ember: 0.5 * now.heat * smooth(18, 15, hour),
        lump: n > 0,
        rough: n ? 0.45 : 0.7 * (1 - MOON.grown(hour)),
        share: 1,
      });
    }
  }
  return balls.sort((a, b) => b.at[2] - a.at[2]);
}

/** Paints balls a row at a time into light. */
export function createBalls(inks: Inks, width: number, height: number) {
  const { lights, heat } = inks;
  // How high each ball's ground stood in the row above.
  const risen = CLUMPS.map(() => new Float32Array(width).fill(Number.NaN));
  return function row(
    light: Float32Array,
    y: number,
    view: View,
    now: Moment,
    ball: Ball,
    which: number,
    deep: Float32Array,
    marks: Marks,
    balls: Uint8Array,
  ) {
    const heights = risen[which] as Float32Array;
    const [plates, chips, land, craters] = [
      plateMap.get(),
      chipMap.get(),
      landMap.get(),
      craterMap.get(),
    ];
    const [bx, by, bz] = ball.at;
    const { lens } = view;
    const dy = (height / 2 - y - 0.5) / lens;
    const near = (ball.wide / bz) * lens;
    if (Math.abs(height / 2 - (by / bz) * lens - y) > near * 1.1 + 2) return;
    const middle = (bx / bz) * lens + width / 2;
    const [from, to] = [
      Math.max(0, Math.floor(middle - near * 1.1 - 2)),
      Math.min(width, Math.ceil(middle + near * 1.1 + 2)),
    ];
    const own = bx * bx + by * by + bz * bz - ball.wide ** 2;
    const [sx, sy, sz] = now.sun;
    const [k0, k1, k2] = ball.skin;
    const [ex, ey, ez] = [view.earth[0] - bx, view.earth[1] - by, view.earth[2] - bz];
    const away = Math.hypot(ex, ey, ez);
    // On a small ball the finest cracks would only be noise.
    const sharp = smooth(20, 160, near);
    let last = Number.NaN;
    for (let x = from; x < to; x++) {
      const dx = (x + 0.5 - width / 2) / lens;
      const size = dx * dx + dy * dy + 1;
      const along = (dx * bx + dy * by + bz) / size;
      const over = along * along - own / size;
      const above = heights[x] as number;
      heights[x] = Number.NaN;
      if (
        over <=
          ball.rough *
            ball.wide ** 2 *
            noise3(((x - middle) / near) * 1.7 + 50 * ball.wide, ((y - 0.5) / near) * 1.7, 3) ||
        (ball.share < 1 && hash(x, y) > ball.share)
      ) {
        last = Number.NaN;
        continue;
      }
      const t = along - Math.sqrt(over);
      if (t > (deep[x] as number)) continue;
      const [nx, ny, nz] = [
        (dx * t - bx) / ball.wide,
        (dy * t - by) / ball.wide,
        (t - bz) / ball.wide,
      ];
      unfold(
        k0[0] * nx + k0[1] * ny + k0[2] * nz,
        k1[0] * nx + k1[1] * ny + k1[2] * nz,
        k2[0] * nx + k2[1] * ny + k2[2] * nz,
      );
      const { u, v } = spot;
      const fine = grained(u * 1.3, v * 1.3);
      const chip = mix(0.3, read(chips.crack, u, v), sharp);
      const plate = read(plates.crack, u, v);
      const high = read(land, u, v);
      const scar = ball.scars > 0 ? read(craters, u, v) - 0.5 : 0;
      const spread =
        0.6 * clamp(0.5 + 1.6 * (high - 0.5)) +
        0.4 * mix(0.5, (plates.own[(v | 0) * WIDE + (u | 0)] as number) / 255, sharp);
      const open = ball.open * 1.5 - 0.25 - (spread - 0.5) * 0.9;
      const edge = Math.min(plate * 1.5, 0.12 + chip * 0.8);
      const gap = Math.max(0, open) * 0.8 + 0.02;
      const bare = open > 0.9 ? 1 : 1 - smooth(gap * 0.5, gap * 1.15 + 0.05, edge);
      const live = clamp(ball.open * 2.4);
      const melt =
        ball.heat *
        live *
        (bare * (1 + 0.25 * fine * sharp + 0.3 * (chip - 0.3) - 0.6 * smooth(0.3, 0.75, spread)) +
          (1 - bare) * 0.45 * Math.exp(-edge / 0.16));
      const toEarth = (nx * ex + ny * ey + nz * ez) / away;
      const rise =
        (0.05 * high +
          0.06 * scar * ball.scars +
          0.01 * fine +
          0.02 * Math.min(0.3, edge) * (1 - ball.pale)) *
        near;
      const slope =
        Number.isNaN(last) || Number.isNaN(above)
          ? 0
          : Math.max(-0.7, Math.min(0.9, 1.5 * ((rise - last) * -sx + (rise - above) * sy)));
      last = rise;
      heights[x] = rise;
      const facing = nx * sx + ny * sy + nz * sz;
      const day = clamp(facing * 1.6 + 0.02) ** 0.8 * (1 + slope);
      // The Moon's old seas of lava stay darker than its hills.
      const sea = smooth(0.52, 0.42, high + 0.03 * fine);
      const white = mix(
        0.2 + 0.22 * high + 0.05 * fine,
        1.05 - 0.45 * sea + 0.1 * fine + 0.1 * scar,
        ball.pale,
      );
      const low = Math.max(0, toEarth) * ball.ember;
      const tone = ball.lump
        ? 0.2 * melt + 1.1 * ball.ember * Math.max(0, toEarth + 0.3 * (high - 0.5)) ** 1.5
        : melt;
      const h = ((TONES * clamp(tone)) | 0) * 3;
      const at = x * 3;
      const lit = day * white * ball.shines;
      for (let k = 0; k < 3; k++)
        light[at + k] =
          lit * mix(lights.rock[k] as number, lights.silver[k] as number, ball.pale) +
          low * 0.35 * (lights.dusk[k] as number) * (0.7 + 0.5 * high + 0.3 * slope) +
          (heat[h + k] as number);
      deep[x] = t;
      balls[x] = 1;
      marks.cloud[x] = 0;
      marks.shine[x] = 0;
      marks.lives[x] = 0;
      // Melt glows and dims; a lump tumbles, and what light it has comes and goes.
      marks.stir[x] =
        tone > 0.12
          ? stirring(x * 1.4, y * 1.4, 17, ball.lump ? 0.7 : 0.8 * smooth(0.12, 0.4, tone))
          : 0;
    }
  };
}
