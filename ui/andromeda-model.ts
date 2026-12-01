/** The Milky Way and Andromeda colliding, as our night sky shows it: the
 * sequence van der Marel et al. (2012) worked out from Hubble's measure of
 * Andromeda's sideways drift, which NASA drew as the sky from Earth. Times
 * are billions of years from now, distances kiloparsecs, angles on the sky
 * degrees unless named radians.
 *
 * Andromeda is 770 kpc away and closing at 110 km/s. Their first pass, 31 kpc
 * apart, comes 3.9 billion years from now; they swing out again, fall back
 * and are one galaxy by about 6 billion: an elliptical, Milkomeda, which then
 * only ages. Gaia and Hubble data since (Sawala et al. 2025) make a merger
 * within 10 billion years about a coin flip; this is the branch where it
 * comes. */

const HOUR = 3_600_000;
const RADIANS = Math.PI / 180;

/** Andromeda's bright disc, half its length, in kiloparsecs: about the 3°
 * its disc spans in a long exposure today. */
export const ANDROMEDA_RADIUS = 21;

/** A smooth curve through `points` ([time, value], times rising) that never
 * overshoots between them (Fritsch–Carlson), and holds its ends outside them. */
function curve(points: readonly (readonly [number, number])[]): (time: number) => number {
  const n = points.length;
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const slopes: number[] = [];
  for (let i = 0; i < n - 1; i++)
    slopes.push(
      ((ys[i + 1] as number) - (ys[i] as number)) / ((xs[i + 1] as number) - (xs[i] as number)),
    );
  const tangents = xs.map((_, i) => {
    if (n < 2) return 0;
    if (i === 0) return slopes[0] as number;
    if (i === n - 1) return slopes[n - 2] as number;
    const [a, b] = [slopes[i - 1] as number, slopes[i] as number];
    if (a * b <= 0) return 0;
    // A weighted harmonic mean of the slopes either side.
    const before = (xs[i] as number) - (xs[i - 1] as number);
    const after = (xs[i + 1] as number) - (xs[i] as number);
    const [wa, wb] = [2 * after + before, after + 2 * before];
    return (wa + wb) / (wa / a + wb / b);
  });
  return (time) => {
    if (time <= (xs[0] as number)) return ys[0] as number;
    if (time >= (xs[n - 1] as number)) return ys[n - 1] as number;
    let i = 0;
    while (time > (xs[i + 1] as number)) i++;
    const [x0, x1] = [xs[i] as number, xs[i + 1] as number];
    const h = x1 - x0;
    const s = (time - x0) / h;
    const [y0, y1] = [ys[i] as number, ys[i + 1] as number];
    const [m0, m1] = [(tangents[i] as number) * h, (tangents[i + 1] as number) * h];
    const s2 = s * s;
    const s3 = s2 * s;
    return (
      (2 * s3 - 3 * s2 + 1) * y0 + (s3 - 2 * s2 + s) * m0 + (-2 * s3 + 3 * s2) * y1 + (s3 - s2) * m1
    );
  };
}

/** How far Andromeda is: falling in faster and faster, past us 31 kpc away at
 * 3.87 billion years, out to about 115 kpc and back, merged by 5.87. */
export const distance = curve([
  [0, 770],
  [1, 660],
  [2, 520],
  [2.5, 430],
  [3, 330],
  [3.4, 220],
  [3.6, 150],
  [3.75, 95],
  [3.87, 31],
  [4, 52],
  [4.3, 95],
  [4.7, 115],
  [5.1, 85],
  [5.5, 38],
  [5.87, 12],
]);

/** Andromeda's half length on the sky at `time`, in degrees: 1.6° today,
 * as long as six full moons, and a third of the sky at the first pass. */
export const halfLength = (time: number) => Math.atan(ANDROMEDA_RADIUS / distance(time)) / RADIANS;

/** How much of the stage's half width Andromeda's half length spans today: a
 * fifth, a small galaxy far off in a field of stars. */
export const FAR = 0.2;

/** Half the stage's width on the sky while Andromeda is far, in degrees: a
 * fixed patch of sky, about 15° across, so Andromeda grows in it only as it
 * really would as it comes. */
const SKY = halfLength(0) / FAR;

/** How much of the stage's half width Andromeda's half length spans as it
 * comes close: once it would outgrow the fixed patch of sky, the view widens
 * with it, so it still grows, from filling the stage to past its sides. */
