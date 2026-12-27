import { pixelArt } from "@matter/ui";
import { type Inks, TONES } from "./moonbirth-inks.ts";
import { between, grained } from "./moonbirth-maps.ts";
import { createField, type Marks } from "./moonbirth-stir.ts";
import { clamp } from "./moonbirth-view.ts";
import { smooth } from "./scene-noise.ts";

const { hash, threshold } = pixelArt;

/** Light stirs at one pair of pixels in so many at a tick, no two of them together; and in how fine steps of
 * its own light, so that most are left as they are. */
const TURNS = 10;
const FINE = 14;
const [GENTLE, SLOW] = [90, 20];
/** A pixel whose light would swing by less than the first of these is left still, for nobody would
 * see it, and one by more than the second swings in full. */
const SEEN = [0.03, 0.05] as const;
/** What a pixel is of: the sky, a ball beside the Earth, or the Earth, and then how clouded. */
const [SKY, BALL, EARTH] = [0, 1, 2];
const CLOUDED = 253;

/** Something small that glows now and then, on its own time. */
interface Spark {
  x: number;
  kind: "star" | "ember" | "glitter" | "bubble" | "plankton";
  /** Which it is, so that it goes on as it was when the picture is made anew. */
  own: number;
  /** How bright it can get. */
  bright: number;
  color: readonly number[];
}
/** How often each kind may glow and for how long, in ticks, and how often it does. */
const TIMES = {
  star: { every: 118, lasts: 26, often: 0.62 },
  ember: { every: 74, lasts: 17, often: 0.6 },
  glitter: { every: 46, lasts: 11, often: 0.62 },
  bubble: { every: 96, lasts: 20, often: 0.6 },
  plankton: { every: 150, lasts: 34, often: 0.6 },
} as const;

/** How a bolt lights the clouds, tick by tick: it flares again, then dies away. */
const BOLT = [0.25, 0.7, 1, 0.62, 0.5, 0.78, 0.6, 0.44, 0.31, 0.21, 0.13, 0.07, 0.03];
/** Every so many ticks a storm may flash, a rock may come down, and one may wander by. */
const [STORM, FALL, WANDER] = [22, 330, 1500];
/** How long a rock burns in the air, how long its scar glows, and how long one takes to go by. */
const [BURNS, SCAR, PASSES] = [9, 58, 300];

/** Something under way: when it began, where, and what makes it differ. */
interface Event {
  began: number;
  x: number;
  y: number;
  own: number;
}

/** The small life between one picture and the next. Light runs along the ring, the winds, the
 * melt and the water; stars, embers and waves glow on their own time; and now and then lightning
 * lights the steam, a rock comes down, or one that is left over tumbles by. */
