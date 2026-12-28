/** What stirs in the star nursery while nobody is looking: light that flows along the folds
 * of the gas, breathes round each star and streams off the dust, far stars that glimmer,
 * and motes that catch the light. */
import { pixelArt } from "@matter/ui";
import type { Form } from "./nursery-form.ts";
import { billows, coarse, type Steps } from "./nursery-gas.ts";
import { smooth } from "./scene-noise.ts";

const { hash, seeded } = pixelArt;

/** One long uneven swell that everything here moves by, each from its own place in it and at
 * its own pace: so many steps to a rise or a fall, and so many till it comes round. */
const RISE = 64;
const ROUND = 4096;
const SWELL = (() => {
  const next = seeded(0x91e7);
  const ends = Float32Array.from({ length: ROUND / RISE }, () => next() * 2 - 1);
  return Float32Array.from({ length: ROUND }, (_, i) => {
    const n = Math.floor(i / RISE);
    const [from, to] = [ends[n] as number, ends[(n + 1) % ends.length] as number];
    return from + (to - from) * smooth(0, 1, (i % RISE) / RISE);
  });
})();
/** The swell at a step, -1 to 1. */
export const swell = (at: number) => SWELL[at & (ROUND - 1)] as number;
/** How far the swell has come at a tick, for what rises or falls in so many seconds. */
export const paced = (tick: number, seconds: number) =>
  Math.floor((tick * (RISE / (8 * seconds))) % ROUND);

/** Where a star is in the swell as it breathes: each in its own time, great ones slower. */
export const breathing = (k: number, great: boolean, tick: number) =>
  paced(tick, (great ? 3.4 : 1.8) * (1 + 0.8 * hash(k, 7))) + k * 613;

/** How a flare comes and goes, by ticks since it began to be seen: quickly, then slowly. */
const FADES = 480;
const FLARE = Float32Array.from(
  { length: FADES + 1 },
  (_, t) => smooth(0, 14, t) * Math.exp(-Math.max(0, t - 14) / 70) * smooth(FADES, FADES / 2, t),
);
export const flareAt = (since: number) =>
  FLARE[since < 0 ? 0 : since > FADES ? 0 : since] as number;
/** Some star flares about this often, in ticks: every three minutes. */
const FLARES = 8 * 60 * 3;
/** Which star flares, of those there are, and how many ticks ago it began. */
export const flaring = (tick: number, stars: readonly number[]) => {
  const n = Math.floor(tick / FLARES);
  // Each draws its own lot, so that one more being born hardly ever changes whose it is.
  const which = stars.reduce((a, b) => (hash(n, b) > hash(n, a) ? b : a), stars[0] ?? -1);
  return { which, since: Math.floor((tick % FLARES) - hash(n, 911) * (FLARES - FADES)) };
};

/** Where each pixel is in the swell. */
export interface Currents {
  /** Along the folds of the open gas, and across them. */
  along: Int16Array;
  across: Int16Array;
  /** How much sooner or later than its star a patch brightens. */
  patch: Int16Array;
  /** For what streams off dust in wisps, toward the heart of the light. */
  stream: Int16Array;
}
export function* makeCurrents(
  { unit, near, heart }: Form,
  width: number,
  height: number,
): Steps<Currents> {
  const count = width * height;
  const [along, across] = [new Int16Array(count), new Int16Array(count)];
  const [patch, stream] = [new Int16Array(count), new Int16Array(count)];
  const slow = yield* coarse(width, height, Math.max(1, Math.round(4 * unit)), 4, (x, y, into) => {
    const [u, v] = [x / unit, y / unit];
    // The gas was drawn out by eddies, so what moves evenly where it came from curls here.
    const [ox, oy] = near.from(u, v);
    into[0] = RISE * (ox / 44 + 7 * billows(ox * 0.011, oy * 0.024, 2, 611));
    into[1] = RISE * (oy / 52 + 8 * billows(ox * 0.016, oy * 0.013, 2, 617));
    into[2] = RISE * 3.4 * billows(u * 0.034, v * 0.034, 2, 619);
    const gone = Math.hypot(x - heart.x, y - heart.y) / unit;
    into[3] = RISE * (gone / 13 + 6 * billows(u * 0.05, v * 0.05, 2, 631));
  });
  for (let y = 0, i = 0; y < height; y++) {
    yield;
    for (let x = 0; x < width; x++, i++) {
      const at = slow(x, y);
      along[i] = at[0] as number;
      across[i] = at[1] as number;
      patch[i] = at[2] as number;
      stream[i] = at[3] as number;
    }
  }
  return { along, across, patch, stream };
}

