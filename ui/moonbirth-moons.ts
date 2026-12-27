import { pixelArt } from "@matter/ui";
import type { createImpact } from "./moonbirth-impact.ts";
import { type Inks, TONES } from "./moonbirth-inks.ts";
import { grained, type Maps, noise3, spot, unfold } from "./moonbirth-maps.ts";
import { type Marks, stirring } from "./moonbirth-stir.ts";
import { CLASH, MADE, MOON, type Moment, STRUCK, TOUCH } from "./moonbirth-story.ts";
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
  /** How far something else has taken over from it, which has no rim where this has. */
  gone: number;
}

/** Where a place in space is, as the eye sees it. */
export const seenFrom = (view: View, p: Vector): Vector => {
  const [x, y, z] = turned(view.turn, p);
  return [x + view.earth[0], y + view.earth[1], z + view.earth[2]];
};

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

/** From when the other world leaves its place in the sky for the way it falls in the run. */
const FALLS = 7.2;
/** Whether the balls of an hour need the run. */
export const falls = ({ hour }: Moment) => hour > FALLS && hour < MADE;
type Run = ReturnType<typeof createImpact>;
/** How wide the other world is as a ball, and as the skin round its bodies, in Earth radii. */
const [OWN, SKINNED] = [0.545, 0.62];
/** From how far out it seems to fall, in the run's time, on a wide stage and on a small one: from
 * farther it would come in from past the picture's edge. */
const [NEARBY, NEARER] = [0.6, 0.5];

/** How much of a ball, by the square of its radius, is the rim that moves as it is taken over. */
export const RIM = 0.2;

/** Where the balls stand high in the picture, and what they are measured by. */
const stands = (view: View, small: boolean) => ({
  across: small ? 0.72 : 0.79,
  down: small ? 0.17 : 0.24,
  span: small ? view.width * 1.28 : Math.min(view.height, view.width * 0.8),
});

/** Where the other world is as it comes, seen by the eye: from where the last day's Moon was lost
 * down to where the run has it as they touch. */
export function comesAt(hour: number, view: View, run: Run | undefined, small: boolean): Vector {
  const { across, down, span } = stands(view, small);
  const place = toward(view, across, down, (OWN * view.lens) / (MOON.coming(hour) * span));
  if (!run) return place;
  const time = Math.min(0, CLASH(Math.max(8.2, hour)));
  const most = small ? NEARER : NEARBY;
  const real = seenFrom(view, run.theia(most * (Math.exp(time / most) - 1)));
  return between(place, real, smooth(FALLS, TOUCH, hour));
}
/** How wide it seems then, in Earth radii. */
export const comesWide = (hour: number) => mix(OWN, SKINNED, smooth(FALLS, STRUCK, hour));
/** What the other world is like on its way. */
export const comer = (hour: number) => ({
  heat: 0.5 + 0.12 * smooth(6, 9, hour),
  open: 0.1 + 0.12 * smooth(7, 8.9, hour),
  scars: 0.5,
});
export type Skin = ReturnType<typeof comer>;

/** What the ground of a ball is like at a place, after `groundAt`: its grain, how high it is, its
 * craters, how near a crack is, and how hot it shines. */
export const ground = { fine: 0, high: 0, scar: 0, edge: 0, melt: 0 };
/** Looks at the ground of a ball at a place of the maps. On a small ball, less `sharp`, the finest
 * cracks would only be noise. */
