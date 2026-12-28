import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import { sweep } from "./grain.ts";
import { smooth } from "./noise.ts";

const { hash, mix, rgb, seeded } = pixelArt;

/** What lives in the sky between one picture and the next: lights that swell and
 * fade where the picture has light, and stars that travel. Each has its own time
 * and strength, a few strong and many faint, and what it is going to do it keeps,
 * so a new picture coming up never cuts one short. */

/** A place a light can stir: in art pixels, how strong it is there, 0–1, its own
 * colour, and for one that travels which way it goes, up to 1 at full speed. */
export interface Place {
  x: number;
  y: number;
  strong: number;
  color: readonly [number, number, number];
  goes?: readonly [number, number];
}
/** A star on its way: where, and which way it goes, up to 1 at full speed. */
export interface Course {
  x: number;
  y: number;
  goes: readonly [number, number];
}
/** What a finished picture has that can stir. */
export interface Lights {
  /** Its single stars and clusters, `strong` as they show there. */
  points: readonly { x: number; y: number; strong: number }[];
  courses: readonly Course[];
  /** Where stars are being born, for the ones that flare. */
  births: readonly (readonly [number, number])[];
  /** How much of a pixel's light is of clouds, of gas and young stars, 0–1, and not
   * the smooth glow of old ones. */
  cloudy: (pixel: number) => number;
}

/** One kind of light: how often each of them comes, how long it is seen, in ticks,
 * the share of that in which it swells, and how much rarer strong ones are. */
interface Kind {
  every: number;
  lasts: readonly [number, number];
  swells: number;
  uneven: number;
}
const KINDS = {
  /** A star or a cluster glints for three to six seconds: the sky is shown at every
   * other tick, and a quicker one would be seen to step. */
  point: { every: 260, lasts: [26, 52], swells: 0.45, uneven: 1.5 },
  /** So does one of the countless stars in the galaxies' own light. */
  grain: { every: 230, lasts: [26, 50], swells: 0.45, uneven: 1.7 },
  /** A cloud of them brightens, as an ember does, and sinks back. */
  ember: { every: 150, lasts: [60, 130], swells: 0.45, uneven: 1.2 },
  /** A star is followed for half a minute or more on its way. */
  traveller: { every: 420, lasts: [220, 400], swells: 0.5, uneven: 0.7 },
  /** A nova flares in two seconds and takes a quarter of a minute to fade. */
  nova: { every: 460, lasts: [100, 190], swells: 0.14, uneven: 0.6 },
  /** And every few minutes a supernova outshines everything near it. */
  supernova: { every: 1700, lasts: [330, 420], swells: 0.06, uneven: 0.2 },
} as const satisfies Record<string, Kind>;
type Name = keyof typeof KINDS;
const NAMES = Object.keys(KINDS) as Name[];

/** The art pixels a star at full speed crosses in a tick: about three in ten seconds. */
const PACE = 0.042;
/** For how many art pixels there is one of a kind, where the picture is all light. */
const ROOM = { grain: 60, ember: 2200, traveller: 1500 } as const;
/** The most any colour of a cloud brightens to, of 255. */
const FULL = 240;
/** The side of the sheet of cloud, in art pixels. */
const TORN = 128;
/** Of how many places looked at in a picture one can be a pool's. */
const LOOKS = 24;
/** How far from the ground, of 255, light has to be to stir, and where there is all of it. */
const LIT = [14, 110] as const;

/** The lights of one kind: what each is doing, and from and until when that holds. */
interface Flock {
  kind: Kind;
  salt: number;
  pool: readonly Place[];
  count: number;
  from: Float64Array;
  until: Float64Array;
  begins: Float64Array;
  lasts: Float64Array;
  strong: Float64Array;
  place: (Place | undefined)[];
}

