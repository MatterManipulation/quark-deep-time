/** How starlight gets about in the star nursery: out from each star, through the gas it
 * sets glowing, and into the dust that stops it, which burns where it does. */

import type { Dust, Form, Newborn } from "./nursery-form.ts";
import type { Steps } from "./nursery-gas.ts";
import { smooth } from "./scene-noise.ts";

export type Color = readonly [r: number, g: number, b: number];
/** The colours a star's light wakes, each from close by to far out: in the gas far behind,
 * in the folds before it, and in dust, from its lit skin to where the light gives out. */
export interface Wakes {
  gas: readonly Color[];
  fold: readonly Color[];
  dust: readonly Color[];
  /** The star's own glow. */
  glow: Color;
}
/** The light of one star where it falls, in full: a box of the stage. */
export interface Beam {
  left: number;
  top: number;
  width: number;
  height: number;
  /** Red, green and blue, in shares of `UNIT`. */
  got: Uint16Array;
}
export const UNIT = 8192;
/** How many rows of light are worked out at a time. An even number, as a rough beam has only
 * every other row. */
const ROWS = 12;
/** How much of what lies behind it mist hides. */
export const VEILS = 0.6;
/** The near folds let this much through where they are thick. */
export const DEEP = 2;

/** How finely a path of colours is cut. */
const SHADES = 255;
/** A path of colours, mixed ahead: red, green and blue for each step along it. */
const mixed = (path: readonly Color[]) =>
  Float32Array.from({ length: (SHADES + 1) * 3 }, (_, i) => {
    const place = (Math.floor(i / 3) / SHADES) * (path.length - 1);
    const n = Math.min(path.length - 2, Math.floor(place));
    const from = (path[n] as Color)[i % 3] as number;
    return from + (((path[n + 1] as Color)[i % 3] as number) - from) * (place - n);
  });

/** Fills in a picture of which only every other pixel of every other row is there. */
const fill = (got: Uint16Array, width: number, height: number) => {
  const row = width * 3;
  for (let y = 0; y < height; y += 2)
    for (let n = y * row + 3, end = (y + 1) * row; n < end; n += 6)
      for (let c = n; c < n + 3; c++) {
        const before = got[c - 3] as number;
        got[c] = n + 3 < end ? (before + (got[c + 3] as number)) / 2 : before;
      }
  for (let y = 1; y < height; y += 2)
    for (let n = y * row, end = n + row; n < end; n++) {
      const over = got[n - row] as number;
      got[n] = y + 1 < height ? (over + (got[n + row] as number)) / 2 : over;
    }
};

