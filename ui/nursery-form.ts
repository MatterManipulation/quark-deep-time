/** The star nursery's gas and dust as shapes: what stands where, how thick it is, and
 * where each hour's star is born. No colours and no light yet. */

import { billows, coarse, eddies, heaps, type Steps, strands } from "./nursery-gas.ts";
import { smooth } from "./scene-noise.ts";

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const lerp = (from: number, to: number, by: number) => from + (to - from) * by;

/** The picture is laid out on a plan this big, and drawn out to fit the stage. */
const PLAN = { width: 576, height: 360 } as const;
/** The heart of the nebula, which the pillars lean to. */
const HEART = { x: 372, y: 118 } as const;

/** A limb of dust: points along it, and how thick it is there. */
type Bough = readonly (readonly [x: number, y: number, r: number])[];
/** A line of points, eased between. */
type Line = readonly (readonly [at: number, value: number])[];

/** One depth of dust: a bank, and what stands on it. */
interface Sheet {
  /** How far off it is: 1 is lost in the glow, 0 is at hand, and under 0 is where we are. */
  away: number;
  /** How much mist lies at its foot. */
  haze: number;
  /** How far the wind has bent it, and how deep it has torn its edges. */
  torn: number;
  rough: number;
  /** Which wind it had: picked by eye, for its shapes. */
  seed: number;
  /** The top of its bank, by share of the width, as a share of the height. */
  crest: Line;
  boughs: readonly Bough[];
  /** The blunt slabs that top them. They hang from their first point, and keep their shape
   * on a stage of any other. */
  heads: readonly Bough[];
  /** What starlight has eaten out of them: undercuts, and gaps to see through. */
  cuts: readonly Bough[];
  /** The side its dust is blown off to: -1 left, 1 right, 0 none. */
  lee: number;
}

/** Dust, back to front. These are mountains of it, worn by starlight: blunt heads that hang
 * over their necks, one side sheer and the other blown away. A limb that only narrows to a
 * point, with others like it beside it, makes a wood of firs. */
const SHEETS: readonly Sheet[] = [
  {
    away: 0.62,
    haze: 0.55,
    torn: 0.3,
    rough: 26,
    seed: 510,
    lee: -1,
    crest: [
      [0, 0.84],
      [0.3, 0.9],
      [0.42, 0.93],
      [0.6, 0.87],
      [0.72, 0.9],
      [1, 0.8],
    ],
    boughs: [
      [
        [258, 420, 96],
        [280, 346, 62],
        [297, 296, 40],
        [311, 256, 38],
        [316, 216, 26],
        [324, 188, 21],
      ],

      [
        [262, 330, 36],
        [244, 290, 22],
        [232, 268, 17],
        [222, 262, 11],
      ],
      [
        [412, 390, 36],
        [404, 336, 20],
        [398, 310, 17],
        [408, 298, 13],
      ],
    ],
    heads: [
      [
        [330, 178, 16],
        [312, 172, 17],
        [292, 180, 13],
        [282, 190, 9],
      ],
    ],
    cuts: [
      [
        [270, 212, 8],
        [276, 228, 10],
        [270, 246, 7],
      ],
    ],
  },
  {
    away: 0.38,
    haze: 0.7,
    torn: 0.5,
    rough: 44,
    seed: 302,
    lee: 1,
    crest: [
      [0, 1.1],
      [0.5, 1.02],
      [0.68, 0.95],
      [0.82, 0.84],
      [1, 0.68],
    ],
    boughs: [
      [
        [604, 390, 130],
        [586, 300, 84],
        [572, 240, 60],
        [562, 196, 44],
        [552, 160, 34],
        [546, 138, 26],
      ],

      [
        [528, 270, 30],
        [508, 236, 18],
        [494, 214, 14],
        [484, 206, 11],
      ],
      [
        [482, 384, 54],
        [472, 334, 27],
        [466, 302, 17],
        [460, 278, 14],
        [448, 266, 12],
      ],
    ],
    heads: [
      [
        [552, 136, 20],
        [530, 126, 17],
        [512, 130, 11],
      ],
    ],
    cuts: [
      [
        [508, 160, 9],
        [512, 178, 11],
        [506, 192, 7],
      ],
    ],
  },
  {
    away: 0.12,
    haze: 0.45,
    torn: 0.35,
    rough: 36,
    seed: 202,
    lee: -1,
    crest: [
      [0, 0.88],
      [0.12, 0.9],
      [0.26, 0.98],
      [0.4, 1.1],
      [1, 1.3],
    ],
    boughs: [
      [
        [54, 450, 116],
        [80, 340, 68],
        [98, 268, 46],
        [112, 208, 34],
        [126, 160, 25],
        [138, 122, 20],
        [146, 96, 22],
      ],

      [
        [104, 196, 28],
        [80, 164, 20],
        [70, 144, 17],
      ],
      [
        [112, 266, 36],
        [148, 236, 22],
        [174, 214, 16],
        [190, 206, 13],
      ],
    ],
    heads: [
      [
        [174, 70, 18],
        [146, 74, 22],
        [122, 88, 13],
      ],
      [
        [174, 70, 18],
        [192, 82, 11],
      ],
    ],
    cuts: [
      [
        [186, 112, 12],
        [172, 134, 16],
        [166, 160, 12],
      ],
      [
        [94, 156, 7],
        [102, 138, 11],
        [108, 118, 9],
      ],
    ],
  },
  {
    away: -0.3,
    haze: 0,
    torn: 0.7,
    rough: 40,
    seed: 122,
    lee: 0,
    crest: [
      [0, 0.93],
      [0.16, 0.94],
      [0.34, 0.985],
      [0.5, 1],
      [0.64, 0.98],
      [0.78, 0.92],
      [0.9, 0.85],
      [1, 0.79],
    ],
    boughs: [],
    heads: [],
    cuts: [],
  },
];