const filling = curve([
  [3, 1],
  [3.4, 1.1],
  [3.6, 1.2],
  [3.75, 1.3],
]);

/** The fixed patch of sky, or the view that follows Andromeda once it would
 * outgrow it, passing from one to the other smoothly. */
const approach = (time: number) => {
  const follow = halfLength(time) / filling(time);
  return (SKY ** 6 + follow ** 6) ** (1 / 6);
};

/** Half the stage's width on the sky at `time`, in degrees. While Andromeda
 * is far it is a fixed patch of sky; as it comes close the view follows it;
 * through the pass it opens to take in both galaxies and the Milky Way's
 * band, and stays wide for the merger and after. */
export function field(time: number): number {
  if (time <= 3.75) return approach(time);
  return Math.exp(wide(time));
}
const wide = curve([
  [3.75, Math.log(approach(3.75))],
  [3.8, Math.log(halfLength(3.8) / 1.38)],
  [3.85, Math.log(halfLength(3.85) / 1.5)],
  [3.9, Math.log(21)],
  [4, Math.log(24)],
  [4.2, Math.log(31)],
  [4.5, Math.log(40)],
  [4.9, Math.log(49)],
  [5.3, Math.log(48)],
  [6, Math.log(40)],
]);

/** Where Andromeda lies on the sky: the angle of its long axis from the
 * stage's horizontal, its width over its length, 77° inclined. The view is
 * turned so galactic north is to the right: the Milky Way's band then runs
 * up the right of the sky (a small upright stage turns it again, `stageOf`). */
export const ANDROMEDA = {
  /** Position angle 38° east of north, with north to the right. */
  angle: 38 * RADIANS,
  flat: Math.cos(77 * RADIANS),
} as const;

/** The Milky Way's band from Andromeda: its middle line 21.6° to the right,
 * running nearly up the sky. */
export const BAND = { offset: 21.6, angle: 82 * RADIANS, halfWidth: 7 } as const;

/** Where everything stands at `time`. Positions are degrees on the sky from
 * the stage's middle. */
export interface Scene {
  /** Half the stage's width, in degrees. */
  field: number;
  andromeda: {
    x: number;
    y: number;
    halfLength: number;
    angle: number;
    flat: number;
    /** How far the pass bends its disc into an S, and how far its tidal
     * tails reach, 0–1. */
    warp: number;
    tails: number;
    /** How far its disc has been shaken into a smooth glow, 0–1. */
    puff: number;
    /** How far the pass has torn its arms and dust into chaotic filaments, 0–1. */
    shred: number;
    presence: number;
  };
  milkyWay: {
    /** The band, while we still see our own disc edge-on. */
    band: { offset: number; angle: number; halfWidth: number; warp: number; presence: number };
    /** Its core, once it shows as a lobe of its own beside Andromeda's. */
    core: { x: number; y: number; radius: number; glow: number };
    /** Its stream, the arc it is drawn out into after the pass. */
    stream: number;
  };
  /** How fast stars are forming, 0–1: a little today, a burst at the pass. */
  starburst: number;
  /** Milkomeda, the elliptical they become: its glow, 0–1, and its
   * half-light radius in degrees, centred on the stage. */
  elliptical: { glow: number; radius: number };
  /** The final merger and what it leaves, each 0–1: `chaos`, the two cores
   * in one lopsided body tangled with dust and new stars; `lane`, the
   * dust lane across the new heart, as Centaurus A wears one; and
   * `loops`, the tails falling back round it. */
  merger: { chaos: number; lane: number; loops: number };
  /** Triangulum, M33, falling in after the merger: where it is on its orbit
   * round the new heart (`phase`, radians, and `reach`, the orbit's size in
   * half-light radii), its own size in degrees, how far it has been torn
   * into a stream (`stretch`, 0–1), and how much of it shows. */
  triangulum: { phase: number; reach: number; radius: number; stretch: number; presence: number };
  /** How far the young blue stars have died away, 0–1, once no more form. */
  age: number;
  /** Billions of years from now: shells form in generations by it. */
  time: number;
}

