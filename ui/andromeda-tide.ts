import { pixelArt } from "@matter/ui";

/** The tides of the encounter, worked out rather than drawn: each galaxy's disc
 * is a sheet of test stars that feel the gravity of both galaxies, as Toomre and
 * Toomre (1972) first drew out the tails of the Mice and the Antennae. Lengths
 * are kiloparsecs, times billions of years from now, speeds kiloparsecs per
 * billion years (about a kilometre a second). Its axes are the stage's as the
 * story starts: x right, y up, z toward us. */

/** G × 10¹² Suns. */
const G = 4.4985e6;
/** Each galaxy as a halo (Hernquist's): its mass in 10¹² Suns and its scale. */
const M31 = { mass: 1.5, scale: 24 } as const;
const MILKY_WAY = { mass: 1.25, scale: 22 } as const;
const TOTAL = M31.mass + MILKY_WAY.mass;

/** When the tides start to matter, and the time between two steps. */
export const TIDE = 3.4;
const STEP = 0.008;
const END = 24.1;

export type Vector = readonly [number, number, number];
export const cross = (a: Vector, b: Vector): Vector => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const RADIANS = Math.PI / 180;

/** A disc's own axes: along its long axis on the stage, then a quarter turn on
 * the way it spins, away from us or toward us; `tilt` is 0 face on. */
export function plane(angle: number, tilt: number): { a: Vector; b: Vector; n: Vector } {
  const [c, s] = [Math.cos(angle * RADIANS), Math.sin(angle * RADIANS)];
  const [ct, st] = [Math.cos(tilt * RADIANS), Math.sin(tilt * RADIANS)];
  const a: Vector = [c, s, 0];
  const b: Vector = [-s * ct, c * ct, -st];
  return { a, b, n: cross(a, b) };
}
/** Andromeda 77° from face on, its near side to the lower right, turning
 * anticlockwise; and our own disc, edge on up the right of the sky. */
export const PLANES = { andromeda: plane(38, 77), milkyWay: plane(82, 88) } as const;

/** Where the fall starts: Andromeda 220 kpc ahead of us, coming at 395 and
 * drifting sideways at 102 toward the lower left, so it swings by 31 kpc off at
 * 3.87 and is one with the Milky Way by 5.9. `DRAG` is what the halos' friction
 * takes, tuned to that. */
const [AHEAD, SPEED, DRIFT, TOWARD, DRAG] = [220, 395, 102, 240 * RADIANS, 2.1e5] as const;

/** Both galaxies' middles at every half step from `TIDE`: x, y, z of each. */
interface Orbit {
  m31: Float64Array;
  milkyWay: Float64Array;
}
const orbit = (() => {
  let made: Orbit | undefined;
  return (): Orbit => {
    if (made) return made;
    const half = STEP / 2;
    const count = Math.ceil((END - TIDE) / half) + 2;
    const m31 = new Float64Array(count * 3);
    const milkyWay = new Float64Array(count * 3);
    const [e1x, e1y] = [Math.cos(TOWARD), Math.sin(TOWARD)];
    // In the plane they swing in: `u` ahead of us, `v` along the drift.
    let [u, v, du, dv]: [number, number, number, number] = [AHEAD, 0, -SPEED, DRIFT];
    let merged = false;
    const fine = 4;
    const dt = half / fine;
    for (let k = 0; k < count; k++) {
      const share = [MILKY_WAY.mass / TOTAL, -M31.mass / TOTAL] as const;
      [m31, milkyWay].forEach((path, which) => {
        const by = share[which] as number;
        path[k * 3] = by * v * e1x;
        path[k * 3 + 1] = by * v * e1y;
        path[k * 3 + 2] = by * -u;
      });
      for (let n = 0; n < fine && !merged; n++) {
        const r = Math.hypot(u, v) + 1e-6;
        const pull =
          (-0.92 *
            G *
            (M31.mass / (r + M31.scale) ** 2 + MILKY_WAY.mass / (r + MILKY_WAY.scale) ** 2)) /
          r;
        const drag = -DRAG / ((r + 4) * (r + 24) ** 2);
        du += (pull * u + drag * du) * dt;
        dv += (pull * v + drag * dv) * dt;
        u += du * dt;
        v += dv * dt;
        if (k * half > 2 && Math.hypot(u, v) < 0.4) merged = true;
      }
      if (merged) [u, v] = [u * 0.98, v * 0.98];
    }
    made = { m31, milkyWay };
    return made;
  };
})();

