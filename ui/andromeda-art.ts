import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import { collisionLabel, collisionTime, expansion, sceneAt } from "./andromeda-model.ts";
import { geometryOf, inks, PIXEL, paintScene, REPAINT } from "./andromeda-paint.ts";
import { type Cover, createCovers, entry } from "./covers.ts";
import { captionLines, paintText } from "./glyphs.ts";
import { noise, smooth } from "./noise.ts";
import { fromStage, onStage, stageOf } from "./stage.ts";

export { PIXEL };

const { hash, rgb, seeded } = pixelArt;
type Pixels = pixelArt.Pixels;

const SEED = 0x3a0d7c51;
/** Which of two things on one pixel shows: the higher. Stars and clusters
 * show only where they stand out from the glow behind them. */
const LAYER = { galaxy: 1, star: 2, globular: 3, nucleus: 6, label: 8 } as const;
/** A star twinkles for `ticks` ticks at a time, with this chance each time. */
const TWINKLE = { ticks: 4, chance: 0.002 } as const;
/** Ticks in one twinkle of a nucleus's spikes. */
const NUCLEUS_TWINKLE = 22;
/** Globular clusters round each galaxy, and the many more round Milkomeda:
 * fewer on a small stage, as crowded there as on a desktop's. */
const GLOBULARS = { andromeda: 26, merged: 420, mergedSmall: 80 } as const;
/** The cover of something not drawn this tick: one, shared, so a tick that
 * leaves it so makes no garbage. */
const NONE: Cover = Object.freeze([]) as unknown as Cover;

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Andromeda {
  pixels: Pixels;
  /** Paints the sky at `tick` of the window's clock and answers the
   * rectangles that changed since the last call; the first answers all. */
  draw(tick: number): Rect[];
}

/** The collision on a `width` × `height` art-pixel canvas: the painted scene,
 * at the day's pace since Matter `started` (`collisionTime`), repainted
 * a share a tick; foreground stars, a few twinkling; globular clusters round
 * the galaxies; their nuclei, whose spikes twinkle; and the time it stands
 * in, in words. */