const ax = curve([
  [0, 0],
  [3.95, 0],
  [4.3, 9],
  [4.8, 15],
  [5.5, 8],
  [5.9, 0],
]);
const ay = curve([
  [0, 0],
  [3.95, 0],
  [4.3, -5],
  [4.8, -8],
  [5.5, -4],
  [5.9, 0],
]);
const angle = curve([
  [0, 38],
  [3.7, 38],
  [4.1, 22],
  [4.8, 12],
  [5.5, 20],
]);
const flatness = curve([
  [0, ANDROMEDA.flat],
  [3.7, ANDROMEDA.flat],
  [4.2, 0.36],
  [5, 0.5],
]);
const warp = curve([
  [0, 0],
  [3.7, 0],
  [3.85, 0.45],
  [3.95, 0.9],
  [4.3, 1.2],
  [5, 1.2],
]);
const shred = curve([
  [0, 0],
  [3.78, 0],
  [3.87, 0.45],
  [3.95, 0.7],
  [4.5, 0.8],
  [5.5, 0.8],
]);
const tails = curve([
  [0, 0],
  [3.78, 0],
  [3.95, 0.4],
  [4.5, 1],
  [5.6, 0.85],
  [6.4, 0.3],
  [7.5, 0],
]);
const puff = curve([
  [0, 0],
  [3.9, 0],
  [4.4, 0.3],
  [5, 0.65],
  [5.8, 1],
]);
const presence = curve([
  [0, 1],
  [5.5, 1],
  [6.1, 0],
]);
const bandWarp = curve([
  [0, 0],
  [3.8, 0],
  [4.2, 0.6],
  [5, 1],
]);
const bandPresence = curve([
  [0, 1],
  [4.4, 1],
  [5, 0],
]);
const coreGlow = curve([
  [0, 0],
  [4.1, 0],
  [4.6, 1],
  [5.5, 1],
  [6.1, 0],
]);
const coreX = curve([
  [4.1, -32],
  [4.8, -18],
  [5.5, -8],
  [5.9, 0],
]);
const coreY = curve([
  [4.1, 15],
  [4.8, 10],
  [5.5, 4],
  [5.9, 0],
]);
const stream = curve([
  [0, 0],
  [3.85, 0],
  [4.1, 1],
  [4.8, 0.5],
  [5.5, 0.1],
  [6, 0],
]);
const starburst = curve([
  [0, 0.12],
  [3.7, 0.15],
  [3.84, 0.8],
  [3.92, 1],
  [4.4, 0.55],
  [5.2, 0.25],
  [5.75, 0.45],
  [6.2, 0.2],
  [7, 0.05],
  [8, 0],
]);
const ellipticalGlow = curve([
  [0, 0],
  [5.5, 0],
  [6.1, 0.75],
  [7, 1],
]);
const ellipticalRadius = curve([
  [5.6, 26],
  [6.2, 27],
  [7.2, 29],
  [12, 32],
]);
/** The final merger: the two cores in one lopsided body, tangled with dust
 * and kindling with new stars, as NGC 6240 and NGC 520 show it, settling
 * within about a billion years of the cores' merging. */
const chaos = curve([
  [0, 0],
  [5.0, 0],
  [5.4, 0.6],
  [5.75, 1],
  [6.1, 0.85],
  [6.6, 0.3],
  [7.2, 0],
]);
/** The last gas, settled into a warped dusty disc across the new heart, as
 * Centaurus A wears one: bold at first, then thinning slowly over billions
 * of years into the faint lane many old ellipticals keep. */
const lane = curve([
  [0, 0],
  [5.8, 0],
  [6.6, 1],
  [8, 0.85],
  [11, 0.5],
  [14, 0.28],
  [18, 0.15],
  [24, 0.1],
]);
/** The tails falling back round the new galaxy as loops. */
const loops = curve([
  [0, 0],
  [5.9, 0],
  [6.4, 1],
  [8, 0.45],
  [9.5, 0],
]);
/** Triangulum: in from the upper left once the merger is done, round the new
 * heart on a shrinking orbit, torn into a stream that wraps round the sky and
 * slowly fades. Van der Marel et al. (2012) find it most likely settles into
 * such an orbit and may merge later; its timing here is a guess. */