/** A far star that glimmers now and then: how strongly at most, and its own two paces. */
export interface Glimmer {
  x: number;
  y: number;
  color: pixelArt.Rgb;
  most: number;
  quick: number;
  slow: number;
  from: number;
}
/** How much a far star gives beyond its steady light: a short swell, in a stretch when it
 * has any. */
export const glint = ({ most, quick, slow, from }: Glimmer, tick: number) => {
  const awake = smooth(-0.5, 0.3, swell(paced(tick, slow) + from));
  return awake && most * awake * smooth(-0.25, 0.65, swell(paced(tick, quick) + from * 7));
};

/** A mote of dust: where it is about, which way it drifts, and how long it is lit. */
export interface Mote {
  x: number;
  y: number;
  /** The sheet it floats before. */
  sheet: number;
  /** How far it drifts while it is lit, right and down. */
  dx: number;
  dy: number;
  ticks: number;
  most: number;
  /** How hot it is, 0–1, from ember to gold. */
  heat: number;
}
/** Where a mote is and how much light it catches; each time it is lit it is another one. */
export const moteAt = (mote: Mote, n: number, tick: number, unit: number) => {
  const at = tick + Math.floor(hash(n, 71) * mote.ticks);
  const turn = Math.floor(at / mote.ticks);
  const share = hash(turn & 0xffff, n + 1000);
  if (share > 0.6) return;
  const f = (at % mote.ticks) / mote.ticks;
  const about = (seed: number) => (hash((turn & 0xffff) + seed, n) - 0.5) * 14 * unit;
  return {
    x: mote.x + about(3) + mote.dx * f,
    y: mote.y + about(5) + mote.dy * f,
    share: mote.most * (1 - share) * Math.sin(Math.PI * f) ** 2,
  };
};
/** Motes over the dust: most hang before its dark sides, where there is nothing else to see,
 * and some boil off its burning edges toward the light. */
export function makeMotes(
  { dust, heart, unit }: Form,
  seen: readonly Float32Array[],
  width: number,
  height: number,
) {
  const next = seeded(0x307e);
  const motes: Mote[] = [];
  // A mote is a pixel on any stage, so a small one has fewer, or they would crowd it.
  const tries = 1000 * Math.sqrt((width * height) / 207360);
  for (let n = 0; n < tries; n++) {
    const [x, y] = [next() * width, next() * height];
    const [much, pace, heat, way] = [next(), next(), next(), next() - 0.5];
    const i = Math.floor(y) * width + Math.floor(x);
    const s = dust.findLastIndex(
      ({ hides, shed }, s) =>
        ((hides[i] as number) > 0.8 || (shed[i] as number) > 0.35) &&
        (seen[s]?.[i] as number) > 0.5,
    );
    if (s < 0) continue;
    const boils = (dust[s]?.shed[i] as number) > 0.35;
    if (next() > (boils ? 0.6 : 0.16)) continue;
    const toward = Math.atan2(heart.y - y, heart.x - x) + way * (boils ? 1.2 : 4);
    const long = (boils ? 9 : 4) * unit * (0.5 + pace);
    motes.push({
      ...{ x, y, sheet: s + 1, heat: boils ? 0.4 + 0.6 * heat : 0.8 * heat },
      ...{ dx: Math.cos(toward) * long, dy: Math.sin(toward) * long },
      ...{ ticks: Math.round(26 + 34 * pace), most: 0.35 + 0.65 * much ** 3 },
    });
  }
  return motes;
}