/** What there is to see of a star: a great one, whose light fills a part of the cloud; one
 * with its disc round it; one buried in dust, which is only a glow; or just a clear star. */
type Kind = "great" | "disc" | "buried" | "clear";
interface Birth {
  x: number;
  y: number;
  kind: Kind;
  /** How far its disc reaches, or how strong a star without one is, in lengths of the plan. */
  size: number;
  /** The sheet whose dust it is born in, counted from 1; -1 is behind all the dust, and none
   * is out in the open. */
  sheet?: number;
  /** How long its jets grow, in lengths of the plan. */
  jet?: number;
  /** How its disc lies: turned by so much, and seen from so far above, 0 being its edge. */
  lean?: number;
  open?: number;
}
/** Where the star of each hour is born, from one in the morning on. Four are great ones, at
 * one, six, twelve and five, and the last of these is the greatest: behind all the dust, in the
 * midst of the picture, when most people are there to see. Most of the others are small and
 * far, so that a splendid one is a find. */
const BIRTHS: readonly Birth[] = [
  { x: 394, y: 94, kind: "great", size: 1 },
  { x: 174, y: 70, kind: "disc", size: 5, sheet: 3, jet: 26, lean: 0.5, open: 0.3 },
  { x: 450, y: 266, kind: "buried", size: 1, sheet: 2 },
  { x: 418, y: 72, kind: "clear", size: 1.2 },
  { x: 190, y: 204, kind: "disc", size: 9, sheet: 3, jet: 20, lean: -0.35, open: 0.42 },
  { x: 236, y: 300, kind: "great", size: 1 },
  { x: 228, y: 260, kind: "buried", size: 0.8, sheet: 1 },
  { x: 518, y: 128, kind: "disc", size: 4, sheet: 2, jet: 12, lean: 0.9, open: 0.25 },
  { x: 300, y: 92, kind: "clear", size: 0.8 },
  { x: 74, y: 262, kind: "buried", size: 1.3, sheet: 3 },
  { x: 520, y: 268, kind: "disc", size: 25, sheet: 4, jet: 40, lean: -0.32, open: 0.36 },
  { x: 44, y: 120, kind: "great", size: 1 },
  { x: 432, y: 168, kind: "clear", size: 0.7 },
  { x: 72, y: 146, kind: "buried", size: 1, sheet: 3 },
  { x: 246, y: 150, kind: "disc", size: 3.4, jet: 9, lean: 0.2, open: 0.3 },
  { x: 488, y: 208, kind: "buried", size: 1.1, sheet: 2 },
  { x: 360, y: 156, sheet: -1, kind: "great", size: 1 },
  { x: 470, y: 58, kind: "disc", size: 12, jet: 46, lean: 0.42, open: 0.2 },
  { x: 406, y: 292, kind: "clear", size: 0.6, sheet: 1 },
  { x: 150, y: 322, kind: "clear", size: 1, sheet: 4 },
  { x: 552, y: 96, kind: "clear", size: 1.4 },
  { x: 222, y: 214, kind: "disc", size: 4.5, jet: 30, lean: -0.7, open: 0.16 },
  { x: 398, y: 214, kind: "disc", size: 3, jet: 8, lean: 0.1, open: 0.4 },
];