/** Where a galaxy's middle is, from the point between the two that stays put. */
export function middleOf(galaxy: "m31" | "milkyWay", time: number): Vector {
  const path = orbit()[galaxy];
  const at = Math.min(path.length / 3 - 2, Math.max(0, (time - TIDE) / (STEP / 2)));
  const [k, f] = [Math.floor(at), at % 1];
  const read = (c: number) =>
    (path[k * 3 + c] as number) * (1 - f) + (path[k * 3 + 3 + c] as number) * f;
  return [read(0), read(1), read(2)];
}
/** How far apart the two are, once the tides matter. */
export const apart = (time: number) => {
  const [a, b] = [middleOf("m31", time), middleOf("milkyWay", time)];
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
};

/** Stars at one time: x, y, z of each, then their speeds. */
export interface Sheet {
  at: Float32Array;
  speed: Float32Array;
}
export interface Galaxy {
  which: "m31" | "milkyWay";
  mass: number;
  scale: number;
  reach: number;
  /** The lengths its old stars and its gas thin out over, in kiloparsecs. */
  long: number;
  gas: number;
  plane: { a: Vector; b: Vector; n: Vector };
}
export const GALAXIES: readonly [Galaxy, Galaxy] = [
  { which: "m31", ...M31, reach: 31, long: 5.3, gas: 9, plane: PLANES.andromeda },
  { which: "milkyWay", ...MILKY_WAY, reach: 27, long: 4, gas: 8, plane: PLANES.milkyWay },
];

/** Once the two are one, one halo holds both. */
const [ONE, HEART] = [6.1, 23];
/** How many steps are taken before handing back. */
const AT_ONCE = 4;
/** Moves `sheet` on from step `from` to step `to`, handing back now and then. */
function* follow(sheet: Sheet, from: number, to: number, soft: number): Generator<void, void> {
  const { at, speed } = sheet;
  const { m31, milkyWay } = orbit();
  const half = STEP / 2;
  const [ga, gb] = [G * M31.mass, G * MILKY_WAY.mass];
  const one = stepAt(ONE);
  for (let step = from; step < to; step++) {
    if ((step - from) % AT_ONCE === AT_ONCE - 1) yield;
    if (step >= one) {
      fallThrough(sheet, soft);
      continue;
    }
    const k = (2 * step + 1) * 3;
    const ax = m31[k] as number;
    const ay = m31[k + 1] as number;
    const az = m31[k + 2] as number;
    const bx = milkyWay[k] as number;
    const by = milkyWay[k + 1] as number;
    const bz = milkyWay[k + 2] as number;
    // Tens of millions of times an evening: no lists are made in here.
    for (let i = 0; i < at.length; i += 3) {
      const x = (at[i] as number) + (speed[i] as number) * half;
      const y = (at[i + 1] as number) + (speed[i + 1] as number) * half;
      const z = (at[i + 2] as number) + (speed[i + 2] as number) * half;
      const px = ax - x;
      const py = ay - y;
      const pz = az - z;
      const r = Math.sqrt(px * px + py * py + pz * pz + soft);
      const qx = bx - x;
      const qy = by - y;
      const qz = bz - z;
      const q = Math.sqrt(qx * qx + qy * qy + qz * qz + soft);
      const f = (ga / (r * (r + M31.scale) * (r + M31.scale))) * STEP;
      const g = (gb / (q * (q + MILKY_WAY.scale) * (q + MILKY_WAY.scale))) * STEP;
      const vx = (speed[i] as number) + px * f + qx * g;
      const vy = (speed[i + 1] as number) + py * f + qy * g;
      const vz = (speed[i + 2] as number) + pz * f + qz * g;
      speed[i] = vx;
      speed[i + 1] = vy;
      speed[i + 2] = vz;
      at[i] = x + vx * half;
      at[i + 1] = y + vy * half;
      at[i + 2] = z + vz * half;
    }
  }
  yield;
}
/** The new galaxy's pull on a star whose distance squared is `far2`: how much of
 * its place the star's speed gains in `during` billion years. */