export function createAndromeda(scene: {
  palette: ThemePalette;
  width: number;
  height: number;
  started: number;
  /** Where the title row's room ends, in CSS pixels from the stage's left. */
  titleRowEnd: number;
  /** Matter's page is compact: its one row holds the window's head, and the
   * caption is left out. Not, unless said. */
  compact?: boolean;
  /** How long one of the clock's steps is, in milliseconds. */
  tickMs: number;
}): Andromeda {
  const { palette, width, height, started, titleRowEnd, compact, tickMs } = scene;
  const { layout, words: inkWords, color } = inks(palette);
  const geometry = geometryOf(width, height);
  const { stage } = geometry;
  const data = new Uint8ClampedArray(width * height * 4);
  const words = new Uint32Array(data.buffer);
  const covers = createCovers(width, height);
  const { at, sprite } = covers;

  // How strongly each ink stands out from the ground, so a star shows only
  // where it outshines the glow behind it, on a dark theme or a light one.
  const ground = rgb(palette.darker_background);
  const strength = Float32Array.from({ length: inkWords.length }, (_, place) => {
    if (place === 0) return 0;
    const ink = color(place);
    return Math.hypot(ink[0] - ground[0], ink[1] - ground[1], ink[2] - ground[2]);
  });
  const painting = new Uint8Array(width * height);

  // Foreground stars, our own galaxy's, over the whole stage: most of them
  // faint, a few bright, richer in some patches than others as its star
  // clouds lie.
  const stars: { x: number; y: number; place: number; rays: boolean }[] = [];
  {
    const next = seeded(SEED);
    const { stars: ink } = layout;
    for (let count = Math.round((width * height) / 90); count > 0; count--) {
      const [x, y, kind, keep] = [next() * width, next() * height, next(), next()];
      if (keep > 0.15 + 0.85 * noise(x / 40, y / 40, SEED ^ 0x77) ** 1.5) continue;
      const bright = kind > 0.975;
      stars.push({
        x,
        y,
        place: ink.first + (bright ? 3 : kind > 0.86 ? 2 : kind > 0.55 ? 1 : 0),
        rays: bright,
      });
    }
  }
  for (const star of stars)
    covers.add(
      sprite(
        star.x,
        star.y,
        entry(LAYER.star, star.place),
        star.rays ? entry(LAYER.star, layout.stars.first + 1) : undefined,
      ),
    );

  // Galaxies far behind Andromeda, dim but there: gathered in loose groups,
  // a few strays between; most a pixel or two, a few bigger, an oval of old
  // stars or a tilted disc round a brighter middle. Unlike Andromeda they
  // are moving away, so over the billions of years each grows smaller and
  // fainter, the faintest going out; Andromeda's glow hides them as it comes.
  const galaxies = distantGalaxies(width, height);
  const galaxyCovers: Cover[] = [];
  /** A distant galaxy's pixels once the universe has grown `farther` times. */
  const galaxyCover = (galaxy: (typeof galaxies)[number], farther: number): Cover => {
    const { x: gx, y: gy, flat, angle, spiral } = galaxy;
    const radius = galaxy.radius / farther;
    const light = galaxy.light / farther ** 1.5;
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const cover: Cover = [];
    const lay = (px: number, py: number, ink: { first: number }, level: number) => {
      const pixel = at(px, py);
      if (pixel >= 0 && level >= 0)
        cover.push(pixel, entry(LAYER.galaxy, ink.first + Math.min(3, level)));
    };
    const [cx, cy] = [Math.floor(gx), Math.floor(gy)];
    if (radius < 1.3) {
      // Too small to show a shape: a point, and where it is drawn out, a
      // fainter pixel beside it along its length.
      const level = light > 0.8 ? 2 : light > 0.5 ? 1 : light > 0.25 ? 0 : -1;
      lay(cx, cy, layout.distant, level);
      if (flat < 0.6 && radius > 0.8)
        lay(
          cx + Math.round(c),
          cy + Math.round(s),
          spiral ? layout.distantCool : layout.distant,
          level - 1,
        );
      return cover;
    }
    // Clean steps of light from its edge to its middle: a shape this small
    // only frays when dithered.
    const span = Math.ceil(radius * 1.6) + 1;
    for (let y = -span; y <= span; y++)
      for (let x = -span; x <= span; x++) {
        const [dx, dy] = [x, y];
        const e = Math.hypot(
          (dx * c + dy * s) / radius,
          (dy * c - dx * s) / Math.max(0.6, radius * flat),
        );
        if (e > 1.5) continue;
        const core = Math.exp(-((e / 0.4) ** 2));
        const glow =
          light *
          (spiral
            ? 0.6 * core + 0.4 * Math.exp(-e * 1.6)
            : 0.75 * Math.exp(-e * e * 1.8) + 0.25 * Math.exp(-e * 1.4));
        lay(
          cx + x,
          cy + y,
          spiral && core < 0.4 ? layout.distantCool : layout.distant,
          Math.round(glow * 4.6 - 0.7),
        );
      }
    return cover;
  };
  /** The expansion the galaxies were last laid for, in steps of 3%. */
  let laidFor = Number.NaN;

  // After the merger the Sun is no longer in a disc but in Milkomeda's
  // swarm of old stars, and more of them fill the sky all round, gold-white,
  // one by one as the two discs' stars scatter.
  const swarm: { x: number; y: number; place: number; born: number }[] = [];
  {
    const next = seeded(SEED ^ 0x5a4f);
    for (let count = Math.round((width * height) / 45); count > 0; count--) {
      const [x, y, kind, keep, born] = [next() * width, next() * height, next(), next(), next()];
      // Thicker toward the heart, where we look through more of the halo,
      // and in drifts.
      const [sx, sy] = fromStage(stage, x, y);
      const fromHeart = Math.hypot(sx, sy * 1.3) / 2;
      const thick = 0.25 + 0.75 * Math.exp(-fromHeart / 0.22);
      if (keep > thick * (0.35 + 0.65 * noise(x / 50, y / 50, SEED ^ 0x93))) continue;
      swarm.push({
        x,
        y,
        place: layout.oldStars.first + (kind > 0.95 ? 2 : kind > 0.7 ? 1 : 0),
        born,
      });
    }
  }
  const swarmCovers: Cover[] = [];
  /** How many of the swarm's stars show, in 64ths, as last laid. */
  let swarmShown = -1;

  const twinkleCovers: Cover[] = [];
  /** A star a step brighter for a few ticks now and then. */
  const twinkleAt = (index: number, tick: number): Cover => {
    const star = stars[index];
    if (!star) return NONE;
    const window = Math.floor((tick + index * 3) / TWINKLE.ticks);
    if (hash(index + 0x2b, window) >= TWINKLE.chance) return NONE;
    return sprite(
      star.x,
      star.y,
      entry(LAYER.nucleus, layout.stars.first + 3),
      entry(LAYER.star, layout.stars.first + 2),
    );
  };

  // Globular clusters: a fixed spread of places round a centre, in units of
  // the galaxy's size, so they come and grow with it.
  const globulars = (() => {
    const next = seeded(SEED ^ 0x61);
    return Array.from({ length: GLOBULARS.merged }, (_, index) => {
      // Crowding toward the middle, as round any big galaxy; Milkomeda's
      // more tightly than Andromeda's.
      const r =
        index < GLOBULARS.andromeda ? 0.15 + 1.8 * next() ** 1.8 : 0.06 + 1.9 * next() ** 2.2;
      const angle = next() * Math.PI * 2;
      return { x: r * Math.cos(angle), y: r * Math.sin(angle) * 0.8, kind: next() };
    });
  })();
  const mergedCount = stage.small ? GLOBULARS.mergedSmall : GLOBULARS.merged;
  const globularCovers: Cover[] = [];
  /** The pixel each globular cluster was last laid on, −1 for none. */
  const globularAt = new Int32Array(GLOBULARS.merged).fill(-2);
  const nucleusCovers: Cover[] = [];
  const labelCover: Cover[] = [];
  const toStage = (field: number) => (degX: number, degY: number) =>
    onStage(stage, degX / field, degY / field);

  /** A nucleus at (`x`, `y`), its spikes reaching out two pixels or three
   * and back, as the Milky Way's does. */
  const nucleusAt = (x: number, y: number, tick: number, phase: number): Cover => {
    const { nucleus: ink } = layout;
    const cover = sprite(
      x,
      y,
      entry(LAYER.nucleus, ink.first + 1),
      entry(LAYER.nucleus, ink.first),
    );
    if (Math.sin(((tick + phase) / NUCLEUS_TWINKLE) * Math.PI * 2) > 0.2)
      for (const [dx, dy] of [
        [2, 0],
        [-2, 0],
        [0, 2],
        [0, -2],
      ] as const) {
        const pixel = at(x + dx, y + dy);
        if (pixel >= 0) cover.push(pixel, entry(LAYER.nucleus, ink.first));
      }
    return cover;
  };
  const textCover = (text: string, x: number, y: number) => {
    const glyphs = paintText(text, 1, x, y);
    const cover: Cover = [];
    for (let gy = 0; gy < glyphs.height; gy++)
      for (let gx = 0; gx < glyphs.width; gx++) {
        if (!glyphs.words[gy * glyphs.width + gx]) continue;
        const pixel = at(x + gx, y + gy);
        if (pixel >= 0) cover.push(pixel, entry(LAYER.label, layout.label.first));
      }
    return cover;
  };

  const compose = (pixel: number) => {
    const under = painting[pixel] as number;
    const best = covers.top(pixel, (value) => {
      const layer = value >> 8;
      if (layer > LAYER.globular) return true;
      return (strength[value & 255] as number) > (strength[under] as number) * 1.15;
    });
    const place = best ? best & 255 : under;
    words[pixel] = place ? (inkWords[place] as number) : 0;
  };

  /** The tick each share of the painting was last painted for. */
  const painted = new Float64Array(REPAINT).fill(Number.NaN);
  let first = true;
  return {
    pixels: { width, height, data },
    draw(tick) {
      const time = collisionTime(tick * tickMs, started);
      // The painting: each share as of its last repaint, one share a tick as
      // the clock runs, all of them after a jump.
      for (let share = 0; share < REPAINT; share++) {
        const repaint = tick - ((((tick - share) % REPAINT) + REPAINT) % REPAINT);
        if (repaint === painted[share]) continue;
        painted[share] = repaint;
        const shareScene = sceneAt(collisionTime(repaint * tickMs, started));
        const copy = first ? null : snapshotShare(painting, share);
        paintScene(geometry, layout, shareScene, painting, share);
        if (copy)
          for (let i = share, k = 0; i < painting.length; i += REPAINT, k++)
            if (painting[i] !== copy[k]) covers.dirty.add(i);
      }
      const now = sceneAt(time);
      const place = toStage(now.field);
      const scattered = Math.round(64 * smooth(5.8, 7.5, time));
      if (scattered !== swarmShown) {
        swarmShown = scattered;
        swarm.forEach((star, index) => {
          covers.move(
            swarmCovers,
            index,
            star.born * 64 < scattered
              ? sprite(star.x, star.y, entry(LAYER.star, star.place))
              : NONE,
          );
        });
      }
      const step = Math.round(Math.log(expansion(time)) / 0.03);
      if (step !== laidFor) {
        laidFor = step;
        const farther = Math.exp(step * 0.03);
        galaxies.forEach((galaxy, index) => {
          covers.move(galaxyCovers, index, galaxyCover(galaxy, farther));
        });
      }
      // Globular clusters round Andromeda, then round Milkomeda.
      const A = now.andromeda;
      const E = now.elliptical;
      // Far off, Andromeda's clusters are too small to tell from its glow;
      // they show one by one as it comes.
      const shown = Math.round(GLOBULARS.andromeda * smooth(0.3, 0.8, A.halfLength / now.field));
      globulars.forEach((g, index) => {
        const merged = E.glow > 0.5 && index < mergedCount;
        const own = !merged && index < shown && A.presence > 0.5;
        let at = -1;
        if (own || merged) {
          const size = merged ? E.radius * 1.4 : A.halfLength * 0.9;
          const [cx, cy] = merged ? [0, 0] : [A.x, A.y];
          const [x, y] = place(cx + g.x * size, cy + g.y * size);
          at = covers.at(x, y);
        }
        // Laid again only when it moves to another pixel.
        if (at === globularAt[index]) return;
        globularAt[index] = at;
        const [x, y] = [at % width, Math.floor(at / width)];
        covers.move(
          globularCovers,
          index,
          at < 0
            ? NONE
            : sprite(x, y, entry(LAYER.globular, layout.oldStars.first + (g.kind > 0.7 ? 2 : 1))),
        );
      });
      // The nuclei: Andromeda's, then the Milky Way's beside it, then
      // Milkomeda's.
      const nuclei: Cover[] = [];
      if (A.presence > 0.3) {
        const [x, y] = place(A.x, A.y);
        nuclei.push(nucleusAt(x, y, tick, 0));
      }
      if (now.milkyWay.core.glow > 0.3) {
        const [x, y] = place(now.milkyWay.core.x, now.milkyWay.core.y);
        nuclei.push(nucleusAt(x, y, tick, 9));
      }
      if (E.glow > 0.5 && A.presence <= 0.3) {
        const [x, y] = place(0, 0);
        nuclei.push(nucleusAt(x, y, tick, 0));
      }
      for (let k = 0; k < 2; k++) covers.move(nucleusCovers, k, nuclei[k] ?? NONE);
      for (let index = 0; index < stars.length; index++)
        covers.move(twinkleCovers, index, twinkleAt(index, tick));
      const lines = compact
        ? []
        : captionLines(
            collisionLabel(time),
            Math.min(width, Math.floor(titleRowEnd / PIXEL)),
            width,
          );
      covers.move(
        labelCover,
        0,
        lines.flatMap((line) => textCover(line.text, line.x, line.y)),
      );

      if (first) {
        first = false;
        covers.dirty.clear();
        for (let pixel = 0; pixel < width * height; pixel++) compose(pixel);
        return [{ x: 0, y: 0, width, height }];
      }
      return covers.flush(compose);
    },
  };
}

