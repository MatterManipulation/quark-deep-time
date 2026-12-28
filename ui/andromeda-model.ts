/** The Milky Way and Andromeda colliding, as a day of the clock tells it: the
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

/** How far Andromeda is, falling in faster and faster, until the tides matter
 * and the fall itself is worked out (`apart`, in `andromeda-tide.ts`). */
export const distance = curve([
  [0, 770],
  [1, 660],
  [2, 520],
  [2.5, 430],
  [3, 330],
  [3.4, 220],
]);

/** What the encounter has come to at a time, beside where its stars are. */
export interface Scene {
  /** How fast stars are forming, 0–1: a little today, a burst at the pass. */
  starburst: number;
  /** The glow of Milkomeda, the elliptical they become, 0–1. */
  glow: number;
  /** The final merger, 0–1: the two hearts tangled with dust and new stars. */
  chaos: number;
  /** The dust lane across the new heart, 0–1. */
  lane: number;
  /** How far that dust has settled, 0–1: from a warped band into a flat disc. */
  settled: number;
  /** How far out it reaches, in kiloparsecs. */
  dusty: number;
  /** How far the young blue stars have died away, 0–1, once no more form. */
  age: number;
  /** How much light the new galaxy has gathered round itself, 0 at first. */
  gathered: number;
}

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
const glow = curve([
  [0, 0],
  [5.5, 0],
  [6.1, 0.75],
  [7, 1],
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
/** The last gas: at first a warped dusty band across the new heart, as Centaurus A
 * wears one. Then the warp flattens, and it shrinks into a
 * small sharp disc, as in NGC 4261 and NGC 7052, until its last dust is gone. */
const lane = curve([
  [0, 0],
  [5.9, 0],
  [6.9, 1],
  [8, 0.85],
  [11, 0.5],
  [17, 0.45],
  [20, 0.25],
  [22.5, 0],
]);
const settled = curve([
  [0, 0],
  [7.9, 0],
  [10.5, 0.5],
  [13, 1],
]);
const dusty = curve([
  [0, 12],
  [7.9, 12],
  [10.5, 7.4],
  [13, 4.4],
  [17, 3.1],
  [22.5, 2.2],
]);
/** A great galaxy's outskirts grow with every small one it takes in. */
const gathered = curve([
  [0, 0],
  [7.85, 0],
  [9, 0.9],
  [12, 1.25],
  [24, 1.9],
]);
const age = curve([
  [0, 0],
  [6.5, 0],
  [9, 0.7],
  [14, 1],
]);

export const sceneAt = (time: number): Scene => ({
  starburst: starburst(time),
  glow: glow(time),
  chaos: chaos(time),
  lane: lane(time),
  settled: settled(time),
  dusty: dusty(time),
  age: age(time),
  gathered: gathered(time),
});

/** How much farther apart the universe's expansion has drawn distant
 * galaxies `gyr` billion years from now, against today: flat ΛCDM (H₀ 67.7
 * km/s/Mpc, Ωᴧ 0.69, the universe 13.8 billion years old), about 1.3 by the
 * pass, 1.9 by ten billion years and 3.3 by twenty. Andromeda and its
 * companions are bound to us and don't take part. */
export function expansion(gyr: number): number {
  const rate = 1.5 * (67.7 / 977.8) * Math.sqrt(0.69);
  return (Math.sinh(rate * (13.8 + gyr)) / Math.sinh(rate * 13.8)) ** (2 / 3);
}

/** The hour of the clock at which the story starts again, when nobody looks. */
const DAWN = 4;
/** The day's pace, hours of the clock (past midnight they go on from 24) to billions
 * of years. Andromeda grows through the working day and fills the sky by three; our own
 * band comes in beside it; at five the two have just passed and draw each other out, at
 * a third of a billion years an hour. The tails and the merger have the evening, and the
 * new galaxy's long afterlife the night. */
const PACE = [
  [DAWN, 0],
  [9, 1.3],
  [11, 2.1],
  [13, 2.85],
  [15, 3.47],
  [16, 3.71],
  [17, 3.9],
  [17.5, 4.05],
  [18.5, 4.4],
  [19.7, 5.1],
  [20.8, 5.55],
  [22, 6.3],
  [23.2, 7.9],
  [24.2, 9.8],
  [DAWN + 24, 23],
] as const;
const paced = curve(PACE);

/** The time the sky stands in at `now`: billions of years from the real
 * present, by the hour of the computer's clock. */
export function collisionTime(now: number): number {
  const date = new Date(now);
  const hour =
    date.getHours() +
    date.getMinutes() / 60 +
    (date.getSeconds() + date.getMilliseconds() / 1000) / 3600;
  return paced(hour < DAWN ? hour + 24 : hour);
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