export function createLife(inks: Inks, words: Uint32Array, width: number, height: number) {
  const { heat, lights } = inks;
  const scale = Math.sqrt((width * height) / 490_000);
  const field = createField();
  /** Each pixel's light as it was last made, what it is of, and how it stirs. */
  const light = new Float32Array(width * height * 3);
  const kind = new Uint8Array(width * height);
  const stirs = new Int32Array(width * height);
  /** How far each had swelled when it was last painted, in steps. */
  const swelled = new Uint8Array(width * height);
  /** What is added to it at this tick, and where. */
  const glow = new Float32Array(width * height * 3);
  const glows = new Uint8Array(width * height);
  let lit: number[] = [];
  let were: number[] = [];
  const fresh = new Uint8Array(height);
  const rows: Spark[][] = Array.from({ length: height }, () => []);
  const coming: Spark[][] = Array.from({ length: height }, () => []);
  const events: { storm?: Event; fall?: Event; wander?: Event } = {};

  /** Paints a pixel with what is added to it. */
  const lay = (i: number, x: number, y: number) => {
    const gain = (stirs[i] as number) & 255 ? (swelled[i] as number) / FINE : 1;
    const o = i * 3;
    words[i] = inks.ink(
      (light[o] as number) * gain + (glow[o] as number),
      (light[o + 1] as number) * gain + (glow[o + 1] as number),
      (light[o + 2] as number) * gain + (glow[o + 2] as number),
      threshold(x, y),
      kind[i] !== SKY,
    );
  };
  const add = (x: number, y: number, much: number, color: readonly number[]) => {
    if (x < 0 || y < 0 || x >= width || y >= height || much < 0.004) return;
    const i = y * width + x;
    if (!glows[i]) {
      glows[i] = 1;
      lit.push(i);
    }
    for (let k = 0; k < 3; k++)
      glow[i * 3 + k] = (glow[i * 3 + k] as number) + much * (color[k] as number);
  };
  /** Adds a point between pixels. */
  const point = (x: number, y: number, much: number, color: readonly number[]) => {
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [u, v] = [x - i, y - j];
    add(i, j, much * (1 - u) * (1 - v), color);
    add(i + 1, j, much * u * (1 - v), color);
    add(i, j + 1, much * (1 - u) * v, color);
    add(i + 1, j + 1, much * u * v, color);
  };
  const glowing = (tone: number) => {
    const h = ((TONES * clamp(tone)) | 0) * 3;
    return [heat[h] as number, heat[h + 1] as number, heat[h + 2] as number];
  };
  const shines = (i: number) =>
    Math.max(light[i * 3] as number, light[i * 3 + 1] as number, light[i * 3 + 2] as number);
  /** Looks about for a place that will do. */
  const find = (own: number, looks: number, will: (i: number) => boolean) => {
    for (let k = 0; k < looks; k++) {
      const x = Math.floor(hash(own, 2 * k + 11) * width);
      const y = Math.floor(hash(own, 2 * k + 12) * height);
      if (will(y * width + x)) return { x, y };
    }
    return undefined;
  };

  /** How far something of its own time has swelled, 0 to 1: most are faint, a few strong. */
  const swell = ({ own, kind }: Spark, tick: number): number => {
    const { every, lasts, often } = TIMES[kind];
    const beat = every * (0.65 + 0.8 * hash(own, 1));
    const past = tick / beat + hash(own, 2);
    const turn = Math.floor(past);
    const chance = hash(own, (turn % 1e6) + 3);
    if (chance > often) return 0;
    const long = lasts * (0.7 + 0.9 * hash(own, (turn % 1e6) + 5));
    const since = ((past - turn) * beat) / long;
    if (since >= 1) return 0;
    // It comes a little faster than it goes.
    const rises = Math.sin(Math.PI * since ** 0.8) ** 2;
    return rises * (0.22 + 0.78 * (chance / often) ** 2.4);
  };

  const spark = (own: Spark, y: number, tick: number) => {
    const much = swell(own, tick);
    if (much < 0.01) return;
    const { x, bright, color } = own;
    add(x, y, much * bright, color);
    if (own.kind === "glitter") {
      // A wave's back is wider than it is high.
      add(x - 1, y, much * bright * 0.45, color);
      add(x + 1, y, much * bright * 0.45, color);
      return;
    }
    const about = bright * 0.3 * much * much;
    add(x - 1, y, about, color);
    add(x + 1, y, about, color);
    add(x, y - 1, about, color);
    add(x, y + 1, about, color);
  };

  /** The clouds about a bolt, lit from within. */
  const storm = (tick: number) => {
    const turn = Math.floor(tick / STORM);
    if (tick % STORM === 0 && hash(turn % 1e9, 1) < 0.55) {
      const place = find(
        turn % 1e9,
        24,
        (i) => (kind[i] as number) > EARTH + 0.5 * CLOUDED && shines(i) < 0.07,
      );
      events.storm = place && { began: tick, own: turn % 1e9, ...place };
    }
    const now = events.storm;
    const flares = now && BOLT[tick - now.began];
    if (!now || !flares) {
      events.storm = undefined;
      return;
    }
    const strong = 0.25 + 0.75 * hash(now.own, 3) ** 3;
    const wide = scale * (12 + 30 * strong);
    const reach = Math.ceil(wide * 1.7);
    for (let dy = -reach; dy <= reach; dy++)
      for (let dx = -reach; dx <= reach; dx++) {
        const [x, y] = [now.x + dx, now.y + dy];
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        const cloud = ((kind[y * width + x] as number) - EARTH) / CLOUDED;
        if (cloud <= 0) continue;
        // It loses itself in the folds of them, brighter and paler toward its heart.
        const folds =
          0.55 +
          0.75 * between(x * 0.34 + now.own, y * 0.55) +
          0.45 * between(x * 1.3, y * 2.1 + now.own);
        const far = Math.sqrt(dx * dx + 1.9 * dy * dy) / wide;
        const much =
          flares * strong ** 0.5 * cloud * smoothEdge(reach, dx, dy) * Math.max(0, folds);
        add(x, y, 0.5 * much * Math.exp(-2.1 * far), lights.air);
        add(x, y, 0.34 * much * Math.exp(-5.5 * far), lights.star);
      }
  };

  /** A rock that comes down: it burns through the Earth's air, and where it strikes there glows a
   * scar. The Moon has no air, and there it only flashes. */
  const fall = (tick: number) => {
    const turn = Math.floor(tick / FALL);
    const own = turn % 1e9;
    if (tick % FALL === Math.floor(hash(own, 4) * (FALL - BURNS - SCAR))) {
      const moon = hash(own, 5) < 0.4;
      const dark = (i: number) => shines(i) < 0.16;
      const place =
        (moon && find(own, 500, (i) => kind[i] === BALL && dark(i))) ||
        find(own, 60, (i) => (kind[i] as number) >= EARTH && dark(i));
      events.fall = place && { began: tick, own, ...place };
    }
    const now = events.fall;
    if (!now) return;
    const since = tick - now.began;
    if (since < 0 || since >= BURNS + SCAR) {
      events.fall = undefined;
      return;
    }
    const big = 0.55 + 0.45 * hash(now.own, 6);
    const airless = kind[now.y * width + now.x] === BALL;
    if (since < BURNS && !airless) {
      const lean = 0.35 + 0.9 * hash(now.own, 7);
      const side = hash(now.own, 8) < 0.5 ? -1 : 1;
      const long = scale * (34 + 40 * big);
      for (let k = 0; k < 24; k++) {
        const left = 1 - (since + 1 - k / 9) / BURNS;
        if (left > 1) break;
        const [x, y] = [
          now.x + side * long * left * Math.cos(lean),
          now.y - long * left * Math.sin(lean),
        ];
        if (kind[Math.round(y) * width + Math.round(x)] === SKY) continue;
        point(x, y, 0.75 * big * (1 - left) ** 0.7 * (1 - k / 24) ** 2, glowing(0.9 - 0.012 * k));
      }
      return;
    }
    const after = airless ? since : since - BURNS;
    const flash = Math.exp(-after / 3.2) * Math.min(1, (after + 1) / 2);
    const scar = Math.exp(-after / 15) * (1 - after / (SCAR + BURNS)) * Math.min(1, after / 4);
    const wide = scale * (airless ? 1.5 : 2.4) * big;
    const reach = Math.ceil(wide * 5);
    const ember = glowing(0.72 * scar ** 0.3);
    for (let dy = -reach; dy <= reach; dy++)
      for (let dx = -reach; dx <= reach; dx++) {
        const [x, y] = [now.x + dx, now.y + dy];
        if (x < 0 || y < 0 || x >= width || y >= height || kind[y * width + x] === SKY) continue;
        const far = Math.sqrt(dx * dx + dy * dy) / wide;
        add(x, y, flash * (0.9 * Math.exp(-far * far) + 0.12 * Math.exp(-far)), lights.sun);
        const uneven = 1 + 1.1 * grained(x * 7 + now.own, y * 7);
        add(x, y, scar * Math.exp((-far * far) / 1.6) * uneven, ember);
      }
  };

  /** A rock that is left over goes by, tumbling, and shines when a flat side of it turns to the
   * Sun. */
  const wander = (tick: number) => {
    const turn = Math.floor(tick / WANDER);
    const own = turn % 1e9;
    if (tick % WANDER === Math.floor(hash(own, 9) * (WANDER - PASSES)) && hash(own, 10) < 0.7) {
      const place = find(own, 40, (i) => kind[i] === SKY && !stirs[i]);
      events.wander = place && { began: tick, own, ...place };
    }
    const now = events.wander;
    if (!now) return;
    const past = (tick - now.began) / PASSES;
    if (past < 0 || past >= 1) {
      events.wander = undefined;
      return;
    }
    const goes = 2 * Math.PI * hash(now.own, 13);
    const long = scale * 120 * (past - 0.5);
    const [x, y] = [now.x + long * Math.cos(goes), now.y + long * 0.6 * Math.sin(goes)];
    const i = Math.round(y) * width + Math.round(x);
    if (x < 1 || y < 1 || x >= width - 2 || y >= height - 2 || kind[i] !== SKY || stirs[i]) return;
    const tumbles =
      0.5 +
      0.32 * Math.sin((tick - now.began) * 0.33) +
      0.18 * Math.sin((tick - now.began) * 0.21 + 1);
    const much = Math.sin(Math.PI * past) ** 0.5 * (0.1 + 0.9 * tumbles ** 3);
    point(x, y, 0.95 * much, lights.sun);
  };

  return {
    /** Something small that may glow, of the picture being made. */
    spark(y: number, own: Spark) {
      coming[y]?.push(own);
    },
    /** Forgets what of the last picture never came to be painted. */
    clear() {
      for (const row of coming) row.length = 0;
    },
    /** Forgets what was under way: another hour has other places. */
    leap() {
      events.storm = events.fall = events.wander = undefined;
    },
    /** Takes a row just made: its light, how far off it is, and what it says of itself. */
    note(y: number, own: Float32Array, deep: Float32Array, balls: Uint8Array, marks: Marks) {
      const from = y * width;
      light.set(own, from * 3);
      fresh[y] = 1;
      for (let x = 0; x < width; x++) {
        const o = (x & ~1) * 3;
        const most = Math.max(own[o] as number, own[o + 1] as number, own[o + 2] as number);
        // Both of a pair stir as the first of them does.
        const stir = marks.stir[x & ~1] as number;
        const much = stir & 255;
        const seen = smooth(...SEEN, (much * most) / 255);
        stirs[from + x] = (stir & ~255) | (much * seen);
      }
      const kept = (coming[y] as Spark[]).filter(({ x, kind }) =>
        kind === "star" ? deep[x] === Number.POSITIVE_INFINITY && !marks.stir[x] : true,
      );
      for (let x = 0; x < width; x++) {
        const cloud = marks.cloud[x] as number;
        kind[from + x] =
          deep[x] === Number.POSITIVE_INFINITY
            ? SKY
            : balls[x]
              ? BALL
              : EARTH + Math.round(CLOUDED * clamp(cloud));
        const chance = hash(x + 7, y + 13);
        const shine = marks.shine[x] as number;
        if (shine > 0 && chance < 0.0018 + 0.034 * shine)
          kept.push({
            x,
            kind: "glitter",
            own: from + x,
            bright: 0.2 + 0.9 * shine ** 0.7,
            color: lights.sun,
          });
        else if (chance > 1 - 0.04 * (marks.lives[x] as number))
          kept.push({
            x,
            kind: "plankton",
            own: from + x,
            bright: 0.42,
            color: lights.shoal,
          });
        else if (chance > 0.9975 && marks.stir[x] && (own[x * 3] as number) > 0.45)
          kept.push({ x, kind: "bubble", own: from + x, bright: 0.7, color: glowing(0.84) });
      }
      rows[y] = kept;
      coming[y] = [];
    },
    /** Paints what lives at a tick. */
    glint(tick: number) {
      field.at(tick);
      const round = Math.floor(tick / TURNS) & 1;
      for (let y = 0; y < height; y++) {
        const all = fresh[y] === 1;
        fresh[y] = 0;
        const step = all ? 2 : 2 * TURNS;
        const first = all ? 0 : 2 * ((((tick - 3 * y) % TURNS) + TURNS) % TURNS);
        const from = y * width;
        for (let x = first; x < width; x += step) {
          const stir = stirs[from + x] as number;
          const much = stir & 255;
          if (!much) continue;
          // What swings little or slowly is looked at half as often.
          const gentle = much < GENTLE || Math.abs(((stir >> 8) & 255) - 128) < SLOW;
          if (gentle && !all && ((x >> 1) + y + round) & 1) continue;
          // Two beside each other go together.
          const swells = field.gain(stir, FINE);
          if (!all && swells === swelled[from + x]) continue;
          const gain = swells / FINE;
          for (let at = x; at < Math.min(width, x + 2); at++) {
            const i = from + at;
            swelled[i] = swells;
            words[i] = inks.ink(
              (light[i * 3] as number) * gain,
              (light[i * 3 + 1] as number) * gain,
              (light[i * 3 + 2] as number) * gain,
              threshold(at, y),
              kind[i] !== SKY,
            );
          }
        }
      }
      [were, lit] = [lit, were];
      lit.length = 0;
      for (const i of were) {
        glow.fill(0, i * 3, i * 3 + 3);
        glows[i] = 0;
      }
      for (let y = 0; y < height; y++) for (const own of rows[y] as Spark[]) spark(own, y, tick);
      storm(tick);
      fall(tick);
      wander(tick);
      for (const i of were) if (!glows[i]) lay(i, i % width, (i / width) | 0);
      for (const i of lit) lay(i, i % width, (i / width) | 0);
    },
  };
}

/** Fades to nothing at the edge of a square about a place. */
const smoothEdge = (reach: number, dx: number, dy: number) =>
  Math.max(0, 1 - (dx * dx + dy * dy) / (reach * reach));
export type Life = ReturnType<typeof createLife>;
