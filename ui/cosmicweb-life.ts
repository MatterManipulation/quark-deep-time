import { pixelArt } from "@matter/ui";
import { crowdOf } from "./cosmicweb-crowd.ts";
import { GASES, type Lifts, SHINES } from "./cosmicweb-inks.ts";
import { smooth } from "./scene-noise.ts";

const { hash } = pixelArt;

/** A galaxy as a point of light: where, how bright, how old its light is, 0 to 1, and which
 * one it is, whatever picture it is seen in. */
export interface Point {
  which: number;
  x: number;
  y: number;
  flux: number;
  old: number;
}
/** Light that runs down a thread of gas now and then. */
export interface Stream {
  which: number;
  /** The places it passes, x and y by turns, a pixel apart. */
  way: Float32Array;
  /** How long a stretch of its way is lit at once, in pixels, and how wide. */
  long: number;
  wide: number;
}
/** A place where gas glows up and dies down. */
export interface Ember {
  which: number;
  x: number;
  y: number;
  /** How far about it, in pixels, and how much brighter it makes that at most. */
  wide: number;
  much: number;
}
/** Something that turns, a few of its pixels a tick. */
export interface Turning {
  /** Works it out whole for a tick, for whoever paints it next. */
  settle(tick: number): void;
  /** Goes on to a tick, and calls `dab` with each pixel that changed. */
  turn(tick: number, dab: (i: number) => void): void;
  /** In how many ticks it sees to all of its pixels. */
  round: number;
}
/** All that lives in a picture. */
export interface Living {
  points: readonly Point[];
  streams: readonly Stream[];
  embers: readonly Ember[];
  turning: readonly Turning[];
  /** How much of the light that runs down threads each pixel takes, `EVEN` for all of it:
   * strands of gas take more than the haze between them. */
  takes: Uint8Array;
}
export const EVEN = 64;

/** A galaxy may glimmer once in so many ticks, some more seldom by up to so many, and takes
 * so many at least and at most. */
const [SELDOM, SELDOMER] = [260, 420] as const;
const GLINTS = [14, 44] as const;
/** Those at least so bright do so more often, by so many times, and no more than about so
 * many of them each time. Of the faintest, so great a share does. */
const [BRIGHT, SOONER, MANY, FAINTLY] = [0.9, 3, 280, 0.22] as const;
/** The same of light that runs down a thread, how much brighter it makes that at most, and
 * how far apart its places are lit, in its width. */
const STREAMS = { times: [480, [130, 290], 1], much: 2.3, apart: 0.9 } as const;
/** The same of an ember. */
const EMBERS = [230, [40, 110], 1] as const;
/** Every ember is seen to once in so many ticks, unless it changed by less than so much. */
const [TENDED, LEAST] = [4, 0.03] as const;
/** Pixels to a side of the cells that gas glows in. */
const CELL = 2;
/** A quasar lights somewhere once in every so many ticks, takes so many to its brightest and
 * so many to burn out. */
const [LIGHTS, KINDLES, BURNS] = [1300, 14, 230] as const;
/** How far it warms the gas about it, in pixels, and how much. */
const [WARMS, WARMLY] = [26, 0.8] as const;

/** Light in cells: how much there is, and the steps of it that are painted. */
interface Light {
  now: Float32Array;
  shown: Uint8Array;
}
const lightOf = (cells: number): Light => ({
  now: new Float32Array(cells),
  shown: new Uint8Array(cells),
});

/** How a star's light thins out about it, by how far off a place is, squared, in its width:
 * a sharp heart, and faint light as far as `HALO`. */
const [HALO, THINS] = [3.6, 32] as const;
const thins = Float32Array.from(
  { length: HALO ** 2 * THINS + 1 },
  (_, k) => (1 + k / THINS) ** -1.6 - 0.016,
);