export function pull(far2: number, during: number, soft = 1): number {
  const r = Math.sqrt(far2 + soft);
  return -(G * TOTAL * during) / (r * (r + HEART) * (r + HEART));
}
/** A step of stars that feel the one new galaxy alone. */
function fallThrough({ at, speed }: Sheet, soft: number) {
  const half = STEP / 2;
  for (let i = 0; i < at.length; i += 3) {
    const x = (at[i] as number) + (speed[i] as number) * half;
    const y = (at[i + 1] as number) + (speed[i + 1] as number) * half;
    const z = (at[i + 2] as number) + (speed[i + 2] as number) * half;
    const f = pull(x * x + y * y + z * z, STEP, soft);
    const vx = (speed[i] as number) + x * f;
    const vy = (speed[i + 1] as number) + y * f;
    const vz = (speed[i + 2] as number) + z * f;
    speed[i] = vx;
    speed[i + 1] = vy;
    speed[i + 2] = vz;
    at[i] = x + vx * half;
    at[i + 1] = y + vy * half;
    at[i + 2] = z + vz * half;
  }
}
const stepAt = (time: number) => Math.round((time - TIDE) / STEP);

/** Triangulum, once the two are one: slowed by the halo it falls in along
 * `toward`, and `parts` kiloparsecs off, at `released`, its stars are no longer
 * held together. Each then swings through the new heart on its own, and where
 * many turn back at once they stand as a shell, as round NGC 474. */
export const TRIANGULUM = {
  from: 6.75,
  released: 7.192,
  reach: 4,
  parts: 26,
  speed: 112,
  stars: 16000,
  toward: [-0.713, -0.364, -0.599],
  /** From when its stars slow, and where in their swing they come to rest. */
  rests: [7.86, 7.945],
  /** From when to when they are lost in the veils. */
  fades: [7.98, 8.75],
} as const;
/** The time Triangulum's stars are drawn at. They hang at the end of a swing just where
 * the veils' outer edge stands, so there they come to rest, and turn into it. */
export const restingAt = (time: number) => {
  const [slows, rests] = TRIANGULUM.rests;
  if (time <= slows) return time;
  const left = rests - slows;
  return rests - left * Math.exp(-(time - slows) / left);
};
/** How soft the new heart is to stars that fall right through it: wide enough
 * that they come out the way they went in, as a long drawn heart sends them. */
const SOFT = 30;
/** Where Triangulum's middle is until then, and how fast it goes. */
function falling(time: number): { at: Vector; speed: Vector } {
  const { released, parts, speed, toward: d } = TRIANGULUM;
  const before = Math.min(0, time - released);
  const [out, quick] = [-parts + speed * before + 100 * before * before, speed + 200 * before];
  const read = (n: number) => (d[n] as number) * out;
  return { at: [read(0), read(1), read(2)], speed: [d[0] * quick, d[1] * quick, d[2] * quick] };
}
/** How a star that turns back `out` kiloparsecs off swings through the new heart: how
 * long there and back takes, and how far out it is, against `out`, at even times over a
 * quarter of that, from the heart to where it turns. */
