import { pixelArt } from "@matter/ui";
import { type Plate, plateOf } from "./quasar-plate.ts";
import { layered, noise, smooth } from "./scene-noise.ts";
import { keep, type Steps } from "./steps.ts";

const { hash, seeded } = pixelArt;

/** The galaxy: a great old ball of stars that swallowed a spiral, and wears its dust. */
export interface Galaxy {
  /** How much of the starlight behind it gets through the dust, for light of three kinds,
   * the bluest first: dust stops blue light before red. */
  dust: Plate;
  /** How much more light there is than an even ball of stars would give: the shells
   * that small galaxies it swallowed left in its outskirts. */
  shells: Plate;
  /** Balls of old stars that swarm round it, and what is born along the dust. */
  swarm: Point[];
  young: Circling[];
  /** Clouds of gas that the newborn stars light, each with its size. */
  nests: (Circling & { wide: number })[];
  /** Small dark clouds that stand out of the dust. */
  flecks: (Circling & { wide: number })[];
}
/** A point of light: aside, down and toward us from the heart, and how bright. */
export interface Point {
  x: number;
  y: number;
  z: number;
  bright: number;
}

/** What goes round the heart with the dust: on which of its rings, where round it, how much
 * farther out, and how far off its plane, aside and down. */
export interface Circling {
  ring: number;
  round: number;
  out: number;
  dx: number;
  dy: number;
  bright: number;
}

/** The body: how flat it looks, and which way its long side leans, in radians. */
export const BODY = { flat: 0.8, lean: -0.62 } as const;
/** The plate of the dust: how it leans, how far it goes along the lane and across it, and
 * how fine it is; and the shells' plate. */
export const DUST = { lean: 0.6, along: 2.35, across: 1.35, fine: 165 } as const;
export const SHELLS = { out: 6.4, fine: 34 } as const;

/** Starlight at a distance from the heart, as a photograph holds it: de Vaucouleurs's law,
 * whose burning middle is held back. `LIGHT` has it by the root of the distance. */
const shine = (far: number) => Math.exp(-7.67 * ((far + 0.012) ** 0.25 - 1));
export const LIGHT = { steps: 256, to: 4.6 } as const;
export const light = Float32Array.from({ length: LIGHT.steps + 2 }, (_, k) => {
  const own = shine(((k / LIGHT.steps) * LIGHT.to) ** 2);
  return (1.02 * own) / (own + 1.7);
});

/** The dusty disc, the remains of the spiral, as rings within rings. It hasn't settled, so
 * each lies a little otherwise than the next: its long side turns, and it tilts. */
const RINGS = Array.from({ length: 8 }, (_, k) => {
  const share = k / 7;
  return {
    r: 0.17 * (1.86 / 0.17) ** share,
    turn: 1.02 - 0.78 * smooth(0.25, 1, share) + 0.05 * Math.sin(k * 2.1),
    tilt: 1.2 + 0.14 * smooth(0.2, 0.9, share) + 0.05 * Math.sin(k * 1.7 + 1),
  };
});
/** The disc's middle is a little before the heart, so its dust lies across the light. */
const LIES = { x: 0.07, y: -0.13 } as const;
const RING_STEP = Math.log(1.86 / 0.17) / 7;

/** A thread where a noise crosses its middle, thin and with soft sides. */
const ridge = (value: number) => Math.max(0, 1 - Math.abs(2 * value - 1) * 1.7) ** 2;

/** The disc from straight above, by the way round and by the logarithm of the distance: how
 * thick the dust is. Its clouds are drawn out along their way round, and torn into threads. */