/** What stirs between one picture and the next: light runs down the threads, gas glows,
 * galaxies glimmer, spirals turn, and now and then a quasar lights. `dab` paints a pixel
 * anew, with what `lifts` holds of it: of the picture before, where it `melts` into this one
 * and hasn't yet. */
export function lifeOf(width: number, height: number, dab: (i: number, melts: boolean) => void) {
  const size = width * height;
  const lifts: Lifts = {
    gas: new Uint8Array(size),
    stars: new Uint8Array(size),
    age: new Uint8Array(size),
  };
  // Glowing gas is soft, so its light is gathered in cells of so many pixels a side.
  const across = Math.ceil(width / CELL);
  const down = Math.ceil(height / CELL);
  /** What embers and streams light a cell with, and as much of it as was painted. */
  const glow = lightOf(across * down);
  const flow = lightOf(across * down);
  /** The cells streams light now, and the ones they lit before. */
  let [flows, flowed]: [number[], number[]] = [[], []];
  /** What stars light a pixel with, those they light now, and those they lit before. */
  const shone = new Float32Array(size);
  let [lights, lit]: [number[], number[]] = [[], []];
  const points = crowdOf<Point>();
  const streams = crowdOf<Stream>();
  const embers = crowdOf<Ember>();
  let living: Living = {
    points: [],
    streams: [],
    embers: [],
    turning: [],
    takes: new Uint8Array(size),
  };
  /** How many bright galaxies are in the picture. */
  let brights = 0;
  /** The quasar of a turn, where it was last seen. */
  let quasar: { turn: number; at: Point | undefined } = { turn: -1, at: undefined };

  /** Paints a cell if its light is seen to have changed. */
  const lay = ({ now, shown }: Light, cell: number) => {
    const level = Math.round((now[cell] as number) * GASES);
    if (shown[cell] === level) return;
    shown[cell] = level;
    const [embered, streamed] = [glow.shown[cell] as number, flow.shown[cell] as number];
    const left = (cell % across) * CELL;
    const top = Math.floor(cell / across) * CELL;
    const [right, bottom] = [Math.min(width, left + CELL), Math.min(height, top + CELL)];
    for (let y = top; y < bottom; y++)
      for (let i = y * width + left; i < y * width + right; i++) {
        const takes = (living.takes[i] as number) / EVEN;
        const much = Math.min(255, embered * (0.5 + 0.5 * takes) + streamed * takes + 0.5) | 0;
        if (lifts.gas[i] === much) continue;
        lifts.gas[i] = much;
        dab(i, true);
      }
  };
  /** Adds light to the cells about a place, less the farther from it. `lights` is told of
   * those that had none. */
  const add = (
    to: Float32Array,
    x: number,
    y: number,
    wide: number,
    much: number,
    lights?: number[],
  ) => {
    const [cx, cy, reach] = [x / CELL - 0.5, y / CELL - 0.5, wide / CELL];
    const top = Math.max(0, Math.ceil(cy - reach));
    const bottom = Math.min(down - 1, Math.floor(cy + reach));
    const left = Math.max(0, Math.ceil(cx - reach));
    const right = Math.min(across - 1, Math.floor(cx + reach));
    const share = 1 / (reach * reach);
    for (let j = top; j <= bottom; j++)
      for (let i = left; i <= right; i++) {
        const near = 1 - ((i - cx) * (i - cx) + (j - cy) * (j - cy)) * share;
        if (near <= 0) continue;
        const cell = j * across + i;
        const before = to[cell] as number;
        if (lights && before === 0) lights.push(cell);
        to[cell] = before + much * near * near;
      }
  };
  /** Lights a star at a pixel: a sharp heart about so wide, and light that thins out far
   * about it. */
  const shine = ({ x, y, old }: Point, wide: number, much: number) => {
    const reach = Math.ceil(wide * HALO);
    const finely = THINS / (wide * wide);
    for (let j = Math.max(0, y - reach); j <= Math.min(height - 1, y + reach); j++)
      for (let i = Math.max(0, x - reach); i <= Math.min(width - 1, x + reach); i++) {
        const off = ((i - x) * (i - x) + (j - y) * (j - y)) * finely + 0.5;
        if (off >= thins.length) continue;
        const own = much * (thins[off | 0] as number);
        const o = j * width + i;
        const before = shone[o] as number;
        if (own < 0.02 || own <= before) continue;
        if (before === 0) lights.push(o);
        shone[o] = own;
        lifts.age[o] = old * 255;
      }
  };

  /** Finds the quasar of a turn: any bright galaxy, the same one until it has burnt out. */
  const quasarOf = (turn: number): Point | undefined => {
    if (quasar.turn !== turn) {
      const luck = ({ which }: Point) => hash(which, turn);
      const bright = living.points.filter(({ flux }) => flux > 1.2);
      quasar = {
        turn,
        at: bright.length ? bright.reduce((a, b) => (luck(b) > luck(a) ? b : a)) : undefined,
      };
    }
    return quasar.at;
  };
  /** Lets light run down the threads. */
  const run = (tick: number, burns: readonly [Point, number] | undefined) => {
    for (const cell of flowed) flow.now[cell] = 0;
    streams.each(
      tick,
      1,
      () => STREAMS.times,
      ({ one: { way, long, wide } }, at, bright) => {
        if (bright < 0.03) return;
        const last = way.length / 2 - 1;
        const reach = Math.round(long / 2 / (wide * STREAMS.apart));
        for (let k = -reach; k <= reach; k++) {
          const place = at * last + k * wide * STREAMS.apart;
          if (place < 0 || place >= last) continue;
          const from = Math.floor(place) * 2;
          const t = place - Math.floor(place);
          const x = (way[from] as number) * (1 - t) + (way[from + 2] as number) * t;
          const y = (way[from + 1] as number) * (1 - t) + (way[from + 3] as number) * t;
          const much = STREAMS.much * bright * (1 - (k / (reach + 1)) ** 2);
          add(flow.now, x, y, wide, much, flows);
        }
      },
    );
    if (burns) add(flow.now, burns[0].x, burns[0].y, WARMS, WARMLY * burns[1], flows);
    for (const cell of flows) lay(flow, cell);
    for (const cell of flowed) if (flow.now[cell] === 0) lay(flow, cell);
    [flows, flowed] = [flowed, flows];
    flows.length = 0;
  };
  /** Sees to some of the embers. */
  const tend = (tick: number) => {
    embers.each(
      tick,
      TENDED,
      () => EMBERS,
      (own, _at, bright) => {
        const { x, y, wide, much } = own.one;
        const shows = much * bright;
        const more = shows - own.shows;
        if (more === 0 || (Math.abs(more) < LEAST && shows > 0)) return;
        own.shows = shows;
        add(glow.now, x, y, wide, more);
        const [left, right] = [x - wide, x + wide].map((at) => Math.floor(at / CELL)) as [
          number,
          number,
        ];
        const [top, bottom] = [y - wide, y + wide].map((at) => Math.floor(at / CELL)) as [
          number,
          number,
        ];
        for (let j = Math.max(0, top); j <= Math.min(down - 1, bottom); j++)
          for (let i = Math.max(0, left); i <= Math.min(across - 1, right); i++)
            lay(glow, j * across + i);
      },
    );
  };
  const glimmer = (tick: number, burns: readonly [Point, number] | undefined) => {
    const times = ({ which, flux }: Point) => {
      const every = SELDOM + hash(which, 6) * SELDOMER;
      return flux > BRIGHT
        ? ([Math.floor(every / SOONER), GLINTS, MANY / (brights + 1)] as const)
        : ([Math.floor(every), GLINTS, FAINTLY + 0.4 * smooth(0.1, BRIGHT, flux)] as const);
    };
    points.each(tick, 1, times, ({ one }, _at, bright) => {
      if (bright < 0.02) return;
      // A bright one has a halo of its own already, which a glint has to outshine.
      const more = smooth(0.15, 2.5, one.flux);
      const much = Math.sqrt(bright);
      shine(one, 0.55 + 1.35 * more * much, Math.min(1, much * (0.85 + 0.5 * more)));
    });
    if (burns) shine(burns[0], 0.8 + 1.9 * burns[1], Math.min(1, burns[1] * 1.5));
    const put = (i: number) => {
      const level = Math.round((shone[i] as number) * SHINES);
      if (lifts.stars[i] === level) return;
      lifts.stars[i] = level;
      dab(i, true);
    };
    for (const i of lights) put(i);
    for (const i of lit) if (shone[i] === 0) put(i);
    for (const i of lights) shone[i] = 0;
    [lights, lit] = [lit, lights];
    lights.length = 0;
  };
  /** The light of the quasar that burns at a tick, if one does. */
  const burning = (tick: number): readonly [Point, much: number] | undefined => {
    const turn = Math.floor(tick / LIGHTS);
    const age = tick - turn * LIGHTS - Math.floor(hash(turn, 7) * (LIGHTS - BURNS));
    if (age <= 0 || age >= BURNS) return undefined;
    const at = quasarOf(turn);
    return at && [at, smooth(0, KINDLES, age) * (1 - smooth(KINDLES, BURNS, age)) ** 1.5];
  };

  /** Whether nothing stirs, as in a picture that is held still. */
  let sleeps = true;
  /** Lights all that shines at a tick at once. */
  const wake = (tick: number) => {
    sleeps = false;
    for (const one of living.turning) {
      one.settle(tick);
      for (let k = 0; k < one.round; k++) one.turn(tick + k, (i) => dab(i, false));
    }
    const burns = burning(tick);
    glimmer(tick, burns);
    for (let k = 0; k < TENDED; k++) tend(tick - k);
    run(tick, burns);
  };
  /** Puts out all that shines, without painting. */
  const hush = () => {
    sleeps = true;
    for (const { now, shown } of [glow, flow]) {
      now.fill(0);
      shown.fill(0);
    }
    lifts.gas.fill(0);
    lifts.stars.fill(0);
    flowed.length = 0;
    lit.length = 0;
    quasar = { turn: -1, at: undefined };
  };
  const take = (next: Living, tick: number, sudden: boolean) => {
    living = next;
    brights = next.points.filter(({ flux }) => flux > BRIGHT).length;
    points.renew(next.points, tick, sudden);
    streams.renew(next.streams, tick, sudden);
    embers.renew(next.embers, tick, sudden);
  };

  return {
    lifts,
    /** Takes what lives in a new picture. It goes on from the one before, unless the clock
     * leapt to it, which is `sudden`: then nothing stirs until the next tick. */
    renew(next: Living, tick: number, sudden: boolean) {
      if (sudden) hush();
      take(next, tick, sudden);
      const seen = quasar.at && next.points.find(({ which }) => which === quasar.at?.which);
      if (seen) quasar.at = seen;
      if (!sleeps) for (const one of next.turning) one.settle(tick);
    },
    /** Holds the picture still, as it was gathered, and says whether anything stirred. It is
     * to be painted anew then. */
    still(): boolean {
      if (sleeps) return false;
      hush();
      take(living, 0, true);
      for (const one of living.turning) one.settle(0);
      return true;
    },
    /** Moves on to a tick. */
    stir(tick: number) {
      if (sleeps) {
        wake(tick);
        return;
      }
      const burns = burning(tick);
      for (const one of living.turning) one.turn(tick, (i) => dab(i, false));
      glimmer(tick, burns);
      tend(tick);
      // Every other tick does for what runs so slowly.
      if (tick % 2 === 0) run(tick, burns);
    },
  };
}