export function* makeStarlight(form: Form, width: number, height: number) {
  const { unit, dust, far, near } = form;
  // Light is let through at half the size.
  const wide = Math.ceil(width / 2);
  const high = Math.ceil(height / 2);
  /** The pixel of the stage that a place at half the size stands for. */
  const pixel = (i: number) =>
    Math.min(height - 1, Math.floor(i / wide) * 2) * width + Math.min(width - 1, (i % wide) * 2);
  const halved = (make: (i: number) => number) =>
    Float32Array.from({ length: wide * high }, (_, i) => make(pixel(i)));
  const passes: Float32Array[] = [];
  for (const { dense, away } of dust) {
    passes.push(halved((i) => Math.exp((-(dense[i] as number) * (0.34 + 0.5 * away)) / unit)));
    yield;
  }
  // The open gas is shaded by the dust that stands in the midst of it.
  const open = new Float32Array(wide * high).fill(1);
  dust.forEach(({ away }, s) => {
    if (away <= 0) return;
    const pass = passes[s] as Float32Array;
    for (let i = 0; i < open.length; i++)
      open[i] = (open[i] as number) * (pass[i] as number) ** 0.35;
  });
  yield;

  /** From behind it all, the farthest dust cuts the light into shafts. */
  const shafts = new Float32Array(wide * high);
  for (let i = 0; i < shafts.length; i++) {
    if (i % (wide * ROWS) === 0) yield;
    const at = pixel(i);
    const gas =
      Math.max(0, (near.body[at] as number) - 0.3) * 0.12 + (near.edge[at] as number) * 0.1;
    shafts[i] =
      (open[i] as number) * ((passes[0] as Float32Array)[i] as number) * Math.exp(-gas / unit);
  }
  yield;

  /** How much of a star's light gets to each place, in one sweep outward: each has it
   * from the two a step nearer the star. */
  const spread = (pass: Float32Array, sx: number, sy: number, reach: number) => {
    const got = new Float32Array(wide * high);
    const cx = Math.min(wide - 1, Math.max(0, Math.round(sx / 2)));
    const cy = Math.min(high - 1, Math.max(0, Math.round(sy / 2)));
    const end = Math.ceil(reach / 2);
    for (const vy of [-1, 1])
      for (let y = cy, b = 0; y >= 0 && y < high && b <= end; y += vy, b++)
        for (const vx of [-1, 1])
          for (let x = cx, a = 0; x >= 0 && x < wide && a <= end; x += vx, a++) {
            const i = y * wide + x;
            if (a === 0 && b === 0) {
              got[i] = 1;
              continue;
            }
            const by = a >= b ? b / a : a / b;
            let light = (got[a >= b ? i - vx : i - vy * wide] as number) * (1 - by);
            if (by > 0) light += (got[i - vx - vy * wide] as number) * by;
            const past = pass[i] as number;
            got[i] = past > 0.999 ? light : light * past ** Math.sqrt(1 + by * by);
          }
    return got;
  };
  /** How high each sheet's dust stands, at half the size. */
  const heights: Float32Array[] = [];
  for (const { rise } of dust) {
    heights.push(halved((i) => rise[i] as number));
    yield;
  }
  /** Where a sheet's own billows leave it in a star's light, 0–1, in a sweep like the last:
   * each place hands on how steeply the light has to come down to clear all before it. */
  const relief = (tall: Float32Array, sx: number, sy: number, reach: number, above: number) => {
    const got = new Float32Array(wide * high).fill(1);
    const steep = new Float32Array(wide * high).fill(1e3);
    const cx = Math.min(wide - 1, Math.max(0, Math.round(sx / 2)));
    const cy = Math.min(high - 1, Math.max(0, Math.round(sy / 2)));
    const end = Math.ceil(reach / 2);
    for (const vy of [-1, 1])
      for (let y = cy, b = 0; y >= 0 && y < high && b <= end; y += vy, b++)
        for (const vx of [-1, 1])
          for (let x = cx, a = 0; x >= 0 && x < wide && a <= end; x += vx, a++) {
            if (a === 0 && b === 0) continue;
            const i = y * wide + x;
            const by = a >= b ? b / a : a / b;
            let before = (steep[a >= b ? i - vx : i - vy * wide] as number) * (1 - by);
            if (by > 0) before += (steep[i - vx - vy * wide] as number) * by;
            const gone = (Math.sqrt(a * a + b * b) * 2) / unit;
            const own = (above - (tall[i] as number)) / gone;
            // How far under the edge of the shadow it lies, in lengths of the plan.
            const under = (own - before) * gone;
            got[i] = under <= 0 ? 1 : Math.exp(-under / 6);
            steep[i] = Math.min(before, own);
          }
    return got;
  };
  const between = (got: Float32Array, x: number, y: number) => {
    const [hx, hy] = [Math.min(wide - 1.001, x / 2), Math.min(high - 1.001, y / 2)];
    const [cx, cy] = [Math.floor(hx), Math.floor(hy)];
    const [fx, fy] = [hx - cx, hy - cy];
    const i = cy * wide + cx;
    return (
      ((got[i] as number) * (1 - fx) + (got[i + 1] as number) * fx) * (1 - fy) +
      ((got[i + wide] as number) * (1 - fx) + (got[i + wide + 1] as number) * fx) * fy
    );
  };

  /** Everything one star lights, worked out a part at a time. A `rough` one is worked out at
   * half the size, in a quarter of the time, and is a little soft. */
  function* beam(star: number, wakes: Wakes, rough: boolean): Steps<Beam> {
    const step = rough ? 2 : 1;
    const { x: sx, y: sy, kind, size, sheet: own, lean, open: flat } = form.stars[star] as Newborn;
    const great = kind === "great";
    const behind = own < 0;
    // A small star's light reaches as far as it is big.
    const reach = great ? width + height : (kind === "disc" ? 36 + 5 * size : 62 * size) * unit;
    const scale = great ? (behind ? 88 : 115) * unit : reach * 0.3;
    const [left, top] = [Math.max(0, Math.floor(sx - reach)), Math.max(0, Math.floor(sy - reach))];
    const box = {
      left,
      top,
      width: Math.min(width, Math.ceil(sx + reach)) - left,
      height: Math.min(height, Math.ceil(sy + reach)) - top,
    };
    // The star stands a little before the dust, so its light grazes the face we see; from
    // behind, it gets only to the edges and through what is thin.
    const before = behind ? -14 : 58;
    const [dim, haze] = behind ? [0.02, 0.16] : [0.15, 0.1];
    // A disc keeps its star's light from what lies level with it, so it shines out in two fans.
    const [ux, uy] = [Math.cos(lean), Math.sin(lean)];
    const lit: Float32Array[] = [];
    const clear: Float32Array[] = [];
    for (const [s, pass] of passes.entries()) {
      lit.push(spread(pass, sx, sy, reach));
      yield;
      clear.push(relief(heights[s] as Float32Array, sx, sy, reach, Math.abs(before)));
      yield;
    }
    const sky = spread(behind ? shafts : open, sx, sy, reach);
    yield;
    const got = new Uint16Array(box.width * box.height * 3);
    const [gas, fold, skins] = [mixed(wakes.gas), mixed(wakes.fold), mixed(wakes.dust)];
    const [glowRed, glowGreen, glowBlue] = wakes.glow;
    let [red, green, blue] = [0, 0, 0];
    /** Adds so much of the colour at a share of the way along a path. */
    const add = (path: Float32Array, at: number, by: number) => {
      const n = Math.round(Math.min(1, Math.max(0, at)) * SHADES) * 3;
      red += by * (path[n] as number);
      green += by * (path[n + 1] as number);
      blue += by * (path[n + 2] as number);
    };
    const glow = (by: number) => {
      red += by * glowRed;
      green += by * glowGreen;
      blue += by * glowBlue;
    };
    for (let y = top; y < top + box.height; y += step) {
      if ((y - top) % ROWS === 0) yield;
      let n = (y - top) * box.width * 3;
      for (let x = left; x < left + box.width; x += step, n += 3 * step) {
        const [dx, dy] = [sx - x, sy - y];
        const gone = Math.sqrt(dx * dx + dy * dy);
        if (gone >= reach) continue;
        const i = y * width + x;
        const level = kind === "disc" ? Math.abs(dy * ux - dx * uy) / (gone + 1) : 1;
        const fall = great
          ? 1 / (1 + (gone / scale) ** 2)
          : (0.75 *
              (0.25 + 0.75 * smooth(flat * 0.4, flat + 0.4, level)) *
              (1 - gone / reach) ** 1.5) /
            (1 + (gone / scale) ** 2);
        const out = gone / (300 * unit);
        const airy = between(sky, x, y);
        const bloom = great
          ? 1.5 * Math.exp(-gone / (5 * unit)) + 0.5 * Math.exp(-gone / (22 * unit))
          : kind === "buried"
            ? 0.75 * Math.exp(-gone / (9 * size * unit))
            : 0.5 * Math.exp(-gone / (3.5 * unit));
        red = green = blue = 0;
        let through = 1;
        for (let s = dust.length - 1; s >= 0 && through > 0.01; s--) {
          if (!behind && (s + 1 === own || (own === 0 && s === 1))) glow(through * bloom);
          const sheet = dust[s] as Dust;
          const { away } = sheet;
          const fog = sheet.mist[i] as number;
          if (fog > 0.01) {
            add(gas, out, through * fog * fall * (0.22 + 0.68 * airy));
            through *= 1 - fog * VEILS;
          }
          const solid = sheet.hides[i] as number;
          const wisp = sheet.shed[i] as number;
          if (solid <= 0.004 && wisp <= 0.01) continue;
          const here = between(lit[s] as Float32Array, x, y);
          if (wisp > 0.01) add(skins, 0.3 * (1 - here), through * wisp * fall * here * 0.7);
          if (solid <= 0.004) continue;
          const free = between(clear[s] as Float32Array, x, y);
          const [gx, gy] = [sheet.across[i] as number, sheet.down[i] as number];
          const face =
            Math.max(0, gx * dx + gy * dy + before * unit) /
            Math.sqrt((gone * gone + before * before * unit * unit) * (gx * gx + gy * gy + 1));
          // Its skin burns where it is turned to the star, and what light gets deeper shapes
          // the billows behind. What is nearest is seen from its dark side.
          const log = Math.log(here + 1e-9);
          const deep = Math.exp(log * 0.16);
          const seen = through * solid * fall * (away < 0 || !great ? 0.5 : behind ? 1.25 : 1);
          const turned = face * face * (0.2 + 0.8 * free);
          const burns = sheet.burns[i] as number;
          // Where it burns less the fire is shallower too, or it would edge the dust like a hem.
          const skin = Math.exp(log * (behind ? 5.5 - 4.5 * burns : 3.5 - 2.5 * burns));
          add(
            skins,
            0.7 * (1 - Math.sqrt(here)),
            seen * skin * (0.08 + 3 * turned) * (0.12 + 0.88 * burns),
          );
          add(skins, 1 - 0.55 * deep * free, seen * deep * turned * (0.35 + 0.65 * burns));
          // Where it is thin the glow behind it comes through, reddened.
          add(skins, 0.62, seen * (sheet.thin[i] as number) * (0.2 + airy) * 0.35);
          // From behind, its edges are what burns.
          if (behind) add(skins, 0.45, seen * here * (sheet.thin[i] as number) * burns * 1.4);
          through *= 1 - solid;
        }
        if (behind) glow(through * bloom);
        if (through > 0.01) {
          const here = through * fall * (dim + (1 - dim) * airy);
          const cover = near.body[i] as number;
          add(fold, 0.25 + out, here * cover * 1.3);
          add(fold, out, here * (near.edge[i] as number) * 0.7);
          const past = here * Math.exp(-cover * DEEP);
          add(gas, out, past * (haze + 1.2 * (far.body[i] as number)));
          add(gas, out * 0.5, past * (far.edge[i] as number) * 0.5);
        }
        got[n] = Math.min(65535, red * UNIT);
        got[n + 1] = Math.min(65535, green * UNIT);
        got[n + 2] = Math.min(65535, blue * UNIT);
      }
    }
    if (rough) fill(got, box.width, box.height);
    return { ...box, got };
  }

  /** What there is before any star of the day: the gas's own faint glow, and dust in the
   * light of far-off stars overhead. */
  function* cradle(cool: Color, warm: Color, shade: Color): Steps<Beam> {
    const got = new Uint16Array(width * height * 3);
    const sum = new Float32Array(3);
    const add = (color: Color, by: number) => {
      for (let c = 0; c < 3; c++) sum[c] = (sum[c] as number) + by * (color[c] as number);
    };
    for (let i = 0, n = 0; n < got.length; i++, n += 3) {
      if (i % width === 0) yield;
      sum.fill(0);
      let through = 1;
      for (let s = dust.length - 1; s >= 0; s--) {
        const { hides, across, down, mist, away } = dust[s] as Dust;
        const fog = mist[i] as number;
        add(cool, through * fog * 0.11);
        through *= 1 - fog * VEILS;
        const [gx, gy] = [across[i] as number, down[i] as number];
        const up = (-gy - 0.4 * gx) / Math.sqrt(gx * gx + gy * gy + 2.56);
        const solid = hides[i] as number;
        add(shade, through * solid * Math.max(0.03, 0.08 + 0.05 * away + 0.08 * up));
        through *= 1 - solid;
      }
      const cover = near.body[i] as number;
      add(warm, through * cover * 0.2);
      add(cool, through * Math.exp(-cover * DEEP) * (0.04 + 0.27 * (far.body[i] as number)));
      for (let c = 0; c < 3; c++) got[n + c] = Math.min(65535, (sum[c] as number) * UNIT);
    }
    return { left: 0, top: 0, width, height, got };
  }
  return { beam, cradle };
}