const triangulumPhase = curve([
  [7.2, 2.3],
  [9, 3.0],
  [10.5, 3.8],
  [12, 4.6],
  [14, 5.4],
  [17, 6.6],
  [20, 7.6],
  [24, 8.9],
]);
const triangulumReach = curve([
  [7.2, 1.6],
  [10, 1.15],
  [14, 0.95],
  [24, 0.7],
]);
const triangulumStretch = curve([
  [0, 0],
  [9.5, 0],
  [11, 0.35],
  [12.5, 0.75],
  [14.5, 1],
]);
const triangulumPresence = curve([
  [0, 0],
  [7.2, 0],
  [7.8, 1],
  [16, 0.9],
  [24, 0.65],
]);
const age = curve([
  [0, 0],
  [6.5, 0],
  [9, 0.7],
  [14, 1],
]);

/** Andromeda's half length as drawn, in degrees: its size on the sky, puffed
 * up as its stars are shaken loose after the pass. As the two galaxies fall
 * together for the last time Andromeda's middle comes within a few
 * kiloparsecs of us and would fill the whole sky; drawn so, it would hide
 * the merger, so after the pass it grows to three quarters of the view at
 * most, and passes into the elliptical at the size Milkomeda takes. */
function drawnLength(time: number): number {
  const size = halfLength(time) * (1 + 0.8 * puff(time));
  const most = 0.75 * field(time);
  const capped = (size ** -4 + most ** -4) ** -0.25;
  const after = Math.min(1, Math.max(0, (time - 4.3) / 0.5));
  return size + (capped - size) * after * after * (3 - 2 * after);
}

export function sceneAt(time: number): Scene {
  return {
    field: field(time),
    andromeda: {
      x: ax(time),
      y: ay(time),
      halfLength: drawnLength(time),
      angle: angle(time) * RADIANS,
      flat: flatness(time),
      warp: warp(time),
      tails: tails(time),
      puff: puff(time),
      shred: shred(time),
      presence: presence(time),
    },
    milkyWay: {
      band: { ...BAND, warp: bandWarp(time), presence: bandPresence(time) },
      core: { x: coreX(time), y: coreY(time), radius: 12, glow: coreGlow(time) },
      stream: stream(time),
    },
    starburst: starburst(time),
    elliptical: { glow: ellipticalGlow(time), radius: ellipticalRadius(time) },
    merger: {
      chaos: chaos(time),
      lane: lane(time),
      // Once round every half billion years: a slow turn on the clock.
      loops: loops(time),
    },
    triangulum: {
      phase: triangulumPhase(time),
      reach: triangulumReach(time),
      radius: 10,
      stretch: triangulumStretch(time),
      presence: triangulumPresence(time),
    },
    age: age(time),
    time,
  };
}

/** How much farther apart the universe's expansion has drawn distant
 * galaxies `gyr` billion years from now, against today: flat ΛCDM (H₀ 67.7
 * km/s/Mpc, Ωᴧ 0.69, the universe 13.8 billion years old), about 1.3 by the
 * pass, 1.9 by ten billion years and 3.3 by twenty. Andromeda and its
 * companions are bound to us and don't take part. */
export function expansion(gyr: number): number {
  const rate = 1.5 * (67.7 / 977.8) * Math.sqrt(0.69);
  return (Math.sinh(rate * (13.8 + gyr)) / Math.sinh(rate * 13.8)) ** (2 / 3);
}

/** The day's pace, hours of the clock to billions of years: a billion an
 * hour through the approach; half that through the pass and the merger, so
 * their six hours of upheaval unfold gently; then a little faster through
 * the new galaxy's long, slow afterlife. */
const PACE = [
  [0, 0],
  [2.8, 2.8],
  [3.4, 3.4],
  [4.0, 3.75],
  [6.2, 4.6],
  [9.8, 6.4],
  [12.2, 8],
  [24, 24],
] as const;
const paced = curve(PACE);

/** The time the sky stands in at `now`: billions of years from the real
 * present, at the day's pace. When Matter `started` it is today's sky; a
 * Matter still running at midnight starts again from today. */
export function collisionTime(now: number, started: number): number {
  const date = new Date(now);
  const midnight = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const since = Math.max(started, midnight);
  return paced((now - since) / HOUR);
}

/** The time as the corner says it, in words: today, then how many hundred
 * million years ahead, then how many billion to a tenth. */
export function collisionLabel(gyr: number): string {
  const tenths = Math.floor(gyr * 10 + 1e-9);
  if (tenths < 1) return "Today";
  if (tenths < 10) return `In ${tenths * 100} million years`;
  const billions = tenths / 10;
  return `In ${Number.isInteger(billions) ? billions : billions.toFixed(1)} billion years`;
}
