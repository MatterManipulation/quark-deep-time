import type { Lens } from "./supernova-sheet.ts";

type Points = readonly (readonly [hour: number, value: number])[];

/** A value through the day by way of `points`, without a corner or an overshoot, and round
 * midnight, by when it has gone up by `gains`. */
function through(points: Points, gains = 0): (hour: number) => number {
  const [first, last] = [points[0], points.at(-1)] as [Points[number], Points[number]];
  const all = [
    [last[0] - 24, last[1] - gains] as const,
    ...points,
    [first[0] + 24, first[1] + gains] as const,
  ];
  const rises = all.slice(1).map(([hour, value], k) => {
    const [before, had] = all[k] as Points[number];
    return (value - had) / (hour - before);
  });
  const leans = all.map((_, k) => {
    const [a, b] = [
      rises[k === 0 ? rises.length - 1 : k - 1] as number,
      rises[k === rises.length ? 0 : k] as number,
    ];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return (hour) => {
    const k =
      Math.max(
        1,
        all.findIndex(([at]) => at > hour),
      ) - 1;
    const [[from, a], [to, b]] = [all[k], all[k + 1]] as [Points[number], Points[number]];
    const wide = to - from;
    const t = (hour - from) / wide;
    const u = 1 - t;
    return (
      a * u * u * (1 + 2 * t) +
      b * t * t * (3 - 2 * t) +
      wide * t * u * (u * (leans[k] as number) - t * (leans[k + 1] as number))
    );
  };
}

/** The hour of the story at each hour of the clock. The star breaks open at five in the afternoon,
 * when most people are there, and the story takes its time from an hour before until night. It
 * goes fastest where little moves: past the curtains, and the nebula with its new stars. */
const storyAt = through(
  [
    [0, 12.35],
    [3, 13.3],
    [6, 14.35],
    [8, 15.2],
    [9.5, 16.2],
    [10.25, 17.4],
    [11, 19.4],
    [11.5, 21.3],
    [12, 23.1],
    [12.5, 24.8],
    [13, 26.1],
    [13.5, 27],
    [14, 28.1],
    [14.5, 29.2],
    [15.25, 30.6],
    [16, 31.75],
    [16.5, 32.42],
    [17, 32.94],
    [17.5, 33.38],
    [18.5, 34.1],
    [20, 34.8],
    [22, 35.6],
  ],
  24,
);

/** The story by its own hours: a red supergiant until about nine, its blast and the echo of its
 * light, the remnant from noon on, its last curtains at six, new stars from nine, and one of
 * those the next giant. Sizes are shares of the stage's side, were it square. */
const PATHS = {
  // The star, and then the ball of its blast while that can't be seen through.
  ball: through([
    [0, 0.004],
    [2, 0.005],
    [3, 0.012],
    [4, 0.06],
    [5.2, 0.26],
    [6.4, 0.42],
    [7.4, 0.455],
    [8.6, 0.55],
    [8.9, 0.52],
    [9.2, 0.27],
    [9.55, 0.13],
    [10.3, 0.13],
    [11.2, 0.15],
    [12, 0.17],
    [13, 0.2],
    [14, 0.004],
  ]),
  /** How solid the ball is. */
  solid: through([
    [0, 0],
    [2, 0],
    [3, 1],
    [9.6, 1],
    [10.4, 0.75],
    [11.5, 0],
    [15, 0],
    [21, 0],
  ]),
  /** From blue-white, 0, to a red supergiant, 1. */
  red: through([
    [0, 0],
    [2.6, 0],
    [4.6, 1],
    [9, 1],
    [13, 1],
    [16, 0],
  ]),
  /** How far the light of the blast has broken through its face. */
  breaks: through([
    [0, 0],
    [8.75, 0],
    [9.0, 0.22],
    [9.4, 1],
    [13, 1],
    [16, 0],
  ]),
  /** How large the last giant cell to well up in it is, in its radii, and how much hotter it is
   * than the rest: it cools, and is dark before the end. */
  wells: through([
    [0, 0],
    [6.7, 0],
    [7.2, 0.2],
    [7.8, 0.42],
    [8.5, 0.56],
    [9.2, 0.6],
    [9.6, 0],
  ]),
  welling: through([
    [0, 0],
    [6.7, 0],
    [7.2, 0.7],
    [7.9, 0.62],
    [8.25, 0],
    [12, 0],
  ]),
  /** How far the plume it lets go has risen from the middle, in its radii, how bright that
   * is, and how tired the star is by then: dark lanes open all over it. */
  plume: through([
    [0, 0.9],
    [7.1, 0.9],
    [7.8, 1.3],
    [8.5, 1.75],
    [9.1, 2.1],
    [12, 2.2],
  ]),
  plumes: through([
    [0, 0],
    [7.1, 0],
    [7.6, 0.8],
    [8.3, 1],
    [8.9, 0.6],
    [9.3, 0],
    [12, 0],
  ]),
  tires: through([
    [0, 0],
    [7.7, 0],
    [8.2, 0.85],
    [8.6, 1],
    [8.8, 0.9],
    [9.05, 0],
    [12, 0],
  ]),
  /** How far that face has gone from a star's to a blast's. */
  torn: through([
    [0, 0],
    [9.1, 0],
    [9.42, 1],
    [13, 1],
    [16, 0],
  ]),
  /** How far what the star was made of has flown. */
  blast: through([
    [0, 0.5],
    [8.9, 0.5],
    [9.2, 0.3],
    [9.55, 0.15],
    [10.3, 0.17],
    [11.2, 0.22],
    [12.2, 0.295],
    [13, 0.375],
    [14, 0.445],
    [15, 0.505],
    [16, 0.56],
    [17, 0.6],
    [18, 0.64],
    [20, 0.7],
  ]),
  /** How far the flows, broad and fine, have gathered it into a web. */
  broad: through([
    [0, 0.3],
    [9, 0.3],
    [11, 0.55],
    [13, 0.85],
    [15, 1.08],
    [17, 1.2],
    [23, 1.3],
  ]),
  fine: through([
    [0, 0.4],
    [9, 0.4],
    [11, 0.8],
    [13, 1],
    [15, 1],
    [18, 0.9],
    [23, 0.8],
  ]),
  /** How brightly it shines. */
  ejecta: through([
    [0, 0],
    [9.1, 0],
    [9.6, 0.8],
    [10.8, 0.9],
    [12, 1],
    [14, 1],
    [15, 0.8],
    [16.5, 0.7],
    [17.5, 0.3],
    [18.6, 0],
  ]),
  /** The blue heart that the pulsar feeds. */
  heart: through([
    [0, 0],
    [12.8, 0],
    [14.2, 0.55],
    [15.2, 1],
    [16.4, 0.9],
    [17.6, 0.35],
    [19, 0.1],
    [21, 0.04],
    [23.5, 0],
  ]),
  /** How much of the light of what was blown out is oxygen's. */
  oxygen: through([
    [0, 1],
    [13.6, 1],
    [15.2, 0.3],
    [17, 0.35],
    [20, 1],
  ]),
  pulsar: through([
    [0, 0],
    [12.6, 0],
    [14, 1],
    [21, 0.9],
    [23.6, 0],
  ]),
  /** How brightly the last torn wisps of what the star was made of shine, and how
   * far the light that finds them has gone, in their radii. */
  wisps: through([
    [0, 0],
    [16.8, 0],
    [18.4, 1],
    [20, 0.9],
    [22, 0.3],
    [23.5, 0],
  ]),
  finds: through([
    [0, 0.3],
    [16.8, 0.3],
    [19, 0.4],
    [23.5, 0.6],
  ]),
  /** How brightly the front of the blast shines, and how far it has gone. */
  shock: through([
    [0, 0.1],
    [1.4, 0],
    [10.5, 0],
    [12.5, 0.13],
    [15, 0.12],
    [16.1, 0.3],
    [17.6, 1],
    [20, 1],
    [21.5, 0.7],
    [23, 0.35],
  ]),
  /** How far we see through its middle, and how softly its light runs on. */
  clears: through([
    [0, 1],
    [1.6, 1],
    [3, 0],
    [16.2, 0],
    [17.9, 1],
    [20, 1],
  ]),
  front: through([
    [0, 1.1],
    [9, 0.05],
    [10.5, 0.17],
    [12.2, 0.36],
    [13, 0.45],
    [14, 0.525],
    [15, 0.6],
    [16, 0.66],
    [17, 0.71],
    [18, 0.76],
    [20, 0.84],
    [23, 0.95],
  ]),
  /** How large the oldest shell of dust is seen: the eye steps back as the star goes. */
  dust: through([
    [0, 0.5],
    [2.6, 0.6],
    [4, 1],
    [5.2, 1.7],
    [6.5, 2.4],
    [8.9, 2.5],
    [9.2, 1.5],
    [9.6, 1.02],
    [12, 1.1],
    [15, 1.2],
    [20, 1.2],
    [23.9, 0.5],
  ]),
  /** How far the star's own light lies on what it has breathed out. */
  starlight: through([
    [0, 0],
    [2.6, 0],
    [4.4, 0.6],
    [6, 0.9],
    [8.8, 1],
    [9.25, 0.4],
    [9.5, 0],
    [23, 0],
  ]),
  /** How far the flash has gone, and how bright its echo still is. */
  echo: through([
    [0, 0],
    [9.0, 0],
    [9.6, 0.16],
    [10.4, 0.42],
    [11.4, 0.8],
    [12.6, 1.3],
    [13.6, 1.7],
    [20, 1.7],
  ]),
  echoes: through([
    [0, 0],
    [8.95, 0],
    [9.5, 1],
    [11.2, 0.95],
    [12.4, 0.55],
    [13.8, 0],
    [23, 0],
  ]),
  /** New stars, and the cloud they light. */
  born: through([
    [0, 1],
    [2.4, 0.9],
    [4.2, 0],
    [19.4, 0],
    [20.4, 0.25],
    [22, 0.8],
    [23, 1],
  ]),
  nest: through([
    [0, 0.95],
    [2, 1.5],
    [4.2, 3],
    [12, 0.8],
    [19.5, 0.72],
    [22, 0.8],
  ]),
  /** Where the middle of the blast is on the stage, in shares of it, and how far the eye has gone
   * round it, in radians. */
  x: through([
    [0, 0.42],
    [2, 0.42],
    [5, 0.33],
    [8.8, 0.3],
    [9.8, 0.42],
    [12, 0.54],
    [14, 0.57],
    [15.5, 0.5],
    [17, 0.3],
    [18.2, 0.1],
    [20, 0.08],
    [22, 0.2],
  ]),
  y: through([
    [0, 0.62],
    [2, 0.64],
    [5, 0.72],
    [8.8, 0.74],
    [9.8, 0.6],
    [12, 0.5],
    [14, 0.46],
    [15.5, 0.5],
    [17, 0.7],
    [18.2, 0.9],
    [20, 0.92],
    [22, 0.78],
  ]),
  turn: through([
    [0, 0.1],
    [9, 0.25],
    [12, 0.4],
    [15, 0.55],
    [18, 0.75],
    [21, 0.8],
    [23, 0.4],
  ]),
} as const;
/** `hour` is the story's. */
export type Moment = Record<keyof typeof PATHS, number> & { hour: number };

/** What the story has come to at an hour of the clock. */
export function momentAt(clock: number): Moment {
  const hour = storyAt(clock) % 24;
  const moment = { hour } as Moment;
  for (const name in PATHS) {
    const key = name as keyof typeof PATHS;
    moment[key] = PATHS[key](hour);
  }
  return moment;
}

/** How far the eye goes to and fro, in radians, and in how many ticks: enough to feel that
 * the near side is near. */
const SWAY = { far: 0.034, ticks: 10800 } as const;

/** How far round a turn of so many ticks is, in radians. */
export const beatAt = (tick: number, ticks: number) => ((tick % ticks) / ticks) * Math.PI * 2;

export function lensAt(m: Moment, tick: number, width: number, height: number): Lens {
  const beat = beatAt(tick, SWAY.ticks);
  return {
    x: m.x * width,
    y: m.y * height,
    far: 2 * Math.sqrt(width * height),
    turn: m.turn + SWAY.far * Math.sin(beat),
    tilt: 0.2 + SWAY.far * 0.5 * Math.cos(beat),
  };
}
