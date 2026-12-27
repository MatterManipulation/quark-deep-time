import type { Aim } from "./quasar-aim.ts";
import { birthsOf, lights } from "./quasar-births.ts";
import { born, glowing, jets, ripples, spread, tail } from "./quasar-day.ts";
import { DUST, type Point } from "./quasar-galaxy.ts";
import type { Color, Inks } from "./quasar-inks.ts";
import { lightJet } from "./quasar-jets.ts";
import { SHOCK } from "./quasar-lobes-table.ts";
import type { Place } from "./quasar-place.ts";
import { levelFor } from "./quasar-plate.ts";
import { lay, MEMBERS } from "./quasar-sky.ts";
import { lightStream, shows } from "./quasar-stream.ts";
import type { Eye } from "./quasar-view.ts";
import { layered, smooth } from "./scene-noise.ts";

/** How wide a cell of the hot gas's coarse grid is, in pixels. */
export const CELL = 6;
/** The same for the torn galaxy's soft grid: at least so wide, and wider from close by. */
const SOFT = 2;
export const softOf = ({ unit }: Eye) => Math.max(SOFT, unit / 26);
/** In how many parts the hot gas is worked out. */
const PRESSES = 3;
/** The sound waves in the hot gas: how close they follow one another, in radians a half-light
 * radius, and how far they go in an hour: nine waves pass in a day, so midnight has no seam. */
const WAVE = { close: 2.1, speed: (9 * 2 * Math.PI) / (2.1 * 24) } as const;
/** How much fainter the jet is that goes away from us: what comes at us nearly as fast as
 * its own light looks brighter, and what flees dimmer. */
const AWAY = 0.2;

/** What is worked out anew for each picture before its light is gathered: all that is small,
 * pixel by pixel; the torn galaxy, softly; and how brightly the hot gas glows, in cells. */
