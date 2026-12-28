import type { DiscState, Gatherer } from "./newworlds-disc.ts";

type Stop = readonly [hour: number, value: number];
/** A value that passes through `stops` over the day without ever overshooting them. */
export function curve(...stops: Stop[]) {
  const steep = stops.slice(1).map(([hour, value], k) => {
    const [from, was] = stops[k] as Stop;
    return (value - was) / (hour - from);
  });
  const lean = stops.map((_, k) => {
    const [a, b] = [steep[k - 1] ?? 0, steep[k] ?? 0];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return (hour: number) => {
    const next = stops.findIndex(([at]) => at > hour);
    if (next === 0) return (stops[0] as Stop)[1];
    if (next < 0) return (stops.at(-1) as Stop)[1];
    const [[from, a], [to, b]] = [stops[next - 1], stops[next]] as [Stop, Stop];
    const wide = to - from;
    const t = (hour - from) / wide;
    const [u, v] = [t * t * (3 - 2 * t), t * (1 - t)];
    return (
      a +
      (b - a) * u +
      v * wide * ((lean[next - 1] as number) * (1 - t) - (lean[next] as number) * t)
    );
  };
}

/** One system's life runs from 2 in the night, a dark cloud, to 26, two in the night after,
 * when we leave it for the next. */
export const BORN = 2;
export const ageAt = (hour: number) => (hour < BORN ? hour + 24 : hour);

/** Where we are: how far from the star, how high over the disc, how the disc leans, and
 * where on the stage the star is. */
const eye = {
  out: curve(
    [2, 17],
    [3, 12.5],
    [4, 10],
    [5, 7],
    [6, 4.4],
    [7, 2.1],
    [8, 1.02],
    [11, 0.94],
    [15, 0.94],
    [18, 1],
    [24, 1.05],
    [24.8, 1.7],
    [26, 12],
  ),
  above: curve(
    [2, 0.26],
    [6, 0.24],
    [7.4, 0.25],
    [9, 0.255],
    [11.5, 0.27],
    [14, 0.26],
    [17, 0.22],
    [20, 0.12],
    [21.5, 0.07],
    [24.4, 0.06],
    [26, 0.2],
  ),
  roll: curve([2, -0.62], [5, -0.5], [8, 0.14], [12, 0.17], [16, 0.1], [21, 0.24], [26, 0.3]),
  x: curve(
    [2, 0.3],
    [3.2, 0.46],
    [5, 0.52],
    [8, 0.63],
    [13, 0.66],
    [19, 0.67],
    [24, 0.66],
    [26, 0.86],
  ),
  y: curve(
    [2, 0.26],
    [3.2, 0.44],
    [5, 0.47],
    [8, 0.36],
    [13, 0.34],
    [19, 0.36],
    [24, 0.38],
    [26, 0.62],
  ),
};
export const eyeAt = (age: number) => ({
  out: eye.out(age),
  above: eye.above(age),
  roll: eye.roll(age),
  x: eye.x(age),
  y: eye.y(age),
});

const disc = {
  much: curve(
    [3, 0],
    [5, 0.4],
    [7, 1],
    [10, 1],
    [13, 0.8],
    [15, 0.55],
    [16.5, 0.26],
    [17.4, 0.1],
    [18.2, 0.028],
    [18.9, 0.007],
    [19.7, 0],
    [26, 0],
  ),
  puffed: curve([5, 1], [11, 1], [14, 0.9], [16, 0.7], [17.5, 0.55], [19, 0.45], [26, 0.45]),
  stirred: curve([5, 1], [10, 1], [14, 0.95], [16.5, 0.85], [18.6, 1], [20.2, 0], [26, 0]),
  inner: curve(
    [5, 0.016],
    [11, 0.02],
    [14, 0.03],
    [16, 0.06],
    [17, 0.14],
    [17.8, 0.3],
    [18.5, 0.62],
    [19.4, 0.85],
    [20.5, 0.06],
    [26, 0.05],
  ),
  outer: curve([5, 0.6], [6.4, 0.66], [7.6, 1.1], [16, 1.05], [19, 0.9], [26, 0.9]),
};

export type Kind = "ember" | "ice" | "gold" | "rock";
/** The worlds of the system, which stand in a line along their plane late in the evening: how far out each is, where on its way round it is at noon, when
 * it starts to clear its lane and when it is full grown, its weight, how big it is shown (a
 * share of the stage), and what it is like. */
export const WORLDS: readonly {
  out: number;
  noon: number;
  /** Radians an hour of ours. */
  moves: number;
  /** The innermost go round in this many ticks of their own, so that they are seen to creep. */
  lap?: number;
  /** How much further it has come by late evening. */
  later?: number;
  from: number;
  grown: number;
  mass: number;
  size: number;
  kind: Kind;
}[] = [
  {
    out: 0.6,
    noon: -0.27,
    moves: 0.165,
    later: 0.82,
    from: 8.8,
    grown: 12,
    mass: 1.5e-3,
    size: 0.013,
    kind: "ember",
  },
  {
    out: 0.27,
    noon: 0.5,
    moves: 0.17,
    from: 10.6,
    grown: 14,
    mass: 6e-4,
    size: 0.009,
    kind: "gold",
  },
  {
    out: 0.42,
    noon: 3.4,
    moves: 0.08,
    from: 12,
    grown: 15.5,
    mass: 1.6e-4,
    size: 0.008,
    kind: "ice",
  },
  {
    out: 0.13,
    noon: 2.4,
    moves: 0.2,
    lap: 36000,
    from: 13,
    grown: 17,
    mass: 2e-5,
    size: 0.005,
    kind: "rock",
  },
  {
    out: 0.075,
    noon: 3.6,
    moves: 0.26,
    lap: 16000,
    from: 13.5,
    grown: 17.5,
    mass: 1e-5,
    size: 0.004,
    kind: "rock",
  },
];
const grownBy = (age: number, from: number, grown: number) => {
  const t = Math.min(1, Math.max(0, (age - from) / (grown - from)));
  return t * t * (3 - 2 * t);
};
export interface World extends Gatherer {
  size: number;
  kind: Kind;
  grown: number;
}
export const worldsAt = (age: number, tick: number): World[] =>
  WORLDS.map(({ out, noon, moves, lap, later = 0, from, grown, mass, size, kind }) => {
    const by = grownBy(age, from, grown);
    return {
      out,
      turn:
        noon +
        moves * (age - 12) +
        later * grownBy(age, 16.5, 21.5) +
        (lap ? ((tick % lap) / lap) * Math.PI * 2 : 0),
      mass: mass * by * by,
      size,
      kind,
      grown: by,
    };
  });

/** How far the sea of gas and dust under us has parted, as it thins and settles. */
const parted = curve([8.6, 0], [10, 0.35], [13, 0.75], [16, 1.05], [18, 1.3]);

const broken = curve([13.6, 0], [15.4, 1], [18.2, 1], [19.5, 0]);

export const discAt = (age: number, tick: number): DiscState => ({
  much: disc.much(age),
  puffed: disc.puffed(age),
  stirred: disc.stirred(age),
  inner: disc.inner(age),
  outer: disc.outer(age),
  parted: parted(age),
  broken: broken(age),
  // Once the gas is gone there is nothing left for a world to wake.
  worlds: worldsAt(age, tick)
    .map((world) => ({ ...world, mass: world.mass * (1 - grownBy(age, 18.6, 20.4)) }))
    .filter(({ mass }) => mass > 3e-5),
});

const glow = {
  /** The band of dust that comets and little worlds leave in the plane of the planets. */
  zodiac: curve([18.4, 0], [20.6, 1], [24.6, 1], [26, 0.1]),
  star: curve([2, 0.1], [3, 0.45], [4.2, 0.8], [6, 0.9], [7.5, 1], [25, 1], [26, 0]),
  cloud: curve([2, 1], [3.6, 1], [5, 0.6], [6, 0.2], [6.8, 0.04], [7.4, 0.01], [8, 0]),
  opened: curve([3.2, 0], [4, 0.35], [5, 1], [6.5, 1.5], [9, 2]),
  jets: curve([3.2, 0], [4.2, 0.8], [5.4, 1], [7, 0.8], [8.5, 0.4], [10, 0]),
  long: curve([3.2, 0], [4.4, 0.8], [6, 1.15], [8, 1.2], [10, 1.25]),
  sky: curve(
    [2, 1],
    [4, 0.9],
    [5.5, 0.6],
    [7, 0.35],
    [12, 0.28],
    [16, 0.5],
    [18.5, 0.9],
    [20, 1],
    [26, 1],
  ),
  fire: curve([2, 0.6], [3, 0.9], [5, 0.8], [7, 0.3], [9, 0], [23, 0], [24.5, 0.14], [26, 0.6]),
  haze: curve(
    [2, 1.4],
    [3, 2],
    [5, 1.8],
    [8, 1],
    [12, 0.6],
    [16, 0.5],
    [20, 0.75],
    [24, 0.8],
    [26, 1.4],
  ),
};
export const glowAt = (age: number) => ({
  zodiac: glow.zodiac(age),
  star: glow.star(age),
  cloud: glow.cloud(age),
  opened: glow.opened(age),
  jets: glow.jets(age),
  long: glow.long(age),
  sky: glow.sky(age),
  haze: glow.haze(age),
  fire: glow.fire(age),
});

/** The next cloud, far off in the night: how far we are from it, and where it lies. It is
 * the one we come to at `BORN`. */
export const nextAt = (age: number) =>
  age < 20.5
    ? undefined
    : {
        much: grownBy(age, 20.5, 22.5),
        eye: {
          out: curve([20.5, 48], [24, 34], [25, 25], [26, 17])(age),
          above: 0.26,
          roll: -0.62,
          x: curve([20.5, 0.2], [24, 0.22], [26, 0.3])(age),
          y: curve([20.5, 0.17], [24, 0.2], [26, 0.26])(age),
        },
        star: curve([24, 0], [26, 0.1])(age),
        torn: curve([24, 1], [26, 0])(age),
        rim: curve([23.5, 4.6], [26, 1])(age),
      };

/** What gathers near us through the day, from a grain to a world. */
const near = {
  size: curve(
    [11.4, 0],
    [12.4, 0.02],
    [13.2, 0.045],
    [14, 0.08],
    [15.5, 0.15],
    [17, 0.2],
    [19, 0.225],
    [23, 0.225],
    [24.6, 0.12],
    [25.6, 0],
  ),
  hot: curve([12.5, 0], [14, 0.3], [15.4, 0.8], [16.6, 0.62], [18, 0.2], [19, 0], [26, 0]),
  air: curve([16.4, 0], [18.6, 0.8], [20, 1], [26, 1]),
  /** How far the star is on our side of it: we come round to see more of its day. */
  day: curve([18, -0.436], [21.2, 0.1], [24, 0.16], [26, 0.16]),
  storm: curve([19.8, 0], [21.4, 1], [26, 1]),
  x: curve([10.4, 0.42], [12.5, 0.33], [15.5, 0.24], [19, 0.215], [24, 0.2], [25.6, 0.3]),
  y: curve([10.4, 0.72], [12.5, 0.74], [15.5, 0.72], [19, 0.71], [24, 0.7], [25.6, 0.64]),
};
export const nearAt = (age: number) => ({
  size: near.size(age),
  hot: near.hot(age),
  air: near.air(age),
  day: near.day(age),
  storm: near.storm(age),
  x: near.x(age),
  y: near.y(age),
});
/** How many of the boulders round it are still there. */
export const strewnAt = curve([9.6, 0], [11.2, 1], [14.5, 1], [17, 0], [26, 0]);
