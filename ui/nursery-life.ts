/** What lives in the star nursery: young stars with their jets, discs and worlds. */
import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import type { Newborn } from "./nursery-form.ts";
import { noise, smooth } from "./scene-noise.ts";

const { hash, mix, rgb, tinter } = pixelArt;
const TURN = Math.PI * 2;

/** Puts some of a colour on a pixel, as far as what stands before a sheet lets it be seen. */
type Lay = (x: number, y: number, color: pixelArt.Rgb, share: number, sheet: number) => void;

export interface Young extends Newborn {
  /** Which star of the day it is. */
  k: number;
  /** Its age in hours, and how much of it there is to see. */
  age: number;
  lit: number;
}

/** What is hot, from white hot to embers. */
type Heat = [core: string, hot: string, gold: string, amber: string, ember: string];

/** Each world's way round: how far out, how many minutes it takes, where it starts, and
 * how big it is beside the disc. */
const WORLDS = [
  { out: 0.42, minutes: 14, from: 0.1, size: 0.05 },
  { out: 0.66, minutes: 27, from: 0.68, size: 0.085 },
  { out: 1.22, minutes: 58, from: 0.35, size: 0.07 },
] as const;
/** Discs smaller than this are too far off for their rings to be made out, in art pixels. */
const FAR = 5;

/** A disc as it is at one age: what goes where, and how much of it. */
interface Disc {
  at: number;
  dots: readonly { x: number; y: number; color: pixelArt.Rgb; share: number }[];
}