/** A share's places, before it is repainted, to find what changed. */
function snapshotShare(places: Uint8Array, share: number): Uint8Array {
  const out = new Uint8Array(Math.ceil((places.length - share) / REPAINT));
  for (let i = share, k = 0; i < places.length; i += REPAINT, k++) out[k] = places[i] as number;
  return out;
}

/** The distant galaxies on a `width` × `height` stage, in art pixels: a few
 * loose groups, each round a bigger galaxy, and strays between; clear of the
 * title row and of Andromeda as it lies today. */
export function distantGalaxies(width: number, height: number) {
  const next = seeded(SEED ^ 0x3d15);
  const found: {
    x: number;
    y: number;
    radius: number;
    flat: number;
    angle: number;
    spiral: boolean;
    light: number;
  }[] = [];
  const stage = stageOf(width, height);
  const fromAndromeda = (x: number, y: number) => {
    const [sx, sy] = fromStage(stage, x, y);
    return Math.hypot(sx / 0.56, sy / 0.28);
  };
  const clear = (x: number, y: number) =>
    x > 2 && x < width - 2 && y > 16 && y < height - 2 && fromAndromeda(x, y) > 1;
  const add = (x: number, y: number, big: boolean) => {
    const [size, flat, angle, kind, light] = [next(), next(), next(), next(), next()];
    if (!clear(x, y)) return;
    found.push({
      x,
      y,
      radius: big ? 1.7 + 1.5 * size : 0.6 + 1.7 * size ** 2.5,
      flat: 0.22 + 0.78 * flat,
      angle: angle * Math.PI,
      // The biggest in a group is most often an elliptical.
      spiral: kind < (big ? 0.25 : 0.6),
      light: big ? 0.72 + 0.15 * light : 0.45 + 0.4 * light,
    });
  };
  const area = width * height;
  for (let group = Math.round(area / 9000); group > 0; group--) {
    const [cx, cy, spread, members] = [
      next() * width,
      next() * height,
      4 + 9 * next(),
      4 + Math.floor(next() * 10),
    ];
    for (let k = 0; k < members; k++) {
      const [turn, out] = [next() * Math.PI * 2, spread * Math.sqrt(-Math.log(1 - 0.95 * next()))];
      add(cx + out * Math.cos(turn), cy + out * Math.sin(turn), k === 0);
    }
  }
  for (let k = Math.round(area / 1500); k > 0; k--)
    add(next() * width, next() * height, next() > 0.94);
  return found;
}