export function groundAt(maps: Maps, u: number, v: number, skin: Skin, sharp: number) {
  const { read } = maps;
  const fine = grained(u * 1.3, v * 1.3);
  const plates = maps.plate.get();
  const chip = mix(0.3, read(maps.chip.get().crack, u, v), sharp);
  const plate = read(plates.crack, u, v);
  const high = read(maps.land.get(), u, v);
  const spread =
    0.6 * clamp(0.5 + 1.6 * (high - 0.5)) +
    0.4 * mix(0.5, (plates.own[maps.at(u, v)] as number) / 255, sharp);
  const open = skin.open * 1.5 - 0.25 - (spread - 0.5) * 0.9;
  const edge = Math.min(plate * 1.5, 0.12 + chip * 0.8);
  const gap = Math.max(0, open) * 0.8 + 0.02;
  const bare = open > 0.9 ? 1 : 1 - smooth(gap * 0.5, gap * 1.15 + 0.05, edge);
  ground.fine = fine;
  ground.high = high;
  ground.scar = skin.scars > 0 ? read(maps.crater.get(), u, v) - 0.5 : 0;
  ground.edge = edge;
  ground.melt =
    skin.heat *
    clamp(skin.open * 2.4) *
    (bare * (1 + 0.25 * fine * sharp + 0.3 * (chip - 0.3) - 0.6 * smooth(0.3, 0.75, spread)) +
      (1 - bare) * 0.45 * Math.exp(-edge / 0.16));
}
/** How high the ground stands there, in pixels, on a ball so many wide. */
export const riseOf = (scars: number, pale: number, near: number) =>
  (0.05 * ground.high +
    0.06 * ground.scar * scars +
    0.01 * ground.fine +
    0.02 * Math.min(0.3, ground.edge) * (1 - pale)) *
  near;
/** How much more of the Sun a slope takes than the flat, by how high the places before it stood. */
export const slopeOf = (rise: number, last: number, above: number, [sx, sy]: Vector) =>
  Number.isNaN(last) || Number.isNaN(above)
    ? 0
    : Math.max(-0.7, Math.min(0.9, 1.5 * ((rise - last) * -sx + (rise - above) * sy)));
export const dayOn = (facing: number, slope: number) =>
  clamp(facing * 1.6 + 0.02) ** 0.8 * (1 + slope);
/** How light rock is of itself. */
export const rockOf = () => 0.2 + 0.22 * ground.high + 0.05 * ground.fine;
/** From what width in pixels on a ball's finest cracks begin to show. */
export const sharpness = (near: number) => smooth(20, 160, near);

/** The balls beside the Earth at an hour: the world that is coming, then the clumps and the Moon. */
export function ballsAt(now: Moment, view: View, run: Run | undefined, small: boolean): Ball[] {
  const { hour } = now;
  const world = back(view.turn);
  const { across, down, span } = stands(view, small);
  if (hour < MADE)
    return [
      {
        ...comer(hour),
        at: comesAt(hour, view, run, small),
        wide: comesWide(hour),
        skin: world,
        // As the last day ends it is as pale as the Moon it follows on from.
        pale: smooth(5.4, 2.4, hour),
        shines: 1 + 1.3 * smooth(5.4, 2.4, hour),
        ember: 0,
        lump: false,
        rough: 0,
        gone: smooth(STRUCK, MADE, hour),
      },
    ];
  const balls: Ball[] = [];
  if (hour > 12.4) {
    const leaves = smooth(16.6, 20, hour);
    for (const [n, { far, turn, wide, tone }] of clumpsAt(hour, now.round).entries()) {
      if (wide < 0.004) continue;
      let at = seenFrom(view, [far * Math.cos(turn), far * Math.sin(turn), 0]);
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
        gone: 0,
      });
    }
  }
  return balls.sort((a, b) => b.at[2] - a.at[2]);
}

/** Paints balls a row at a time into light. */
export function createBalls(inks: Inks, maps: Maps, width: number, height: number) {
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
    const sharp = sharpness(near);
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
        ball.wide ** 2 *
          (ball.gone * RIM +
            ball.rough *
              noise3(((x - middle) / near) * 1.7 + 50 * ball.wide, ((y - 0.5) / near) * 1.7, 3))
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
      groundAt(maps, u, v, ball, sharp);
      const { fine, high, scar, melt } = ground;
      const toEarth = (nx * ex + ny * ey + nz * ez) / away;
      const rise = riseOf(ball.scars, ball.pale, near);
      const slope = slopeOf(rise, last, above, now.sun);
      last = rise;
      heights[x] = rise;
      const facing = nx * sx + ny * sy + nz * sz;
      const day = dayOn(facing, slope);
      // The Moon's old seas of lava stay darker than its hills.
      const sea = smooth(0.52, 0.42, high + 0.03 * fine);
      const white = mix(rockOf(), 1.05 - 0.45 * sea + 0.1 * fine + 0.1 * scar, ball.pale);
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