export interface Newborn extends Required<Birth> {}

/** One depth of dust, for each pixel of the stage. */
export interface Dust {
  /** How far off it is, as its sheet has it. */
  away: number;
  /** How much of what is behind it hides, 0–1. */
  hides: Float32Array;
  /** How dense it is, 0–1, which is how fast it stops light. */
  dense: Float32Array;
  /** How it is turned: right and down, as slopes. */
  across: Float32Array;
  down: Float32Array;
  /** Mist lying before it, 0–1. */
  mist: Float32Array;
  /** How high it bulges toward the eye, in lengths of the plan. */
  rise: Float32Array;
  /** How much light comes through from behind, 0–1. */
  thin: Float32Array;
  /** How well its skin burns, 0–1: it is patchy, as the gas is. */
  burns: Float32Array;
  /** The mist it sheds where starlight boils it, 0–1. */
  shed: Float32Array;
}
/** One depth of open gas: how much there is, and the bright edges it is folded into. */
export interface Gas {
  body: Float32Array;
  edge: Float32Array;
  /** Where the gas at a place was before the eddies carried it there, in lengths of the plan. */
  from: (u: number, v: number) => readonly [across: number, down: number];
}
export interface Form {
  heart: { x: number; y: number };
  /** Art pixels to a length of the plan. */
  unit: number;
  dust: readonly Dust[];
  far: Gas;
  near: Gas;
  stars: readonly Newborn[];
}

const along = (line: Line, at: number) => {
  let next = 1;
  while (next < line.length - 1 && at > (line[next] as Line[number])[0]) next++;
  const [from, to] = [line[next - 1], line[next]] as [Line[number], Line[number]];
  return lerp(from[1], to[1], smooth(from[0], to[0], at));
};