export function createLife(
  palette: ThemePalette,
  width: number,
  height: number,
  small: boolean,
  data: Uint8ClampedArray,
) {
  const dark = palette.mode === "dark";
  const pale = rgb(dark ? palette.bright_foreground : palette.background);
  const ember = rgb(mix(palette.red, palette.yellow, 0.5));
  const ground = rgb(palette.darker_background);
  const [g0, g1, g2] = ground;
  // Words lie over all of it on a phone, so there it is softer.
  const calm = small ? 0.5 : 1;
  const next = seeded(0x11fe);
  /** A sheet of cloud, thick and thin, that repeats: embers are cut from it. */
  const torn = Float32Array.from({ length: TORN * TORN }, (_, at) => {
    const [u, v] = [(at % TORN) / 16, Math.floor(at / TORN) / 16];
    return smooth(0.36, 0.7, sweep(u, v, 4, 91));
  });
  /** The places every picture is looked at in. */
  const looks = Array.from({ length: Math.round((width * height) / LOOKS) }, () => ({
    x: Math.floor(next() * width),
    y: Math.floor(next() * height),
    keep: next(),
  }));
  const flocks = Object.fromEntries(
    NAMES.map((name, n) => {
      const flock: Flock = {
        kind: KINDS[name],
        salt: (n + 1) * 100_003,
        pool: [],
        count: 0,
        from: new Float64Array(0),
        until: new Float64Array(0),
        begins: new Float64Array(0),
        lasts: new Float64Array(0),
        strong: new Float64Array(0),
        place: [],
      };
      return [name, flock];
    }),
  ) as Record<Name, Flock>;

  /** Mixes a colour into a pixel. */
  const lay = (
    x: number,
    y: number,
    [r, g, b]: readonly [number, number, number],
    share: number,
  ) => {
    if (x < 0 || y < 0 || x >= width || y >= height || share < 0.015) return;
    const by = Math.min(1, share);
    const at = (y * width + x) * 4;
    data[at] = (data[at] as number) + (r - (data[at] as number)) * by;
    data[at + 1] = (data[at + 1] as number) + (g - (data[at + 1] as number)) * by;
    data[at + 2] = (data[at + 2] as number) + (b - (data[at + 2] as number)) * by;
  };
  /** A point of light, with arms where it is strong. */
  const glint = ({ x, y, color }: Place, share: number) => {
    lay(x, y, color, share);
    const arms = 0.5 * (share - 0.45);
    if (arms <= 0) return;
    lay(x + 1, y, color, arms);
    lay(x - 1, y, color, arms);
    lay(x, y + 1, color, arms);
    lay(x, y - 1, color, arms);
  };
  /** Makes what is there stand out more from the ground, round a place: a cloud with
   * ragged edges, cut from the `n`th part of the torn sheet. */
  const kindle = (x: number, y: number, reach: number, by: number, n: number) => {
    const [ox, oy] = [Math.floor(TORN * hash(n, 81)), Math.floor(TORN * hash(n, 83))];
    const top = Math.max(0, Math.ceil(y - reach));
    const bottom = Math.min(height - 1, Math.floor(y + reach));
    const left = Math.max(0, Math.ceil(x - reach));
    const right = Math.min(width - 1, Math.floor(x + reach));
    const inside = 1 / (reach * reach);
    for (let py = top; py <= bottom; py++) {
      const row = ((py + oy) % TORN) * TORN;
      const down = 1 - (py - y) ** 2 * inside;
      for (let px = left; px <= right; px++) {
        const far = down - (px - x) ** 2 * inside;
        if (far <= 0) continue;
        const at = (py * width + px) * 4;
        const [r, g, b] = [data[at] as number, data[at + 1] as number, data[at + 2] as number];
        // In the dark no further than its strongest colour can go, or its hue would turn.
        const more = Math.min(
          by * far * far * (torn[row + ((px + ox) % TORN)] as number),
          dark ? FULL / Math.max(r, g, b, 1) - 1 : 1,
        );
        if (more < 0.01) continue;
        data[at] = r + (r - g0) * more;
        data[at + 1] = g + (g - g1) * more;
        data[at + 2] = b + (b - g2) * more;
      }
    }
  };
  /** A star between pixels is shared among the four it touches. */
  const travel = (fx: number, fy: number, color: Place["color"], share: number) => {
    const [x, y] = [Math.floor(fx), Math.floor(fy)];
    const [u, v] = [fx - x, fy - y];
    lay(x, y, color, share * (1 - u) * (1 - v));
    lay(x + 1, y, color, share * u * (1 - v));
    lay(x, y + 1, color, share * (1 - u) * v);
    lay(x + 1, y + 1, color, share * u * v);
  };
  /** A star that flares: white at first, redder as it fades, with arms `reach` long. */
  const flare = ({ x, y }: Place, bright: number, age: number, reach: number) => {
    const cools = 0.55 * smooth(0.15, 0.8, age);
    const color = [0, 1, 2].map(
      (k) => (pale[k] as number) + ((ember[k] as number) - (pale[k] as number)) * cools,
    ) as unknown as Place["color"];
    lay(x, y, color, 1.15 * bright);
    for (let step = 1; step <= reach; step++) {
      const by = bright * 0.6 * (1 - (step - 1) / reach) ** 1.6;
      lay(x + step, y, color, by);
      lay(x - step, y, color, by);
      lay(x, y + step, color, by);
      lay(x, y - step, color, by);
    }
  };

  /** Decides what a light does next, in the span of time that `tick` falls in. */
  const decide = (flock: Flock, n: number, tick: number) => {
    const { kind, salt, pool, from, until, begins, lasts, strong, place } = flock;
    const own = salt + n * 8;
    const shift = Math.floor(hash(own, 1) * kind.every);
    const turn = Math.floor((tick + shift) / kind.every);
    const cast = (k: number) => hash(own + k, turn % 1e6);
    const start = turn * kind.every - shift;
    const [least, most] = kind.lasts;
    const long = least + (most - least) * cast(2);
    from[n] = start;
    until[n] = start + kind.every;
    lasts[n] = long;
    begins[n] = start + (kind.every - long) * cast(3);
    const found = pool[Math.floor(cast(4) * pool.length)];
    place[n] = found;
    strong[n] = found ? calm * found.strong * (0.16 + 0.84 * cast(5) ** kind.uneven) : 0;
  };
  /** Calls `show` for each light of a kind that is seen at `tick`, with how bright
   * it is and how far through its time. */
  const each = (
    name: Name,
    tick: number,
    show: (place: Place, bright: number, age: number, n: number) => void,
  ) => {
    const flock = flocks[name];
    const { kind, from, until, begins, lasts, strong, place } = flock;
    for (let n = 0; n < from.length; n++) {
      if (tick >= (until[n] as number) || tick < (from[n] as number)) {
        // One the new picture has no room for has burnt out.
        if (n >= flock.count) continue;
        decide(flock, n, tick);
      }
      const age = (tick - (begins[n] as number)) / (lasts[n] as number);
      const at = place[n];
      if (age <= 0 || age >= 1 || !at) continue;
      const fades = 1 - smooth(kind.swells, 1, age);
      const bright = smooth(0, kind.swells, age) * fades * (strong[n] as number);
      show(at, bright, age, n);
    }
  };
  /** Gives a kind its pool and as many lights as it is to have. */
  const fill = (name: Name, pool: readonly Place[], count: number) => {
    const flock = flocks[name];
    flock.pool = pool;
    flock.count = pool.length > 0 ? Math.round(count) : 0;
    if (flock.count <= flock.from.length) return;
    const longer = (list: Float64Array) => {
      const more = new Float64Array(Math.ceil(1.25 * flock.count));
      more.set(list);
      return more;
    };
    flock.from = longer(flock.from);
    flock.until = longer(flock.until);
    flock.begins = longer(flock.begins);
    flock.lasts = longer(flock.lasts);
    flock.strong = longer(flock.strong);
  };

  return {
    /** Takes in a finished picture. Lights already lit burn on, unless it is one of
     * another time altogether (`afresh`). */
    settle(picture: Uint32Array, { points, courses, births, cloudy }: Lights, afresh: boolean) {
      const channel = (at: number, k: number) => ((picture[at] as number) >>> (8 * k)) & 255;
      /** How far a pixel stands out from the ground. */
      const lit = (at: number) =>
        Math.max(
          Math.abs(channel(at, 0) - g0),
          Math.abs(channel(at, 1) - g1),
          Math.abs(channel(at, 2) - g2),
        );
      /** A star's colour in the light round it: that light's own hue, as bright as can be. */
      const hueAt = (at: number, white: number): Place["color"] => {
        const own = [channel(at, 0), channel(at, 1), channel(at, 2)];
        const by = 255 / Math.max(1, ...own);
        return own.map(
          (value, k) => value * by + ((pale[k] as number) - value * by) * white,
        ) as unknown as Place["color"];
      };
      const grains: Place[] = [];
      const embers: Place[] = [];
      const olds: Place[] = [];
      for (const { x, y, keep } of looks) {
        const at = y * width + x;
        const light = lit(at);
        const enough = smooth(...LIT, light);
        if (keep >= enough) continue;
        // The brightest pixel beside it is the star that glints.
        let [best, most] = [at, light];
        if (x > 0 && y > 0 && x < width - 1 && y < height - 1)
          for (const beside of [at - width, at - 1, at + 1, at + width]) {
            const there = lit(beside);
            if (there > most) [best, most] = [beside, there];
          }
        const place = { x: best % width, y: Math.floor(best / width), color: hueAt(best, 0.5) };
        grains.push({ ...place, strong: 0.95 });
        const cloud = cloudy(at);
        // The smooth glow of old stars has no clouds to brighten.
        if (cloud > 0.2) embers.push({ ...place, strong: 0.65 * cloud });
        if (light > 50 && light < 190) olds.push({ ...place, strong: 1 });
      }
      const area = width * height;
      fill(
        "point",
        points.map(({ x, y, strong }) => ({
          x,
          y,
          strong,
          color: hueAt(y * width + x, 0.6),
        })),
        points.length * 0.8,
      );
      fill("grain", grains, (grains.length * LOOKS) / ROOM.grain);
      fill("ember", embers, (embers.length * LOOKS) / ROOM.ember);
      const travellers = courses.flatMap(({ x, y, goes }) => {
        const [px, py] = [Math.floor(x), Math.floor(y)];
        if (px < 0 || py < 0 || px >= width || py >= height) return [];
        return [{ x, y, goes, strong: 0.85, color: hueAt(py * width + px, 0.65) }];
      });
      fill("traveller", travellers, area / ROOM.traveller);
      const newborn = births.map(([x, y]) => ({
        x: Math.floor(x),
        y: Math.floor(y),
        strong: 1,
        color: pale,
      }));
      fill("nova", olds.concat(newborn), 3);
      fill("supernova", olds.concat(newborn), 1);
      if (afresh) for (const name of NAMES) flocks[name].until.fill(0);
    },
    /** Lights what is alive at `tick`, over the picture that is up. */
    stir(tick: number) {
      each("ember", tick, ({ x, y }, bright, _, n) =>
        kindle(x, y, 10 + 13 * hash(n, 71) ** 2, bright, n),
      );
      each("grain", tick, glint);
      each("point", tick, glint);
      each("traveller", tick, ({ x, y, goes, color }, bright, age, n) => {
        if (!goes) return;
        const on =
          (age - 0.5) * (flocks.traveller.lasts[n] as number) * PACE * (0.6 + 0.8 * hash(n, 73));
        travel(x + goes[0] * on, y + goes[1] * on, color, bright);
      });
      each("nova", tick, (place, bright, age) => flare(place, bright, age, 2));
      each("supernova", tick, (place, bright, age) => {
        kindle(place.x, place.y, 18, 0.45 * bright, 0);
        flare(place, bright, age, 5);
      });
    },
  };
}