const FLAT = { wide: 1344, high: 384, from: Math.log(0.1), to: Math.log(2.3) } as const;
function* discOf(coarser: number): Steps<Float32Array> {
  const [wide, high] = [FLAT.wide / coarser, FLAT.high / coarser];
  const disc = new Float32Array(wide * high);
  for (let j = 0; j < high; j++) {
    if (j % 4 === 0) yield;
    const deep = lerp(FLAT.from, FLAT.to, j / high);
    const r = Math.exp(deep);
    // It is thickest in a broad ring and thins toward its rim, where only shreds are left.
    const rim = smooth(1.0, 2.15, r);
    const ringed = smooth(0.1, 0.24, r) * (1 - 0.62 * rim) * (0.62 + 0.38 * smooth(0.3, 0.8, r));
    for (let i = 0; i < wide; i++) {
      const a = (i / wide) * 20 + deep * 5;
      const bend = layered(a, deep * 5 + 9, 20, 2, 11) - 0.5;
      const cloud = layered(a + bend, deep * 6.5 + 1.4 * bend + 20, 20, 4, 13);
      // Each finer thread keeps to a broader one and branches off it.
      const thread = ridge(noise(a * 2 + bend, deep * 8 + 2 * bend + 40, 40, 17));
      const twig = ridge(noise(a * 5 + 2 * bend, deep * 17 + 3 * bend + 60, 100, 19));
      const wisp = ridge(noise(a * 11, deep * 36 + 60, 220, 21));
      const torn = thread * (0.45 + 0.55 * twig * (0.4 + 0.6 * wisp)) + 0.35 * twig * wisp;
      const holds = smooth(0.3 + 0.24 * rim, 0.66 + 0.12 * rim, cloud);
      disc[j * wide + i] =
        ringed *
        (0.42 * holds + 1.5 * holds * torn + 1.3 * smooth(0.56, 0.8, cloud) * (0.4 + torn));
    }
  }
  return disc;
}
/** On a phone the galaxy is never seen closer than at a quarter of its finest, so a small
 * stage makes it so many times coarser. */
const SMALLER = 2;
const [fineDisc, smallDisc] = [keep(() => discOf(1)), keep(() => discOf(SMALLER))];

const lerp = (from: number, to: number, by: number) => from + (to - from) * by;

/** How far each kind of light gets through the same dust, the bluest first. */
const STOPS = [1.75, 0.78, 0.3] as const;

function* dustOf(small: boolean): Steps<Plate> {
  const disc = yield* (small ? smallDisc : fineDisc).steps();
  const coarser = small ? SMALLER : 1;
  const fine = DUST.fine / coarser;
  const [round, rows] = [FLAT.wide / coarser, FLAT.high / coarser];
  const [wide, high] = [DUST.along, DUST.across].map((far) => Math.round(far * fine) * 2) as [
    number,
    number,
  ];
  const plate = new Float32Array(wide * high * 3).fill(1);
  const [c, s] = [Math.cos(DUST.lean), Math.sin(DUST.lean)];
  const rings = RINGS.map(({ turn, tilt, r }) => ({
    c: Math.cos(turn),
    s: Math.sin(turn),
    flat: 1 / Math.cos(tilt),
    deep: Math.tan(tilt),
    at: Math.log(r),
  }));
  const PER = (rows - 1) / (FLAT.to - FLAT.from);
  for (let y = 0; y < high; y++) {
    if (y % 3 === 0) yield;
    for (let x = 0; x < wide; x++) {
      const [p, q] = [(x + 0.5 - wide / 2) / fine, (y + 0.5 - high / 2) / fine];
      const far = Math.hypot(p, q);
      if (far > 2.4) continue;
      const [u, v] = [p * c - q * s, p * s + q * c];
      // The disc is thick and stirred: clouds stand out of it, and trail threads behind.
      const broad = layered(p * 1.5 + 30, q * 2.4 + 30, 256, 2, 23) - 0.5;
      const lift = layered(p * 5 + 50, q * 6 + 50, 256, 4, 29) - 0.5;
      const curl = layered(p * 8 + 70, q * 7 + 70, 256, 4, 31) - 0.5;
      const rise = (0.05 + 0.12 * far) * (1.6 * broad + 1.7 * lift);
      // Cracks run through it every way, where young stars blew it apart.
      const crack = ridge(layered(p * 7 + 90, q * 9 + 90, 256, 3, 37));
      // It crumbles into small dark clouds, some of them far from the rest.
      const fleck = smooth(0.54, 0.78, layered(p * 19 + 30, q * 23 + 10, 256, 3, 39));
      const loose = 0.3 * fleck * smooth(0.4, 0.62, broad + 0.5) * smooth(2.1, 0.9, far);
      const [uu, vv] = [u + 0.2 * curl * (0.4 + far) - LIES.x, v + rise - LIES.y];
      let [blue, amber, red] = [1, 1, 1];
      for (const { c: along, s: up, flat, deep, at } of rings) {
        const a = uu * along + vv * up;
        const b = vv * along - uu * up;
        const r2 = a * a + b * b * flat * flat;
        const place = 0.5 * Math.log(r2 + 1e-6);
        const own = 1 - Math.abs(place - at) / RING_STEP;
        if (own <= 0) continue;
        const j = (place - FLAT.from) * PER;
        if (j < 0 || j >= rows - 1) continue;
        const turn = Math.atan2(b * flat, a) / (Math.PI * 2);
        const i = (turn - Math.floor(turn)) * round;
        const [i0, j0] = [i | 0, j | 0];
        const [fi, fj] = [i - i0, j - j0];
        const [k0, k1] = [j0 * round + (i0 % round), j0 * round + ((i0 + 1) % round)];
        const thick =
          ((disc[k0] as number) * (1 - fi) + (disc[k1] as number) * fi) * (1 - fj) +
          ((disc[k0 + round] as number) * (1 - fi) + (disc[k1 + round] as number) * fi) * fj;
        // How much of the starlight is behind it: nearly all where it passes before the heart.
        const z = b * deep;
        const behind = 0.5 + (0.5 * z) / Math.sqrt(z * z + 0.3 * far * far + 0.02);
        const tau = 2.4 * own * (thick * (0.42 + 1.3 * crack + 1.25 * fleck) + loose);
        const hides = 0.96 * smooth(-0.05, 0.72, behind);
        blue *= 1 - hides * (1 - Math.exp(-STOPS[0] * tau));
        amber *= 1 - hides * (1 - Math.exp(-STOPS[1] * tau));
        red *= 1 - hides * (1 - Math.exp(-STOPS[2] * tau));
      }
      const o = (y * wide + x) * 3;
      plate[o] = blue;
      plate[o + 1] = amber;
      plate[o + 2] = red;
    }
  }
  return yield* plateOf(plate, wide, high, { parts: 3, fine });
}