export function* makeForm(width: number, height: number): Steps<Form> {
  const count = width * height;
  const unit = Math.min(height / PLAN.height, width / 330);
  // The plan is drawn out to the stage's shape, and boughs grow thinner where it is narrow.
  const [sx, sy] = [width / unit / PLAN.width, height / unit / PLAN.height];
  const slim = Math.min(Math.max(1, sx), sx * 1.25);
  const [hu, hv] = [HEART.x * sx, HEART.y * sy];
  const floats = () => new Float32Array(count);
  /** How many pixels apart a slow field is worked out, from lengths of the plan: a bigger
   * stage shows the same picture, and needs no more of it. */
  const step = (lengths: number) => Math.max(1, Math.round(lengths * unit));

  /** How the wind has moved a sheet's dust, in lengths of the plan. */
  const wind = ({ away, torn, seed }: Sheet) => {
    const scale = 1 - away * 0.5;
    const by = torn * scale * Math.min(1, 0.4 + 0.6 * slim);
    const blow = (far: number, own: number) => (u: number, v: number) =>
      (billows((u * 0.02) / scale, (v * 0.02) / scale, 3, own) - 0.5) * far * by;
    return [blow(44, seed), blow(40, seed + 5)] as const;
  };
  /** The plan's boughs where they stand on this stage. */
  const placed = (boughs: readonly Bough[]): Bough[] =>
    boughs.map((bough) => bough.map(([x, y, r]) => [x * sx, y * sy, r * slim]));
  const hung = (heads: readonly Bough[]): Bough[] =>
    heads.map((head) => {
      const [fromX, fromY] = head[0] as Bough[number];
      return head.map(([x, y, r]) => [
        fromX * sx + (x - fromX) * slim,
        fromY * sy + (y - fromY) * slim,
        r * slim,
      ]);
    });
  /** Boughs in pieces, each with the box it can be seen in. */
  const pieces = (boughs: readonly Bough[]) =>
    boughs.flatMap((bough) =>
      bough.slice(1).map(([toX, toY, end], n) => {
        const [x, y, r] = bough[n] as Bough[number];
        const [dx, dy] = [toX - x, toY - y];
        const wide = Math.max(r, end) + 24;
        const [left, right] = [Math.min(x, toX) - wide, Math.max(x, toX) + wide];
        const [top, foot] = [Math.min(y, toY) - wide, Math.max(y, toY) + wide];
        return { x, y, r, end, dx, dy, long: dx * dx + dy * dy, left, right, top, foot };
      }),
    );

  function* heaped(sheet: Sheet): Steps<Dust> {
    const { away, haze, seed, crest, rough, lee } = sheet;
    // What is near is big, and so are its billows.
    const scale = 1 - away * (away < 0 ? 1.6 : 0.5);
    const [hides, dense, across, down] = [floats(), floats(), floats(), floats()];
    const [mist, rise, thin, shed, burns] = [floats(), floats(), floats(), floats(), floats()];
    const [blowX, blowY] = wind(sheet);
    const carried = eddies({ size: 0.012 / scale, turns: 4, by: 5 * scale, seed: seed + 41 });
    const from = yield* coarse(width, height, step(5), 2, (x, y, into) =>
      into.set(carried(x / unit, y / unit)),
    );
    const fog = yield* coarse(width, height, step(4), 1, (x, y, into) => {
      if (!haze) return;
      const [u, v] = [x / unit, y / unit];
      const low = v - along(crest, x / width) * PLAN.height * sy + 60 * haze;
      const by = billows(u * 0.012, v * 0.02, 3, seed + 31) - 0.5;
      into[0] = haze * smooth(-10, 110, low + by * 130);
    });
    const parts = pieces([...placed(sheet.boughs), ...hung(sheet.heads)]);
    const gone = pieces(placed(sheet.cuts));
    const slender = Math.min(1, 0.5 + 0.5 * slim);
    const shape = yield* coarse(width, height, step(2), 5, (x, y, into) => {
      const [u, v] = [x / unit, y / unit];
      const [px, py] = [u + blowX(u, v), v + blowY(u, v)];
      let inside = py - along(crest, clamp((px * unit) / width)) * PLAN.height * sy;
      let frail = slender;
      let blown = 0;
      for (const { x: ax, y: ay, r, end, dx, dy, long, left, right, top, foot } of parts) {
        if (px < left || px > right || py < top || py > foot) continue;
        const f = clamp(((px - ax) * dx + (py - ay) * dy) / long);
        const own = lerp(r, end, f);
        const [ox, oy] = [px - ax - dx * f, py - ay - dy * f];
        const near = own - Math.sqrt(ox * ox + oy * oy);
        const mine = smooth(-9, 9, near - inside);
        // Thin boughs are torn less, or there would be nothing left of them.
        frail = lerp(frail, lerp(0.3, 1, smooth(4, 30, own)) * slender, mine);
        blown = lerp(blown, smooth(-0.35, 0.9, (ox * lee) / own), mine);
        const meet = Math.max(0, 14 - Math.abs(inside - near));
        inside = Math.max(inside, near) + (meet * meet) / 56;
      }
      for (const { x: ax, y: ay, r, end, dx, dy, long, left, right, top, foot } of gone) {
        if (px < left || px > right || py < top || py > foot) continue;
        const f = clamp(((px - ax) * dx + (py - ay) * dy) / long);
        const [ox, oy] = [px - ax - dx * f, py - ay - dy * f];
        const past = Math.sqrt(ox * ox + oy * oy) - lerp(r, end, f);
        const meet = Math.max(0, 10 - Math.abs(inside - past));
        inside = Math.min(inside, past) - (meet * meet) / 40;
      }
      // Outside it falls away faster, or crumbs of dust would float free.
      const edge = inside + Math.min(0, inside + 5) * 0.9;
      if (inside < -40) {
        into.fill(0);
        into[0] = edge;
        return;
      }
      // It is heaped up in round billows, big ones with small ones on them.
      const heap = heaps((px * 0.0155) / scale, (py * 0.0155) / scale, 4, seed + 23);
      // On the lee side it has no face to it, and only thins away.
      const tears = smooth(80, 40, inside) * frail * scale * (1 - 0.75 * blown);
      const curl = billows((px * 0.035) / scale, (py * 0.035) / scale, 4, seed + 15) - 0.5;
      into[0] = edge + (curl * rough * 0.6 + (heap - 0.33) * rough) * tears;
      into[1] = heap;
      into[2] = blown;
      // It is dense in clumps and thin between them, so light sinks in now a little, now far.
      into[3] = smooth(0.34, 0.66, billows((u * 0.022) / scale, (v * 0.022) / scale, 3, seed + 61));
      into[4] = smooth(
        0.38,
        0.62,
        billows((px * 0.036) / scale, (py * 0.036) / scale, 4, seed + 81),
      );
    });
    const [deep, loose] = [floats(), floats()];
    for (let i = 0; i < count; i++) {
      const x = i % width;
      if (x === 0) yield;
      const y = (i - x) / width;
      if (haze) mist[i] = fog(x, y)[0] as number;
      const at = shape(x, y);
      const own = at[0] as number;
      if (own < -60) continue;
      const [heap, clump] = [at[1] as number, at[3] as number];
      if (away >= 0 && own < 9) {
        // Shed mist streams off in wisps, thickest where the dust it leaves is thin.
        const [ex, ey] = from(x, y) as unknown as readonly [number, number];
        const wisp = billows(ex * 0.05, ey * 0.05, 4, seed + 71);
        shed[i] =
          Math.exp(-Math.abs(own - 1) / (5 + 9 * wisp)) *
          smooth(0.36, 0.7, wisp) *
          smooth(9, 2, own) *
          (1.1 - 0.7 * clump);
      }
      if (own <= 0) continue;
      deep[i] = own;
      loose[i] = at[2] as number;
      burns[i] = at[4] as number;
      dense[i] = Math.min(1, own / 9) * (0.1 + 0.9 * clump * clump);
      rise[i] = (46 * (1 - Math.exp(-own / 34)) + heap * 24 * smooth(0, 22, own)) * scale;
      thin[i] = Math.exp(-(own * (0.25 + clump) * (0.5 + heap)) / (9 * scale));
    }
    const SPAN = 2;
    for (let i = 0; i < count; i++) {
      if (i % width === 0) yield;
      const own = deep[i] as number;
      if (own <= 0) continue;
      const x = i % width;
      const y = (i - x) / width;
      const row = y * width;
      const right = rise[row + Math.min(width - 1, x + SPAN)] as number;
      const left = rise[row + Math.max(0, x - SPAN)] as number;
      const under = rise[Math.min(height - 1, y + SPAN) * width + x] as number;
      const over = rise[Math.max(0, y - SPAN) * width + x] as number;
      const gx = ((left - right) / (2 * SPAN)) * unit;
      const gy = ((over - under) / (2 * SPAN)) * unit;
      const [tx, ty] = [hu * unit - x, hv * unit - y];
      const facing = (gx * tx + gy * ty) / (Math.sqrt(tx * tx + ty * ty) + 1);
      // Crisp where it faces the heart, and torn to mist on the side the light can't reach.
      const soft = lerp(3, 22, Math.max(loose[i] as number, smooth(-0.2, 0.7, -facing))) * scale;
      hides[i] = 1 - Math.exp(-((own / soft) ** 1.4) * 1.6);
      across[i] = gx;
      down[i] = gy;
    }
    return { away, hides, dense, across, down, mist, rise, thin, shed, burns };
  }
  const dust: Dust[] = [];
  for (const sheet of SHEETS) dust.push(yield* heaped(sheet));

  /** A depth of open gas, drawn out into silk. `size` is how big its folds are. */
  function* silk(seed: number, size: number): Steps<Gas> {
    const [body, edge] = [floats(), floats()];
    const carried = eddies({ size: 0.0065 / size, turns: 6, by: 5 * size, seed });
    const slow = yield* coarse(width, height, step(3), 4, (x, y, into) => {
      const [ox, oy] = carried(x / unit, y / unit);
      // Turned, since the cells of the noise would else lie square to the stage.
      const [px, py] = [(ox * 0.85 - oy * 0.53) / size, (ox * 0.53 + oy * 0.85) / size];
      // Rumpled a little, or a fold can hang as straight as a rule.
      const u = px + (billows(px * 0.035, py * 0.035, 2, seed + 51) - 0.5) * 9;
      const v = py + (billows(px * 0.035, py * 0.035, 2, seed + 57) - 0.5) * 9;
      into[0] = u;
      into[1] = v;
      into[2] = smooth(0.32, 0.72, billows(u * 0.0085, v * 0.0085, 5, seed + 11));
      into[3] = billows(u * 0.0055, v * 0.0055, 2, seed + 31) * 5;
    });
    for (let i = 0; i < count; i++) {
      if (i % width === 0) yield;
      let open = 1;
      for (const { hides } of dust) open *= 1 - (hides[i] as number);
      if (open < 0.01) continue;
      const x = i % width;
      const at = slow(x, (i - x) / width);
      const thick = at[2] as number;
      if (thick <= 0) continue;
      const [u, v] = [at[0] as number, at[1] as number];
      // It lies in folds, each with a sharp bright edge that fades away behind.
      const fold = (at[3] as number) + billows(u * 0.05, v * 0.05, 4, seed + 41) * 0.5;
      const past = fold - Math.floor(fold);
      const front = past < 0.06 ? past / 0.06 : Math.exp((0.06 - past) * 3.2);
      const strong = thick * Math.sqrt(thick);
      body[i] =
        thick * (0.24 + 0.46 * strands(u * 0.026, v * 0.026, 5, seed + 21)) + front * 0.35 * strong;
      edge[i] = front ** 3 * strong;
    }
    return { body, edge, from: carried };
  }

  const stars = BIRTHS.map((birth): Newborn => {
    const { x, y, sheet = 0 } = birth;
    let [u, v] = [x * sx, y * sy];
    if (sheet > 0) {
      // The wind moved the tip of its bough, so it is looked for where that went.
      const [blowX, blowY] = wind(SHEETS[sheet - 1] as Sheet);
      for (let step = 0; step < 12; step++) [u, v] = [x * sx - blowX(u, v), y * sy - blowY(u, v)];
    }
    return {
      ...{ jet: 0, lean: 0, open: 1 },
      ...birth,
      ...{ sheet, x: Math.round(u * unit), y: Math.round(v * unit) },
    };
  });
  return {
    heart: { x: hu * unit, y: hv * unit },
    unit,
    dust,
    // Their seeds were picked by eye, for the river of light behind the pillars and the
    // wave that breaks under it.
    far: yield* silk(131, 2),
    near: yield* silk(132, 1.8),
    stars,
  };
}