export function mapsOf(place: Place, kinds: Inks["kinds"]) {
  const { view } = place;
  const { width, height, lens } = view;
  const sparks = new Float32Array(width * height * 3);
  const [across, down] = [Math.ceil(width / SOFT) + 2, Math.ceil(height / SOFT) + 2];
  const [stars, cold] = [new Float32Array(across * down), new Float32Array(across * down)];
  const [wide, high] = [Math.ceil(width / CELL) + 2, Math.ceil(height / CELL) + 2];
  const hot = new Float32Array(wide * high);
  const births = birthsOf();

  const add = (at: number, much: number, color: Color) => {
    const o = at * 3;
    sparks[o] = (sparks[o] as number) + much * color[0];
    sparks[o + 1] = (sparks[o + 1] as number) + much * color[1];
    sparks[o + 2] = (sparks[o + 2] as number) + much * color[2];
  };
  /** Lights a point between four pixels, so it glides when the eye moves. */
  const drop = (x: number, y: number, much: number, color: Color) => {
    const [px, py] = [x - 0.5, y - 0.5];
    const [i, j] = [Math.floor(px), Math.floor(py)];
    if (i < 0 || j < 0 || i >= width - 1 || j >= height - 1) return;
    const [fx, fy] = [px - i, py - j];
    const at = j * width + i;
    add(at, much * (1 - fx) * (1 - fy), color);
    add(at + 1, much * fx * (1 - fy), color);
    add(at + width, much * (1 - fx) * fy, color);
    add(at + width + 1, much * fx * fy, color);
  };
  const seenAt = ({ cx, cy, away }: Eye, { x, y, z }: Omit<Point, "bright">) => {
    const scale = lens / Math.max(away * 0.1, away - z);
    return [cx + x * scale, cy + y * scale, scale] as const;
  };

  /** The other galaxies of the cluster, which stand behind. */
  const members = ({ eye }: Aim) => {
    sparks.fill(0);
    for (const one of MEMBERS) {
      const [x, y, scale] = seenAt(eye, { ...one, z: -one.z });
      lay(view, { x, y, r: one.r * scale }, one, (at, star, young) => {
        add(at, star, kinds.star);
        if (young > 0) add(at, young, kinds.young);
      });
    }
  };
  /** The balls of stars round the galaxy, and what is born in its dust and by its lobe. */
  const swarm = ({ hour, eye }: Aim) => {
    const { swarm: old, young, nests } = place.galaxy.get();
    // Far away, many share a pixel.
    const near = Math.min(1, (eye.unit / 130) ** 0.8);
    for (const one of old) {
      const [x, y] = seenAt(eye, one);
      drop(x, y, near * one.bright, kinds.star);
    }
    for (const one of young) {
      const [x, y] = seenAt(eye, one);
      drop(x, y, near * one.bright, kinds.young);
    }
    for (const one of nests) {
      const [x, y, scale] = seenAt(eye, one);
      const own = Math.max(0.7, one.wide * scale);
      const much = one.bright * Math.min(1, (one.wide * scale) ** 0.7);
      const reach = Math.ceil(own * 2);
      for (let j = Math.floor(y) - reach; j <= y + reach; j++)
        for (let i = Math.floor(x) - reach; i <= x + reach; i++) {
          if (i < 0 || j < 0 || i >= width || j >= height) continue;
          const far = ((i + 0.5 - x) ** 2 + (j + 0.5 - y) ** 2) / (own * own);
          // Its gas is torn by the stars in it.
          const torn = 0.35 + 1.3 * layered(i / own + one.x * 9, j / own + 40, 256, 2, 151);
          if (far < 4) add(j * width + i, much * torn * Math.exp(-far * 1.4), kinds.nest);
        }
    }
    const share = born(hour);
    if (share <= 0) return;
    const { near: way } = view;
    const few = Math.min(1, eye.unit / 21) ** 1.5;
    for (const birth of births) {
      const much = lights(birth, share) * few;
      if (much <= 0) continue;
      const [a, b] = [birth.along * way.reach, birth.aside * way.reach];
      const x = a * way.dx * way.aside - b * way.dy;
      const y = a * way.dy * way.aside + b * way.dx;
      const [px, py] = seenAt(eye, { x, y, z: a * way.toward });
      drop(px, py, much, kinds.young);
    }
  };
  const strew = ({ hour, eye }: Aim) => {
    for (const list of [stars, cold]) list.fill(0);
    if (shows(hour) > 0)
      lightStream(
        view,
        eye,
        place.stream.get(),
        hour,
        { wide: across, cell: softOf(eye) },
        stars,
        cold,
        (x, y, much) => drop(x, y, much, kinds.star),
      );
  };
  const beam = (side: 0 | 1, { tick, hour, eye, lobes }: Aim) => {
    const { dust } = place.galaxy.get();
    const level = levelFor(dust, eye.unit);
    /** How much of what is behind the galaxy's dust is seen. */
    const through = (at: number) => {
      const [u, v] = [
        ((at % width) + 0.5 - eye.cx) / eye.unit,
        (Math.floor(at / width) + 0.5 - eye.cy) / eye.unit,
      ];
      const [c, s] = [Math.cos(DUST.lean), Math.sin(DUST.lean)];
      const i = Math.floor((u * c + v * s) * level.per + level.wide / 2);
      const j = Math.floor((v * c - u * s) * level.per + level.high / 2);
      if (i < 0 || j < 0 || i >= level.wide || j >= level.high) return 1;
      return level.data[(j * level.wide + i) * 3] as number;
    };
    const { way, mirror, between, front, base } = lobes[side];
    lightJet(
      view,
      eye,
      way,
      { front, base },
      between,
      {
        seed: 3 + side * 7,
        bright: jets(hour) * (side === 0 ? 1 : AWAY),
        mirror,
        from: tail(hour),
        tick,
      },
      // The far one is behind the dust, and the near one starts there.
      (at, much, far) => {
        const hidden = side === 1 ? 1 : smooth(0.32, 0.12, far);
        add(at, hidden > 0 ? much * (1 - hidden * (1 - through(at))) : much, kinds.jet);
      },
    );
  };

  /** The hot gas, seen by the X-rays it gives off: a little about the galaxy's heart, what
   * the lobes push up round them, and the sound waves the engine's work sends through it. The
   * space between the galaxies is dark. */
  const press = (part: number, { hour, eye, lobes }: Aim) => {
    const { cx, cy, away, unit } = eye;
    const [wave, much, glows] = [hour * WAVE.speed, ripples(hour), glowing(hour)];
    const late = spread(hour) * smooth(5, 3, hour < 5 ? hour : 0);
    const row = (of: number) => Math.floor((high * of) / PRESSES);
    for (let j = row(part); j < row(part + 1); j++)
      for (let i = 0; i < wide; i++) {
        const [x, y] = [i * CELL - cx, j * CELL - cy];
        const [u, v] = [x / unit, y / unit];
        const bent = layered(u * 0.35 + 30, v * 0.35 + 30, 256, 3, 107) - 0.5;
        const far = Math.hypot(u, v * 1.12) * (1 + 0.5 * bent);
        const torn = smooth(
          0.42,
          0.74,
          layered(u * 0.9 + 60 + 3 * bent, v * 0.9 + 60, 256, 3, 109),
        );
        const heard = smooth(2.5, 5, far) * smooth(17, 8, far);
        const crest =
          Math.max(0, Math.sin((far - wave) * WAVE.close + (2.6 - 1.8 * late) * bent)) ** 2;
        let sum =
          0.07 / (1 + (far / 1.3) ** 2) +
          0.03 * much * (torn + late * (0.4 + 0.4 * torn)) * crest * heard;
        for (const { way, mirror, between, front, base } of lobes) {
          const [a, b, by] = between;
          const long = front - base;
          const p = x * way.dx + y * way.dy;
          const below = lens * way.aside + p * way.toward;
          if (below < lens * 0.12) continue;
          const back = away / below;
          const gx = ((p * back - base) / long - SHOCK.from) / SHOCK.step - 0.5;
          const off = (mirror * (y * way.dx - x * way.dy) * back * way.aside) / long;
          const gy = off / SHOCK.step + SHOCK.high / 2 - 0.5;
          if (gx < 0 || gy < 0 || gx >= SHOCK.wide - 1 || gy >= SHOCK.high - 1) continue;
          const [k, q] = [Math.floor(gx), Math.floor(gy)];
          const [fx, fy] = [gx - k, gy - q];
          const at = q * SHOCK.wide + k;
          const of = (from: Float32Array) =>
            ((from[at] as number) * (1 - fx) + (from[at + 1] as number) * fx) * (1 - fy) +
            ((from[at + SHOCK.wide] as number) * (1 - fx) +
              (from[at + SHOCK.wide + 1] as number) * fx) *
              fy;
          const shell = of(a.shock) * (1 - by) + of(b.shock) * by;
          sum += 0.045 * glows * Math.max(0, shell - 0.25) ** 1.2 * (0.45 + 0.8 * torn);
        }
        hot[j * wide + i] = Math.max(0, sum);
      }
  };
  /** In the order they are worked out. */
  const maps = [
    members,
    swarm,
    strew,
    (aim: Aim) => beam(1, aim),
    (aim: Aim) => beam(0, aim),
    ...Array.from({ length: PRESSES }, (_, part) => (aim: Aim) => press(part, aim)),
  ];
  return { maps, sparks, stars, cold, across, hot, wide };
}