/** The shells of stars a small galaxy leaves that falls in nearly straight: each is the
 * farthest its stars of one speed swing, sharp outside, now on one side, now on the other. */
function* shellsOf(): Steps<Plate> {
  const side = Math.round(SHELLS.out * SHELLS.fine) * 2;
  const plate = new Float32Array(side * side);
  const next = seeded(0x5e11);
  const shells = Array.from({ length: 11 }, (_, k) => ({
    r: 0.95 * 1.19 ** k * (0.94 + 0.12 * next()),
    at: (k % 2) * Math.PI - 0.35 + 0.5 * (next() - 0.5),
    open: 0.45 + 0.55 * next(),
    bright: 0.1 + 0.34 * next() ** 1.6,
    seed: next() * 60,
  }));
  for (let y = 0; y < side; y++) {
    if (y % 4 === 0) yield;
    for (let x = 0; x < side; x++) {
      const [u, v] = [(x + 0.5) / SHELLS.fine - SHELLS.out, (y + 0.5) / SHELLS.fine - SHELLS.out];
      const far = Math.hypot(u, v);
      if (far >= SHELLS.out) continue;
      const angle = Math.atan2(v, u);
      const broad = layered(u * 0.7 + 30, v * 0.7 + 30, 256, 3, 41) - 0.5;
      let more = 0.55 * broad * smooth(0.6, 2.5, far);
      for (const { r, at, open, bright, seed } of shells) {
        // However it bends, it doesn't come here.
        if (far < 0.49 * r || far > 1.23 * r) continue;
        const own = r * (1 + 0.34 * (layered(angle * 1.1 + seed + 9, 3, 256, 2, 43) - 0.5));
        const off = (own - far) / own;
        if (off < -0.05 || off > 0.4) continue;
        const turn = Math.abs(Math.atan2(Math.sin(angle - at), Math.cos(angle - at)));
        if (turn >= open + 0.35) continue;
        // Sharp here and washed out there.
        const soft = 0.012 + 0.05 * noise(angle * 2 + seed + 30, 5, 256, 45);
        const worn = smooth(0.3, 0.72, noise(angle * 3 + seed, far * 2, 256, 47));
        more +=
          bright *
          smooth(-soft, soft, off) *
          Math.exp(-Math.max(0, off) / 0.09) *
          smooth(open + 0.35, open * 0.6, turn) *
          (0.1 + 0.9 * worn);
      }
      plate[y * side + x] = (1 + more) * smooth(SHELLS.out, SHELLS.out - 1.4, far);
    }
  }
  return yield* plateOf(plate, side, side, { parts: 1, fine: SHELLS.fine });
}