function swing(out: number): { period: number; way: Float32Array } {
  const deep = (r: number) => (-G * TOTAL) / (r + HEART);
  const parts = 96;
  const [times, ways] = [[0], [0]];
  for (let k = 0; k < parts; k++) {
    // Evenly in the swing's own angle, so the slow turn at its end is not missed.
    const [angle, end] = [k + 0.5, k + 1].map((n) => (n / parts) * (Math.PI / 2)) as [
      number,
      number,
    ];
    const took = (out * Math.cos(angle)) / Math.sqrt(2 * (deep(out) - deep(out * Math.sin(angle))));
    times.push((times[k] as number) + (took * (Math.PI / 2)) / parts);
    ways.push(Math.sin(end));
  }
  const quarter = times[parts] as number;
  const way = new Float32Array(EVENLY + 1);
  for (let n = 0, k = 1; n <= EVENLY; n++) {
    const time = (n / EVENLY) * quarter;
    while (k < parts && (times[k] as number) < time) k++;
    const [from, to] = [times[k - 1] as number, times[k] as number];
    const [w0, w1] = [ways[k - 1] as number, ways[k] as number];
    way[n] = w0 + (w1 - w0) * Math.min(1, (time - from) / (to - from));
  }
  return { period: 4 * quarter, way };
}
const EVENLY = 64;
const [INNERMOST, OUTERMOST] = [4, 62];
const SWINGS = Array.from({ length: OUTERMOST - INNERMOST + 1 }, (_, k) => swing(INNERMOST + k));

/** A star that turns back `out` kiloparsecs off, `swung` billion years after it last hung
 * at rest where Triangulum came from: how far `along` its line it is, past the heart or
 * short of it; how far `across`, against its widest; and how far it has `turned` in its
 * swing, in radians. */
export function swinging(out: number, swung: number) {
  const place = Math.min(OUTERMOST - INNERMOST - 1e-3, Math.max(0, out - INNERMOST));
  const [from, to] = [SWINGS[Math.floor(place)], SWINGS[Math.floor(place) + 1]] as [Swing, Swing];
  const by = place % 1;
  const period = from.period + (to.period - from.period) * by;
  const quarters = (4 * Math.max(0, swung)) / period;
  // Quarter by quarter: in to the heart, out past it, back in, and out to where it began.
  const [quarter, on] = [Math.floor(quarters) % 4, quarters % 1];
  const n = (quarter % 2 ? on : 1 - on) * EVENLY;
  const k = Math.min(EVENLY - 1, Math.floor(n));
  const [near, next] = [from.way[k] as number, from.way[k + 1] as number];
  const way = near + (next - near) * (n - k);
  const side = quarter === 0 || quarter === 3 ? -1 : 1;
  return {
    along: side * out * way,
    across: Math.sqrt(Math.max(0, 1 - way * way)) * (quarter < 2 ? 1 : -1),
    turned: (quarters * Math.PI) / 2,
  };
}
type Swing = ReturnType<typeof swing>;

/** Triangulum's stars at `time`, while they keep together: a small tilted disc,
 * its arms turning. */
export function triangulum(time: number): Sheet {
  const { reach, stars } = TRIANGULUM;
  const { at: middle, speed: going } = falling(time);
  const { a, b, n } = plane(20, 48);
  const at = new Float32Array(stars * 3);
  const speed = new Float32Array(stars * 3);
  const next = pixelArt.seeded(0x3333);
  const bell = () => next() + next() + next() - 1.5;
  for (let i = 0; i < at.length; i += 3) {
    const r = Math.min(reach, -0.9 * Math.log(1 - 0.985 * next()));
    // Its stars crowd two loose arms.
    const angle =
      Math.floor(next() * 2) * Math.PI -
      1.9 * Math.log(r + 0.4) +
      bell() * 1.5 +
      (time - TRIANGULUM.from) * 5;
    const turning = Math.sqrt((G * 0.05) / (r * (r + 5) ** 2 + 1)) * 0.3;
    const [c, s, up] = [Math.cos(angle) * r, Math.sin(angle) * r, bell() * 0.3];
    const [du, dv, dw] = [bell() * 9, bell() * 7, bell() * 7];
    for (let k = 0; k < 3; k++) {
      const [pa, pb, pn] = [a[k] as number, b[k] as number, n[k] as number];
      at[i + k] = (middle[k] as number) + pa * c + pb * s + pn * up;
      speed[i + k] =
        (going[k] as number) + turning * (pb * c - pa * s) + pa * du + pb * dv + pn * dw;
    }
  }
  return { at, speed };
}

