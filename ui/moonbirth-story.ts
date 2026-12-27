type Vector = readonly [number, number, number];

/** A value over the day: hours and what it is then, from 0 to 24, eased between so that it never
 * overshoots or jerks. */
function over(...keys: readonly (readonly [hour: number, value: number])[]) {
  const slope = (k: number) => {
    const [h, v] = keys[k] as (typeof keys)[number];
    const [before, after] = [keys[k - 1], keys[k + 1]];
    if (!before || !after) return 0;
    const [a, b] = [(v - before[1]) / (h - before[0]), (after[1] - v) / (after[0] - h)];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  const slopes = keys.map((_, k) => slope(k));
  return (hour: number) => {
    let k = 1;
    while (k < keys.length - 1 && hour > (keys[k] as (typeof keys)[number])[0]) k++;
    const [[from, a], [to, b]] = [keys[k - 1], keys[k]] as [Vector2, Vector2];
    const wide = to - from;
    const t = Math.min(1, Math.max(0, (hour - from) / wide));
    const [p, q] = [slopes[k - 1] as number, slopes[k] as number];
    const [t2, t3] = [t * t, t * t * t];
    return (
      a * (2 * t3 - 3 * t2 + 1) +
      b * (3 * t2 - 2 * t3) +
      wide * (p * (t3 - 2 * t2 + t) + q * (t3 - t2))
    );
  };
}
type Vector2 = readonly [number, number];

/** What the clock says, and which hour of the story is told then. All else here is in the story's
 * hours, in which the worlds meet at 9.05 and it ends as it began at 24. The clock has them meet at
 * five in the afternoon: the sea and the young Moon have the morning, the other world's coming the
 * afternoon, fire and the ring the evening, and the Moon has gathered by midnight. */
const TOLD: readonly Vector2[] = [
  [0, 15.4],
  [1, 16.3],
  [2.5, 17.5],
  [4, 18.35],
  [6, 19.15],
  [8, 19.9],
  [9, 20.4],
  [10, 21],
  [11, 21.8],
  [12, 22.9],
  [13.25, 24],
  [14, 28.2],
  [15, 30.7],
  [16, 32.15],
  [17, 33.05],
  [18, 33.95],
  [19, 34.8],
  [20, 35.7],
  [21, 36.6],
  [22, 37.6],
  [23, 38.6],
];
/** The same with the hours beside it, for it goes on over midnight. */
const TELLS = over(
  ...[-1, 0, 1].flatMap((day) =>
    TOLD.map(([at, told]) => [at + day * 24, told + day * 24] as const),
  ),
);
/** The story's hour, from 0 to 24, at an hour of the clock from 0 to 24. */
export const storyAt = (clock: number) => TELLS(clock) % 24;
/** The Earth turns by the clock, however fast the story goes; and so do its winds, so many hours
 * behind it, that cloud lies over the side that is struck. */
export const BEHIND = 7.95;

const RADIANS = Math.PI / 180;

/** Where the eye is: the Earth's radius as a share of the stage's height, where its middle
 * stands as shares of the stage, how far off the eye is in Earth radii, and from which side it
 * looks, in degrees: about the pole, above the plane of the disc, and tilted. */
const SIZE = over(
  [0, 1.02],
  [4, 0.95],
  [7, 0.6],
  [8.6, 0.4],
  [9.3, 0.35],
  [10, 0.25],
  [10.6, 0.25],
  [11.4, 0.31],
  [12.2, 0.375],
  [13, 0.42],
  [15, 0.48],
  [17, 0.6],
  [19, 0.86],
  [21, 1.0],
  [24, 1.02],
);
const ACROSS = over(
  [0, 0.22],
  [6, 0.2],
  [8.6, 0.22],
  [9.3, 0.29],
  [10, 0.27],
  [10.6, 0.29],
  [11.4, 0.35],
  [13, 0.34],
  [15, 0.27],
  [17, 0.24],
  [20, 0.24],
  [24, 0.22],
);
const DOWN = over(
  [0, 1.12],
  [6, 1.0],
  [8.6, 0.62],
  [9.6, 0.47],
  [10.2, 0.43],
  [10.8, 0.44],
  [11.5, 0.51],
  [13, 0.56],
  [15, 0.7],
  [17, 0.86],
  [19, 1.06],
  [21, 1.14],
  [24, 1.12],
);
const FAR = over([0, 4], [8.6, 7], [11, 7], [14, 5.2], [24, 4]);
const ROUND = over(
  [0, 40],
  [8.8, 34],
  [9.2, 20],
  [9.7, -34],
  [10, -58],
  [10.4, -72],
  [10.75, -76],
  [11.2, -66],
  [12, -42],
  [17.5, -52],
  [24, 40],
);
/** Which way round the eye looks, in radians. */
export const ROUNDING = (hour: number) => ROUND(hour) * RADIANS;
const ABOVE = over(
  [0, 24],
  [9, 27],
  [10, 48],
  [10.7, 48],
  [12, 18],
  [13, 16],
  [14.3, 20],
  [15.5, 13],
  [16, 12],
  [24, 24],
);
const TILT = over([0, 16], [9, 14], [12, 13], [16, 12], [24, 16]);

/** Where the Sun is: how far round behind the Earth it stands, from 0 behind the eye to 180
 * behind the Earth, and toward which side of the picture, in degrees up from the right. */
const PHASE = over(
  [0, 146],
  [3, 132],
  [6, 116],
  [8.5, 104],
  [10, 112],
  [12, 118],
  [14, 104],
  [16, 84],
  [18, 66],
  [19.4, 84],
  [21, 74],
  [22.5, 104],
  [24, 146],
);
const SIDE = over([0, 52], [6, 38], [9, 60], [12, 64], [15, 30], [18, 40], [21, 42], [24, 52]);

/** From when the other world begins to turn from a ball into the run's bodies, when it has, and when
 * it touches the Earth. */
export const [STRUCK, MADE, TOUCH] = [8.7, 8.9, 9.05];
/** What time the run of the impact is at, in units of 806 seconds from the touch. */
export const CLASH = over(
  [8.2, -2.7],
  [8.7, -1.5],
  [9.05, 0],
  [9.35, 0.8],
  [9.7, 1.7],
  [10, 2.7],
  [10.35, 4.2],
  [10.75, 6.4],
  [11.1, 9],
);

/** The ring of rock: how long its grains have gone round on the orbits they were thrown to and on
 * those they settled to (below 0 the run still carries them), how far they have settled, how hot they are, how many are left. */
export const RING = {
  free: over([10.35, -4.2], [10.75, -2], [11.1, 0.6], [12.4, 9]),
  round: over([11, 0], [12.4, 4], [18, 21]),
  calm: over([10.8, 0], [12.5, 1]),
  heat: over(
    [10.4, 0.6],
    [11.1, 0.64],
    [12, 0.75],
    [12.5, 0.74],
    [14, 0.6],
    [15.5, 0.4],
    [17, 0.15],
  ),
  shown: over([10, 1], [14, 1], [16, 0.5], [17.5, 0]),
  wakes: over([12, 0], [13.6, 1]),
  /** How much moonlets stir it, and it draws itself together. */
  stirs: over([12.6, 0], [13.8, 1], [15.4, 0.8], [17, 0]),
  thick: over([11, 0.2], [13, 0.09], [16, 0.03]),
};

/** The sheet the ring is wound up from: how much of it there still is and
 * how much has settled out of the fire, how far its root has gone
 * ahead, in radians, how much of a turn it is wide to either side, how steeply its lanes lead out,
 * where its outer part stands, in turns, how far out it reaches, how far the winding has combed
 * it, how much its lanes still curl, and how torn it is. */
export const SPIRAL = {
  shown: over([11.55, 1], [12.25, 0]),
  comes: over([10.3, 0], [10.62, 1]),
  wound: over([10.4, 0], [10.6, 0.7], [10.8, 1.9], [11, 3.4], [11.3, 6.4], [11.7, 12], [12.3, 24]),
  breadth: over(
    [10.3, 0.09],
    [10.6, 0.17],
    [10.8, 0.27],
    [11.1, 0.4],
    [11.5, 0.45],
    [11.75, 0.52],
    [12.2, 0.9],
  ),
  pitch: over([10.4, 1.3], [10.6, 1.05], [10.8, 0.56], [11.3, 0.17], [11.55, 0.06], [11.75, 0]),
  held: over([10.4, 0.54], [10.6, 0.54], [10.8, 0.52], [11.1, 0.46], [12.3, 0.37]),
  reach: over([10.4, 2.9], [11.3, 2.6], [11.8, 1.8], [12.3, 1.1]),
  combed: over([10.4, 0], [10.6, 0.15], [11, 0.6], [11.5, 1]),
  curls: over([10.4, 0.08], [10.8, 0.03], [11.3, 0]),
  torn: over([10.3, 0.8], [11, 1], [12, 0.9], [12.3, 0.5]),
};

/** The other world, and the Moon: how wide each looks as a share of the picture as it comes and as it
 * goes; how much of the Moon has gathered, how hot it is, how much of its skin is open and how
 * pale it has turned. */
export const MOON = {
  coming: over([0, 0.012], [2, 0.03], [4, 0.062], [6, 0.115], [7.5, 0.165], [8.6, 0.2]),
  leaving: over([16, 0.16], [18, 0.135], [20, 0.1], [22, 0.066], [23, 0.042], [24, 0.012]),
  grown: over([12.5, 0], [13.4, 0.3], [14.4, 0.66], [15.4, 1]),
  heat: over([12, 0.86], [14, 0.8], [15.5, 0.72], [17, 0.6], [19, 0.5]),
  open: over([12, 1], [13.6, 0.8], [15, 0.46], [16, 0.27], [17, 0.12], [18.6, 0]),
  pale: over([16.4, 0], [18.6, 0.62], [20.5, 1]),
};

/** The Earth's skin: how much of it is molten, how hot the melt is, how brightly its cracks
 * glow, how hot the vapour round it, how much rock cloud and how much of the clouds of steam
 * cover it, how much of its sea has fallen, how blue that is, and how green its shallows. */
const MOLTEN = over(
  [0, 0.06],
  [1.5, 0.11],
  [4, 0.09],
  [7, 0.07],
  [9, 0.1],
  [10.4, 0.12],
  [11, 1],
  [13, 1],
  [14.4, 0.62],
  [15.5, 0.42],
  [16.5, 0.26],
  [17.4, 0.13],
  [18.4, 0.03],
  [19, 0],
  [23, 0],
  [24, 0.06],
);
const HEAT = over(
  [0, 0.7],
  [1.5, 0.74],
  [4, 0.7],
  [8, 0.66],
  [10.4, 0.86],
  [12, 0.94],
  [13.5, 0.88],
  [15, 0.82],
  [17, 0.74],
  [18.5, 0.6],
  [22.5, 0.6],
  [24, 0.7],
);
const CRACKS = over(
  [0, 0.65],
  [1.5, 1],
  [8, 0.9],
  [10, 1],
  [17, 1],
  [18.2, 0.6],
  [19.2, 0.12],
  [20, 0],
  [23.1, 0],
  [24, 0.65],
);
const VAPOUR = over(
  [0, 0],
  [9.4, 0],
  [10.3, 0.45],
  [10.9, 1],
  [12.8, 0.95],
  [14, 0.72],
  [15, 0.4],
  [16.2, 0],
  [24, 0],
);
/** How far the melt lights the clouds over it, which is seen by night. */
const LANTERN = over([0, 0.75], [1.5, 1], [3.5, 0.9], [6.5, 0], [23.1, 0], [24, 0.75]);
const STEAM = over(
  [0, 0.8],
  [2, 0.56],
  [6, 0.46],
  [8.6, 0.4],
  [10, 0],
  [15.4, 0],
  [16.6, 0.42],
  [17.6, 0.88],
  [18.4, 0.86],
  [19.3, 0.58],
  [20.5, 0.46],
  [22.3, 0.42],
  [23.4, 0.72],
  [24, 0.8],
);
const SEA = over([0, 0], [17.7, 0], [18.7, 0.55], [19.6, 1], [23, 1], [23.7, 0], [24, 0]);
const BLUE = over([0, 0], [18.6, 0], [20.6, 1], [22.6, 1], [23.6, 0], [24, 0]);
const GREEN = over([0, 0], [21.2, 0], [22.4, 1], [22.9, 1], [24, 0]);

export interface Moment {
  hour: number;
  size: number;
  across: number;
  down: number;
  far: number;
  round: number;
  above: number;
  tilt: number;
  /** Toward the Sun from the Earth, seen by the eye: right, up and away. */
  sun: Vector;
  molten: number;
  heat: number;
  cracks: number;
  vapour: number;
  steam: number;
  lantern: number;
  sea: number;
  blue: number;
  green: number;
}

/** What is so at an hour of the day. */
export function momentAt(hour: number): Moment {
  const [phase, side] = [PHASE(hour) * RADIANS, SIDE(hour) * RADIANS];
  return {
    hour,
    size: SIZE(hour),
    across: ACROSS(hour),
    down: DOWN(hour),
    far: FAR(hour),
    round: ROUNDING(hour),
    above: ABOVE(hour) * RADIANS,
    tilt: TILT(hour) * RADIANS,
    sun: [Math.sin(phase) * Math.cos(side), Math.sin(phase) * Math.sin(side), -Math.cos(phase)],
    molten: MOLTEN(hour),
    heat: HEAT(hour),
    cracks: CRACKS(hour),
    vapour: VAPOUR(hour),
    steam: STEAM(hour),
    lantern: LANTERN(hour),
    sea: SEA(hour),
    blue: BLUE(hour),
    green: GREEN(hour),
  };
}

/** What of all this shows at a moment, so that the rest needn't be made or painted. */
export const SHOWN = {
  /** The Earth's own ground, under any vapour. */
  crust: ({ vapour }: Moment) => vapour < 0.93,
  /** The blow, from when the other world stops being a ball until the Earth is one again. */
  blow: ({ hour }: Moment) => hour >= STRUCK && hour < 11.12,
  /** Grains on orbits of their own. */
  ring: ({ hour }: Moment) => hour > 10.3 && hour < 17.5,
  /** The glow between them. */
  sheet: ({ hour }: Moment) => hour > 10.3 && hour < 17.5,
  /** Other worlds, and the Moon. */
  worlds: ({ hour }: Moment) => hour < TOUCH || hour > 12.5,
};
