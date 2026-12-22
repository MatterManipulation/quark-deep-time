import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import { framer } from "./andromeda-frame.ts";
import { lightOf } from "./andromeda-light.ts";
import { collisionLabel, collisionTime } from "./andromeda-model.ts";
import { CROSS } from "./andromeda-sky.ts";
import { finish } from "./andromeda-tide.ts";
import { captionLines, paintText } from "./glyphs.ts";
import { smooth } from "./noise.ts";
import { stageOf } from "./stage.ts";

const { hash, mix, pack, rgb } = pixelArt;

/** CSS pixels per art pixel. */
export const PIXEL = 3;
/** A new picture of the sky is worked out over this many ticks, 16 s, while
 * the last one comes up, one place of every tile of 16 × 8 pixels a tick, no
 * two neighbours close in time, so nothing is ever seen to change. */
const ROUND = 128;
/** How long the first picture may hold everything up, then each tick until the sky
 * has caught up, there or after a jump of the clock, and any other; in milliseconds. */
const [FIRST, HASTE, USUAL] = [1000, 30, 16] as const;
/** A jump of the clock this long, in billions of years, is made up in haste. */
const LEAP = 0.05;
/** How often a star flares and dies somewhere newborn stars are many, and how
 * long it is seen, in ticks. */
const FLARE = { every: 320, lasts: 260 } as const;
/** How far round the time's words the sky is dimmed for them, in art pixels. */
export const SHADE = 14;
/** How far from the stage's ground, of 255, the sky behind them may be: less on
 * paper, where words stand out less. */
const BEARS = { dark: 40, light: 11 } as const;

export interface Andromeda {
  pixels: pixelArt.Pixels;
  /** Paints the sky at a tick, and says whether there is anything new to show: not
   * until the first picture is whole. `whole` finishes it at once, for a sky that
   * then stands still. */
  draw(tick: number, whole?: boolean): boolean;
}