export function makeLife(
  palette: ThemePalette,
  /** The theme's colours from pale through gold to red, for what is hot. */
  heat: Heat,
  size: number,
  calm: number,
  lay: Lay,
) {
  const dark = palette.mode === "dark";
  const tint = tinter(palette);
  const pale = dark ? palette.bright_foreground : palette.background;
  const ink = (n: 0 | 1 | 2 | 3 | 4) => tint(heat[n], calm);
  const [core, hot, gold, amber, ember] = [ink(0), ink(1), ink(2), ink(3), ink(4)];
  const worlds = [palette.cyan, palette.yellow, palette.red].map((color) => ({
    day: tint(mix(pale, color, 0.45), calm),
    dusk: tint(color, calm * 0.75),
  }));

  const blend = (from: pixelArt.Rgb, to: pixelArt.Rgb, by: number): pixelArt.Rgb => [
    from[0] + (to[0] - from[0]) * by,
    from[1] + (to[1] - from[1]) * by,
    from[2] + (to[2] - from[2]) * by,
  ];
  const heatAt = (out: number) => {
    const inks = [core, hot, gold, amber, ember, ember] as const;
    const place = Math.min(4.999, out * 5);
    const n = Math.floor(place);
    return blend(inks[n] as pixelArt.Rgb, inks[n + 1] as pixelArt.Rgb, place - n);
  };
  const shade = rgb(palette.darker_background);

  /** The jets a star throws from its poles while it is still gathering itself. */
  const jets = (star: Young, tick: number, share: number) => {
    const { x, y, k, sheet, age, jet, lean, size: own } = star;
    const [ux, uy] = [Math.cos(lean), Math.sin(lean)];
    const thick = 0.3 + own * 0.05 * size;
    for (const way of [-1, 1]) {
      // One runs on farther than the other, as the gas they plough through is uneven.
      const long = jet * size * smooth(-0.1, 1.6, age) * (way < 0 ? 1 : 0.6 + 0.3 * hash(k, 5));
      for (let d = 2; d < long; d++) {
        const f = d / long;
        const knot = smooth(
          0.35,
          0.75,
          noise(d * 0.16 - (tick % 163840) * 0.0125, way + 3 + k, 256, 83),
        );
        const sway = Math.sin(d * 0.07 + k) * f * 2;
        const [cx, cy] = [x - uy * d * way + ux * sway, y + ux * d * way + uy * sway];
        const wide = thick * (0.7 + 1.6 * f * knot);
        for (let off = -Math.ceil(wide); off <= wide; off++) {
          const beam =
            share *
            (1 - f) ** 0.7 *
            (0.2 + 0.9 * knot) *
            Math.max(0, 1 - Math.abs(off) / (wide + 0.7));
          lay(cx + ux * off, cy + uy * off, heatAt(0.05 + f * 0.7), beam, sheet);
        }
      }
      // Where it ends it ploughs up a bow of glowing gas.
      const bow = thick * 2.6 + 1;
      for (let off = -bow; off <= bow; off += 0.5) {
        const back = long - (off * off) / bow;
        const sway = Math.sin(long * 0.07 + k) * 2 + off;
        lay(
          x - uy * back * way + ux * sway,
          y + ux * back * way + uy * sway,
          amber,
          share * 0.45 * (1 - Math.abs(off) / (bow + 1)),
          sheet,
        );
      }
    }
  };

  const discs: (Disc | undefined)[] = [];
  /** A star's disc: hot by the star and cool at the rim, grooved, swept clear in rings where
   * worlds gather it up, bent at the edge, and crossed by the shadow of its own inner part. */
  const discOf = ({ k, age, size: own, lean, open }: Young): Disc => {
    const at = Math.floor(age * 12);
    const had = discs[k];
    if (had?.at === at) return had;
    const r = Math.max(2, own * size);
    const [ux, uy] = [Math.cos(lean), Math.sin(lean)];
    const swept = smooth(1.5, 7, age);
    const near = r >= FAR;
    const flat = Math.max(open, 0.6 / r);
    const cast = hash(k, 41) * TURN;
    const box = Math.ceil(r * 1.15);
    const dots: Disc["dots"][number][] = [];
    for (let py = -box; py <= box; py++)
      for (let px = -box; px <= box; px++) {
        const a = (px * ux + py * uy) / r;
        const high = (-px * uy + py * ux) / r - (near ? 0.13 * a * a * a : 0);
        const b = high / flat;
        const out = Math.sqrt(a * a + b * b);
        // The near rim is seen from outside, where it is thick with cold dust.
        const lip = near && high > 0 && out > 1 && Math.abs(a) < 0.97;
        if (lip && high - flat * Math.sqrt(1 - a * a) < 0.09) {
          dots.push({ x: px, y: py, color: blend(ember, shade, 0.75), share: 0.7 * (1 - a * a) });
          continue;
        }
        if (out > 1) continue;
        let share = 1;
        if (near) {
          const turn = Math.atan2(b, a);
          share *= 0.66 + 0.6 * noise(out * r * 0.42, 2 + Math.sin(turn + k) * 0.5, 256, 60 + k);
          for (const { out: gap, size: wide } of WORLDS) {
            const past = (out - gap) / (wide * 0.9);
            share *= 1 - swept * 0.92 * Math.exp(-past * past);
          }
          const side = Math.abs(Math.sin(turn - cast - out * 0.5));
          share *= 1 - 0.6 * Math.exp(-((side / 0.2) ** 2)) * smooth(0.2, 0.36, out);
          share *= b > 0 ? 0.82 : 1.1;
        }
        share *= smooth(1.02, near ? 0.8 : 0.4, out) * (1.15 - 0.5 * out);
        if (share > 0.04) dots.push({ x: px, y: py, color: heatAt(out), share });
      }
    const made = { at, dots };
    discs[k] = made;
    return made;
  };

  const system = (star: Young, tick: number) => {
    const { x, y, k, sheet, age, lit, size: own, lean, open, jet } = star;
    const r = Math.max(2, own * size);
    const [ux, uy] = [Math.cos(lean), Math.sin(lean)];
    // The bigger it is, the longer it goes on gathering.
    const fresh = 1 - smooth(1.5 + own * 0.12, 4 + own * 0.35, age);
    if (jet && fresh > 0) jets(star, tick, lit * fresh);
    const whole = lit * (1 - 0.35 * smooth(8, 14, age));
    for (const dot of discOf(star).dots)
      lay(x + dot.x, y + dot.y, dot.color, whole * dot.share, sheet);
    const grown = smooth(3, 7, age) * lit;
    const orbit = (before: boolean) => {
      if (grown <= 0 || r < FAR) return;
      WORLDS.forEach(({ out, minutes, from, size: big }, n) => {
        const period = minutes * 480;
        const angle = ((tick % period) / period + from + k * 0.37) * TURN;
        const [a, b] = [Math.cos(angle) * out * r, Math.sin(angle) * out * r * open];
        if (b > 0 !== before) return;
        const [px, py] = [Math.round(x + a * ux - b * uy), Math.round(y + a * uy + b * ux)];
        const { day, dusk } = worlds[(n + k) % 3] as (typeof worlds)[number];
        // Each is lit on the side its star is.
        const turn = Math.atan2(y - py, x - px);
        const [sx, sy] = [Math.cos(turn), Math.sin(turn)];
        const wide = big * r;
        const box = Math.ceil(wide);
        for (let qy = -box; qy <= box; qy++)
          for (let qx = -box; qx <= box; qx++) {
            if (Math.hypot(qx, qy) > Math.max(0.5, wide)) continue;
            lay(px + qx, py + qy, qx * sx + qy * sy > -0.3 ? day : dusk, grown, sheet);
          }
        if (n < 2 || wide < 1.4) return;
        for (let d = Math.ceil(wide) + 1; d < wide * 2.4; d++)
          for (const way of [-1, 1])
            lay(px + d * way, py - (d * way) / 3, gold, grown * 0.8, sheet);
      });
    };
    orbit(false);
    shine(star, tick, r < FAR ? 0.6 : 0.5 + r * 0.045, r < FAR ? 1 : 2 + r * 0.45);
    orbit(true);
  };

  /** A star itself, with the cross a bright one has in a telescope. */
  const shine = (star: Young, tick: number, r: number, long: number) => {
    const { x, y, k, sheet, lit } = star;
    const great = star.kind === "great";
    // Each breathes in its own time, too slowly to be seen at it.
    const breath = 0.92 + 0.08 * Math.sin((tick % 1e6) / (52 + 31 * hash(k, 7)) + k * 2.4);
    const reach = long * breath * lit;
    for (let d = 1; d <= reach; d++) {
      const share = lit * (1 - d / (reach + 1)) ** 1.3;
      const slant = great && d < reach * 0.4 ? lit * 0.6 * (1 - d / (reach * 0.4)) : 0;
      for (const [px, py] of [
        [d, 0],
        [-d, 0],
        [0, d],
        [0, -d],
      ] as const) {
        lay(x + px, y + py, hot, share, sheet);
        if (slant) lay(x + px - py, y + py + px, hot, slant, sheet);
      }
    }
    const box = Math.ceil(r);
    for (let py = -box; py <= box; py++)
      for (let px = -box; px <= box; px++)
        if (Math.hypot(px, py) <= r) lay(x + px, y + py, core, lit, sheet);
  };

  return { system, shine };
}