/** How many ticks the outermost of the dust's rings takes to go round, 50 minutes. What is
 * nearer the heart goes round sooner: all of it is about as fast. */
const ROUND = 24_000;
const PERIODS = RINGS.map(({ r }) => Math.round((ROUND * r) / 1.86));

/** Where what goes round with the dust is at a tick. */
export function circled({ ring, round, out, dx, dy }: Circling, tick: number) {
  const { r, turn, tilt } = RINGS[ring] as (typeof RINGS)[number];
  const every = PERIODS[ring] as number;
  const now = round + ((tick % every) / every) * Math.PI * 2;
  const [a, b] = [r * out * Math.cos(now), r * out * Math.sin(now)];
  const over = b * Math.cos(tilt);
  return {
    x: LIES.x + a * Math.cos(turn) - over * Math.sin(turn) + dx,
    y: LIES.y + a * Math.sin(turn) + over * Math.cos(turn) + dy,
    z: b * Math.sin(tilt),
  };
}

export function* galaxyOf(small: boolean): Steps<Galaxy> {
  const dust = yield* dustOf(small);
  const shells = yield* shellsOf();
  const next = seeded(0x91a7);
  const bell = () => next() + next() + next() - 1.5;
  const swarm = Array.from({ length: 520 }, () => {
    const far = 0.35 + 5.6 * next() ** 1.9;
    const [turn, up] = [next() * Math.PI * 2, next() * 2 - 1];
    const flat = Math.sqrt(1 - up * up);
    const at = { x: far * flat * Math.cos(turn), y: far * flat * Math.sin(turn), z: far * up };
    return { ...at, bright: Math.min(1.1, 0.13 * (1 - 0.999 * next()) ** -0.42) };
  });
  const young: Circling[] = [];
  const nests: Galaxy["nests"] = [];
  // Newborn stars stand in families, most of them along the disc's outer rings.
  for (let k = 0; k < 64; k++) {
    const ring = 3 + Math.floor(5 * next() ** 0.7);
    const [round, out] = [next() * Math.PI * 2, 0.96 + 0.2 * next()];
    const rich = 0.2 + next() ** 2;
    const wide = 0.02 + 0.05 * next();
    // The gas they light is torn into small clouds of every size.
    for (let n = hash(k, 7) < 0.6 ? 2 + Math.round(9 * rich) : 0; n > 0; n--) {
      const apart = 0.05 * (0.3 + rich);
      nests.push({
        ring,
        round,
        out,
        dx: apart * bell(),
        dy: apart * 0.5 * bell(),
        bright: 0.25 + 0.6 * next(),
        wide: 0.003 + 0.012 * next() ** 3,
      });
    }
    for (let n = Math.round(16 * rich); n > 0; n--) {
      const at = { round: round + 0.12 * bell(), out: out + wide * bell() };
      const dy = wide * 0.4 * bell();
      young.push({ ring, ...at, dx: 0, dy, bright: 0.16 + 1.1 * next() ** 7 });
    }
  }
  const flecks = Array.from({ length: 120 }, () => ({
    ring: 3 + Math.floor(5 * next()),
    round: next() * Math.PI * 2,
    out: 0.9 + 0.24 * next(),
    dx: 0.03 * bell(),
    dy: 0.05 * bell(),
    bright: 0.3 + 0.5 * next(),
    wide: 0.007 + 0.013 * next() ** 2,
  }));
  return { dust, shells, swarm, young, nests, flecks };
}