export function createAndromeda(scene: {
  palette: ThemePalette;
  /** The stage, in art pixels. */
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
  /** It takes the place of a sky already up, in another theme or size, which can
   * stay until this one is whole, so its first picture is made as the clock runs.
   * Not, unless said. */
  replaces?: boolean;
}): Andromeda {
  const { palette, width, height, started, titleRowEnd, compact, tickMs, replaces } = scene;
  const stage = stageOf(width, height, PIXEL);
  const count = width * height;
  const data = new Uint8ClampedArray(count * 4);
  const words = new Uint32Array(data.buffer);
  const light = lightOf(palette, stage.small);
  const { sky, clear, nurseries, paint } = framer(width, height, stage, light);
  /** The sky as it has come up so far, without what moves on it; the next one,
   * whole; and the one being worked out. */
  const base = new Uint32Array(count);
  let ready = new Uint32Array(count);
  let making = new Uint32Array(count);
  let work: Generator<void, void> | undefined;
  let done = false;
  /** The time the work is for, how many parts it has taken, and the last took. */
  let [aim, parts, usual] = [Number.NaN, 0, ROUND];
  /** Whether the clock has jumped and the work is to catch up. */
  let behind = false;
  /** How many places of the ready sky's tiles have come up. */
  let up = ROUND;
  /** Whether a whole sky has ever come up. */
  let shown = false;
  /** The stars that twinkle and the places stars flare, as the ready sky has them. */
  let shine: number[] = [];
  let births: [number, number][] = [];

  const settle = () => {
    [ready, making] = [making, ready];
    shine = sky.bright.map(({ x, y }) => clear(y * width + x));
    births = nurseries();
    [work, done, up] = [undefined, false, 0];
    if (shown) return;
    // The first comes up at once.
    [shown, up] = [true, ROUND];
    base.set(ready);
  };
  /** Mixes `color` into what shows at (`x`, `y`). */
  const over = (x: number, y: number, color: readonly [number, number, number], share: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height || share < 0.02) return;
    const at = y * width + x;
    const under = words[at] as number;
    const by = Math.min(1, share);
    const channel = (shift: number, value: number) => {
      const was = (under >>> shift) & 255;
      return Math.round(was + (value - was) * by);
    };
    words[at] = pack([channel(0, color[0]), channel(8, color[1]), channel(16, color[2])]);
  };
  const spark = rgb(palette.mode === "dark" ? palette.bright_foreground : palette.background);
  const ground = rgb(palette.darker_background);
  const label = pack(rgb(mix(palette.foreground, palette.darker_background, 0.85)));
  /** Stars that breathe, each at its own slow pace, and now and then one that flares. */
  const stir = (tick: number) => {
    sky.bright.forEach(({ x, y }, star) => {
      const seen = shine[star] ?? 0;
      const pace = 40 + 60 * hash(star, 5);
      const breath = 0.5 + 0.5 * Math.sin(((tick % 1e6) / pace + hash(star, 7)) * Math.PI * 2);
      over(x, y, spark, 0.6 * seen * breath);
      for (const [dx, dy] of CROSS) over(x + dx, y + dy, spark, 0.16 * seen * breath);
    });
    const turn = Math.floor(tick / FLARE.every);
    const place = births[Math.floor(hash(turn % 1e6, 11) * births.length)];
    if (!place) return;
    const age = tick - turn * FLARE.every;
    const bright = smooth(0, 24, age) * (1 - smooth(40, FLARE.lasts, age)) ** 2;
    const [x, y] = [Math.floor(place[0]), Math.floor(place[1])];
    over(x, y, spark, bright);
    for (const [dx, dy] of CROSS) {
      over(x + dx, y + dy, spark, 0.55 * bright);
      over(x + 2 * dx, y + 2 * dy, spark, 0.22 * bright);
    }
  };
  const bears = BEARS[palette.mode];
  /** Dims what is too bright for words in and round a box, softly at its edges, or
   * they are lost when a band of stars passes behind them. */
  const shade = (left: number, top: number, wide: number, high: number) => {
    for (let y = Math.max(0, top - SHADE); y < Math.min(height, top + high + SHADE); y++)
      for (let x = Math.max(0, left - SHADE); x < Math.min(width, left + wide + SHADE); x++) {
        const beside = Math.max(0, left - x, x - left - wide + 1);
        const above = Math.max(0, top - y, y - top - high + 1);
        const under = words[y * width + x] as number;
        const far = Math.max(
          ...ground.map((value, k) => Math.abs(((under >>> (8 * k)) & 255) - value)),
        );
        if (far <= bears) continue;
        const near = Math.exp(-(((2.1 * Math.hypot(beside, above)) / SHADE) ** 2));
        over(x, y, ground, near * (1 - bears / far));
      }
  };
  const caption = (time: number) => {
    if (compact) return;
    const end = Math.min(width, Math.floor(titleRowEnd / PIXEL));
    for (const { text, x, y } of captionLines(collisionLabel(time), end, width, PIXEL)) {
      const glyphs = paintText(text, 1, x, y);
      shade(x, y, glyphs.width, glyphs.height);
      for (let at = 0; at < glyphs.words.length; at++) {
        const [px, py] = [x + (at % glyphs.width), y + Math.floor(at / glyphs.width)];
        if (glyphs.words[at] && px >= 0 && px < width && py < height)
          words[py * width + px] = label;
      }
    }
  };

  return {
    pixels: { width, height, data },
    draw(tick, whole = false) {
      const time = collisionTime(tick * tickMs, started);
      if (whole) {
        aim = time;
        finish(paint(time, making));
        shown = false;
        settle();
      } else {
        const first = Number.isNaN(aim);
        const leapt = first || time < aim || time > aim + LEAP;
        behind ||= leapt;
        // A sky wanted for another time altogether is not finished first.
        if (leapt || !work) {
          [aim, parts, done] = [time, 0, false];
          work = paint(time, making);
        }
        const step = () => {
          done = work?.next().done === true;
          parts++;
        };
        if (behind) {
          const until = performance.now() + (first && !replaces ? FIRST : HASTE);
          while (!done && performance.now() < until) step();
        } else if (tick % 2 !== 0) {
          // It works on odd ticks and shows on even ones, so neither is long.
          const until = performance.now() + USUAL;
          for (let n = (2 * usual) / ROUND; n > 0 && !done && performance.now() < until; n--)
            step();
          return false;
        }
        if (done && (up >= ROUND || behind)) {
          // Sheets worked out on the way make some rounds longer than most.
          usual = Math.min(parts, 2 * ROUND);
          behind = false;
          settle();
        }
        if (!shown) return false;
        for (const until = Math.min(ROUND, up + 2); up < until; up++) {
          const place = (up * 53) % ROUND;
          for (let y = place >> 4; y < height; y += 8)
            for (let i = y * width + (place & 15), end = (y + 1) * width; i < end; i += 16)
              base[i] = ready[i] as number;
        }
      }
      words.set(base);
      stir(tick);
      caption(time);
      return true;
    },
  };
}