/** A galaxy's own stars, each with what it weighs: first the old ones, which
 * have been stirred for billions of years, then the cold: the gas, and the
 * stars being born from it. */
export interface Stars extends Sheet {
  weight: Float32Array;
  /** Where the cold ones start. */
  cold: number;
}
/** How many stars of each kind follow each galaxy's tide. */
const MANY = 60000;

/** A galaxy's stars as the tide starts to matter: a disc in balance, its old
 * stars with the random speeds they have, its gas almost none. */
export function* starsOf(galaxy: Galaxy): Generator<void, Stars> {
  const { plane: p, mass, scale, long, gas } = galaxy;
  const count = 2 * MANY;
  const [at, speed, weight] = [
    new Float32Array(count * 3),
    new Float32Array(count * 3),
    new Float32Array(count),
  ];
  const next = pixelArt.seeded(mass * 7919);
  const bell = () => Math.sqrt(-2 * Math.log(1 - 0.9999 * next())) * Math.cos(2 * Math.PI * next());
  const path = orbit()[galaxy.which];
  for (let star = 0; star < count; star++) {
    if (star % 4096 === 0) yield;
    const isCold = star >= MANY;
    // More stars are followed in the thin outskirts than lie there, each the
    // lighter: the tails are drawn from them.
    const spread = isCold ? gas * 1.25 : long * 1.7;
    let r = 0;
    do r = -spread * Math.log((1 - next()) * (1 - next()) + 1e-9);
    while (r > REACH || r < 0.05);
    const drawn = Math.exp(-r / spread) / spread ** 2;
    const lies = isCold
      ? (Math.exp(-r / gas) / gas ** 2) *
        (0.25 + 1.2 * Math.exp(-(((r - 10) / 3.5) ** 2)) + 0.4 * Math.exp(-(((r - 16) / 5) ** 2)))
      : Math.exp(-r / long) / long ** 2;
    weight[star] = lies / drawn / MANY;
    const turning = Math.sqrt((G * mass * r) / (r + scale) ** 2);
    const stir = isCold ? 13 : Math.min(75, 62 * Math.exp(-(r - 4) / 13));
    const [out, on, up] = [
      stir * bell(),
      turning - (stir * stir) / (turning + 20) + 0.7 * stir * bell(),
      0.5 * stir * bell(),
    ];
    const angle = 2 * Math.PI * next();
    const [c, s, high] = [Math.cos(angle), Math.sin(angle), (up / turning) * r * bell() * 0.8];
    const i = star * 3;
    for (let k = 0; k < 3; k++) {
      const [a, b, n] = [p.a[k] as number, p.b[k] as number, p.n[k] as number];
      const drift = ((path[3 + k] as number) - (path[k] as number)) / (STEP / 2);
      at[i + k] = (path[k] as number) + r * (a * c + b * s) + n * high;
      speed[i + k] = drift + out * (a * c + b * s) + on * (b * c - a * s) + n * up;
    }
  }
  return { at, speed, weight, cold: MANY };
}
const REACH = 33;

/** Every `of`th of some stars, from the `nth` on. They do not feel each other, so
 * these go just as they would among all the rest. */
export function shareOf({ at, speed }: Sheet, nth: number, of: number): Sheet {
  const count = Math.ceil((at.length / 3 - nth) / of);
  const share = { at: new Float32Array(count * 3), speed: new Float32Array(count * 3) };
  for (let i = 0; i < count * 3; i++) {
    const from = (Math.floor(i / 3) * of + nth) * 3 + (i % 3);
    share.at[i] = at[from] as number;
    share.speed[i] = speed[from] as number;
  }
  return share;
}

/** A copy of a sheet at `from`, moved on to `to`. */
export function* onward(sheet: Sheet, from: number, to: number): Generator<void, Sheet> {
  const next = { at: sheet.at.slice(), speed: sheet.speed.slice() };
  yield* follow(next, stepAt(from), stepAt(to), SOFT);
  return next;
}
export function finish<T>(work: Generator<void, T>): T {
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
  }
}
