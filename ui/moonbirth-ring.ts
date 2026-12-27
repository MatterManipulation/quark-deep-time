import { pixelArt } from "@matter/ui";
import { createImpact, impact, LAST } from "./moonbirth-impact.ts";
import { type Inks, TONES } from "./moonbirth-inks.ts";
import { between, GRAIN, grain, grained } from "./moonbirth-maps.ts";
import { CLUMPS, clumpsAt, type Placed } from "./moonbirth-moons.ts";
import { spiralAt } from "./moonbirth-spiral.ts";
import { type Marks, stirring } from "./moonbirth-stir.ts";
import { type Moment, RING, ROUNDING, SPIRAL } from "./moonbirth-story.ts";
import { angle, clamp, cross, dot, type Vector, type View } from "./moonbirth-view.ts";
import { smooth } from "./scene-noise.ts";
import { keep, type Steps } from "./steps.ts";

const { hash } = pixelArt;
const TURN = 2 * Math.PI;

/** When in the run its bodies are let go, each on an orbit of its own, and the moment before by
 * which their speed is told. */
const LOOSE = LAST - 0.6;
const BEFORE = 0.12;
/** The Earth's pull, in the run's time and in radii of its Earth, which was smaller than ours. */
const PULL = 1.03 / 0.9 ** 3;
/** How many grains go on from each body. */
const GRAINS = 7;
/** How long the grains have gone round on their first orbits when they have settled. */
const FREED = RING.free(24);
/** How long a grain takes to fall to a clump, in hours. */
const FALLS = 0.9;
/** Bodies or grains gone through at a step, as they are laid and as they are made. */
const [MANY, MADE] = [750, 300];

/** Places of the map of how thick the ring lies, out from the Earth and round it, and how far
 * from its middle that begins and goes. */
const [OUT, ROUND] = [150, 384];
const [NEAREST, FARTHEST] = [1, 5.4];

/** One grain in so many glows now and then as it turns to the light. */
const CATCHES = 0.035;
/** Light runs so many times as fast along the ring as its lanes, which take hours; by how far
 * out they are, as anything on an orbit. */
const RUNS = 46;

/** What is kept of each grain. */
const KEPT = 17;
const [SIZE, LONG, PX, PY, PZ, QX, QY, QZ, START, RATE, BAND, NODE, PACE, OWN, LIFT, FATE, WHEN] =
  Array.from({ length: KEPT }, (_, k) => k) as unknown as readonly [
    0,
    1,
    2,
    3,
    4,
    5,
    6,
    7,
    8,
    9,
    10,
    11,
    12,
    13,
    14,
    15,
    16,
  ];

/** The angle at which a settled grain stands once it has gone round so far. */
const phase = (all: Float32Array, o: number, round: number) => {
  const pace = all[o + PACE] as number;
  const first = (all[o + START] as number) + FREED * (all[o + RATE] as number);
  return (all[o + NODE] as number) + Math.sign(pace) * first + round * pace;
};

/** Every grain's orbit, from where each body is at the end of the run and how fast it goes. */
const grains = keep(function* (): Steps<{ all: Float32Array; owes: Float32Array; way: number }> {
  yield* impact.steps();
  const run = createImpact();
  yield;
  const before = Float32Array.from(run.bodies(LOOSE - BEFORE).places);
  yield;
  const { count, places } = run.bodies(LOOSE);
  const orbits: number[] = [];
  let way = 0;
  for (let n = 0; n < count; n++) {
    if (n % MADE === 0) yield;
    const [i, j, k] = [n * 3, n * 3 + 1, n * 3 + 2];
    const p: Vector = [places[i] as number, places[j] as number, places[k] as number];
    const v: Vector = [
      (p[0] - (before[i] as number)) / BEFORE,
      (p[1] - (before[j] as number)) / BEFORE,
      (p[2] - (before[k] as number)) / BEFORE,
    ];
    const far = Math.hypot(...p);
    const energy = dot(v, v) / 2 - PULL / far;
    const spin = cross(p, v);
    const turns = Math.hypot(...spin);
    // Some fall back at once, and some are gone for good.
    if (far < 1.22 || energy > -0.045 || turns < 0.3) continue;
    const size = -PULL / 2 / energy;
    const pull = cross(v, spin);
    const toward: Vector = [
      pull[0] / PULL - p[0] / far,
      pull[1] / PULL - p[1] / far,
      pull[2] / PULL - p[2] / far,
    ];
    const long = Math.min(0.985, Math.hypot(...toward));
    const own = Math.hypot(...toward);
    const P: Vector = [toward[0] / own, toward[1] / own, toward[2] / own];
    const side = cross(spin, P);
    const Q: Vector = [side[0] / turns, side[1] / turns, side[2] / turns];
    const E = Math.atan2(dot(p, Q) / size / Math.sqrt(1 - long * long), dot(p, P) / size + long);
    // The more it turns, the farther out it settles; the ring spreads as it does.
    const settles = 1.12 + 1.15 * Math.max(0, (turns * turns) / PULL - 0.28);
    way += Math.sign(spin[2]);
    for (let g = 0; g < GRAINS; g++) {
      const lane = settles + (hash(n, g) - 0.5) * 0.5 * Math.min(1, settles - 0.9);
      // Rings of every width: grains gather where others are.
      const band =
        lane + 0.05 * Math.sin(lane * 23 + 2 * Math.sin(lane * 9)) + 0.018 * Math.sin(lane * 71);
      orbits.push(
        size * (1 + 0.16 * (hash(n + 9e5, g) - 0.5)),
        long,
        ...P,
        ...Q,
        E - long * Math.sin(E) + 0.34 * (hash(n, g + 31) - 0.5),
        Math.sqrt(PULL / size ** 3),
        band,
        Math.atan2(P[1], P[0]),
        Math.sign(spin[2]) * Math.sqrt(PULL / band ** 3),
        hash(n, g + 77),
        hash(n + 5e5, g + 9),
        0,
        0,
      );
    }
  }
  const all = Float32Array.from(orbits);
  yield;
  // Which clump each grain falls to, if any, and when: those that pass near one, sooner or later.
  const owes = new Float32Array(all.length / KEPT);
  for (let n = 0; n < owes.length; n++) {
    if (n % MADE === 0) yield;
    const o = n * KEPT;
    const which = hash(n, 5) < 0.42 ? 0 : 1 + Math.floor(hash(n, 7) * (CLUMPS.length - 1));
    const clump = CLUMPS[which] as (typeof CLUMPS)[number];
    const off = ((all[o + BAND] as number) - clump.out) / (which ? 0.5 : 0.95);
    if (hash(n, 6) > 1.25 * Math.exp(-off * off)) continue;
    const when = clump.begins + 0.2 + (which ? 2.3 : 2.8) * hash(n, 8);
    all[o + FATE] = which + 1;
    all[o + WHEN] = when;
    // The whole turns between them then, so that it falls to it the short way round, and goes on
    // doing so as they drift.
    const { turn } = clumpsAt(when, ROUNDING(when))[which] as Placed;
    owes[n] = Math.round((phase(all, o, RING.round(when)) - turn) / TURN) * TURN;
  }
  return { all, owes, way: Math.sign(way) };
});
export const ringInSteps = () => grains.steps();

/** How far round a place of the ring is, along streams that trail and are wound up as it turns. */
const streams = (far: number, turns: number, way: number, round: number) =>
  0.44 * Math.log(far) - turns * way + round * 0.021 + 8;

/** Whether something nearer hides a place in space, as the eye sees it. */
export type Hides = (x: number, y: number, z: number) => boolean;

/** A pixel of the grains' light: red, green, blue, and how much they cover of what is behind. */
const KINDS = 4;

/** The rock flung round the Earth: thrown out by the blow, then each piece on its own orbit, so
 * that the arm winds itself up; by rubbing together they come to go round in one plane. */
export function createRing(inks: Inks, width: number, height: number) {
  const { heat, lights } = inks;
  const { all, owes, way } = grains.get();
  const light = new Float32Array(width * height * KINDS);
  const lies = new Float32Array(OUT * ROUND);
  const passed = new Float32Array(OUT * ROUND);

  /** Adds a grain at a place of the picture, shared among the pixels it lies between. */
  const drop = (x: number, y: number, much: number, tone: number, covers: number) => {
    const h = ((TONES * clamp(tone)) | 0) * 3;
    const i = x | 0;
    const j = y | 0;
    const u = x - i;
    const v = y - j;
    for (let k = 0; k < 4; k++) {
      const w = much * (k & 1 ? u : 1 - u) * (k & 2 ? v : 1 - v);
      const to = ((j + (k >> 1)) * width + i + (k & 1)) * KINDS;
      light[to] = (light[to] as number) + w * (heat[h] as number);
      light[to + 1] = (light[to + 1] as number) + w * (heat[h + 1] as number);
      light[to + 2] = (light[to + 2] as number) + w * (heat[h + 2] as number);
      light[to + 3] = (light[to + 3] as number) + w * covers;
    }
  };

  /** How thick the settled grains lie about a place of the plane. */
  const lying = (far: number, turns: number): number => {
    const out = ((far - NEAREST) / (FARTHEST - NEAREST)) * OUT - 0.5;
    if (out < 0 || out >= OUT - 1) return 0;
    const p = turns * ROUND - 0.5 + ROUND;
    const i = p | 0;
    const j = out | 0;
    const [k0, k1] = [i % ROUND, (i + 1) % ROUND];
    const r0 = j * ROUND;
    const r1 = r0 + ROUND;
    const near =
      (lies[r0 + k0] as number) + ((lies[r0 + k1] as number) - (lies[r0 + k0] as number)) * (p - i);
    const next =
      (lies[r1 + k0] as number) + ((lies[r1 + k1] as number) - (lies[r1 + k0] as number)) * (p - i);
    return near + (next - near) * (out - j);
  };

  return {
    clear() {
      light.fill(0);
      lies.fill(0);
    },
    /** Lays the grains where they are at a moment, and tells of those that `catches` light. */
    *lay(
      { hour, round: eye }: Moment,
      view: View,
      hides: Hides,
      catches: (x: number, y: number, grain: number, tone: number) => void,
    ): Steps<void> {
      const { turn, earth, lens } = view;
      const [[a0, a1, a2], [b0, b1, b2], [c0, c1, c2]] = turn;
      const [free, round, calm] = [RING.free(hour), RING.round(hour), RING.calm(hour)];
      const [hot, shown, thick] = [RING.heat(hour), RING.shown(hour), RING.thick(hour)];
      const [winds, comes] = [SPIRAL.shown(hour), SPIRAL.comes(hour)];
      const spiral = spiralAt(hour, way);
      const stirs = RING.stirs(hour);
      const clumps = clumpsAt(hour, eye);
      // Debris shows more before it has spread.
      const crowds = comes * (1 + 1.6 * smooth(11.6, 10.6, hour));
      const spark = (n: number, px: number, py: number, pz: number, far: number, own: number) => {
        const z = c0 * px + c1 * py + c2 * pz + earth[2];
        if (z < 0.25) return;
        const cx = a0 * px + a1 * py + a2 * pz + earth[0];
        const cy = b0 * px + b1 * py + b2 * pz + earth[1];
        const x = (cx * lens) / z + width / 2;
        const y = height / 2 - (cy * lens) / z;
        if (x < 0 || y < 0 || x >= width - 1 || y >= height - 1 || hides(cx, cy, z)) return;
        const wide = ((0.0012 + (0.0032 + 0.0035 * stirs) * own ** 5) * lens) / z;
        // Nearer the Earth it is hotter, and big pieces keep their heat.
        const tone = hot * (0.72 + 0.5 * own - (0.09 - 0.06 * stirs) * (far - 1.5));
        drop(x, y, crowds * Math.min(1.5, 0.1 + wide * wide), tone, 0.5);
        if (hash(n, 91) < CATCHES) catches(x, y, n, tone);
      };
      for (let n = 0; n < owes.length; n++) {
        if (n % MANY === 0) yield;
        const o = n * KEPT;
        const own = all[o + OWN] as number;
        if (own > shown) continue;
        // While the ring is wound up they go with the sheet; one after another they are let go.
        if (hash(n, 24) < winds) {
          const [far, at] = spiral.grain(n, all[o + BAND] as number);
          const lift = (all[o + LIFT] as number) - 0.5;
          spark(
            n,
            far * Math.cos(at),
            far * Math.sin(at),
            lift * Math.abs(lift) * thick * far,
            far,
            own,
          );
          if (winds === 1) continue;
        }
        // Where it is on its orbit, by Kepler's equation; the orbit grows round and flat.
        const e = (all[o + LONG] as number) * (1 - calm);
        const size =
          (all[o + SIZE] as number) +
          ((all[o + BAND] as number) - (all[o + SIZE] as number)) * calm;
        const gone =
          (all[o + START] as number) +
          free * (all[o + RATE] as number) +
          round * Math.abs(all[o + PACE] as number);
        const M = gone - TURN * Math.floor(gone / TURN);
        let E = M + e * Math.sin(M) * (1 + e * Math.cos(M));
        if (e > 0.01)
          for (let k = 0; k < 2; k++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
        const x1 = size * (Math.cos(E) - e);
        const y1 = size * Math.sqrt(1 - e * e) * Math.sin(E);
        let px = x1 * (all[o + PX] as number) + y1 * (all[o + QX] as number);
        let py = x1 * (all[o + PY] as number) + y1 * (all[o + QY] as number);
        let pz = x1 * (all[o + PZ] as number) + y1 * (all[o + QZ] as number);
        const lift = (all[o + LIFT] as number) - 0.5;
        pz = pz * (1 - calm) ** 2 + calm * lift * Math.abs(lift) * 4 * thick * size;
        let far = Math.sqrt(px * px + py * py);
        if (stirs > 0) {
          // Moonlets push the grains beside them away, those just behind them the most, and
          // leave waves along the edges of the gap they open; between them grains draw together.
          const turns = angle(px, py);
          let pushed = 0;
          for (const { far: lane, turn: there, wide: body } of clumps) {
            const reach = 0.05 + 3.2 * body;
            const off = far - lane;
            if (body < 0.004 || off > 2.5 * reach || off < -2.5 * reach) continue;
            const side = off < 0 ? -1 : 1;
            const near = Math.abs(off) / reach;
            // How far behind: what is nearer the Earth runs ahead of it, what is farther lags.
            const lags = turns * TURN - there;
            const behind = (((side * way * -lags) % TURN) + TURN) % TURN;
            const heals = Math.exp(-behind / 2.4) * smooth(0, 0.12, behind);
            const waves = Math.sin(behind / (0.35 * Math.abs(off) + 0.035)) * Math.exp(-near);
            pushed += side * reach * heals * (0.75 * Math.exp(-near * near) + 0.3 * waves);
          }
          const drawn =
            stirs *
            0.17 *
            between(streams(far, turns, way, round) * 1.3 * GRAIN, Math.log(far) * 26);
          const goes = pushed * stirs;
          const [c, d] = [Math.cos(drawn), Math.sin(drawn)];
          const scale = (far + goes) / far;
          [px, py] = [(px * c - py * d) * scale, (px * d + py * c) * scale];
          far += goes;
        }
        const fate = all[o + FATE] as number;
        const since = hour - (all[o + WHEN] as number);
        if (fate > 0 && since > 0) {
          const { far: lane, turn: there, wide: body } = clumps[fate - 1] as Placed;
          const fell = smooth(0, FALLS, since);
          const at = there + (phase(all, o, round) - (owes[n] as number) - there) * (1 - fell);
          far += (lane - far) * fell;
          px = far * Math.cos(at);
          py = far * Math.sin(at);
          pz *= 1 - fell;
          const off = Math.hypot(px - lane * Math.cos(there), py - lane * Math.sin(there));
          if (fell > 0.97 || off < body) continue;
        }
        const out = ((far - NEAREST) / (FARTHEST - NEAREST)) * OUT;
        if (out >= 0 && out < OUT) {
          const to = (out | 0) * ROUND + (((angle(px, py) * ROUND) | 0) % ROUND);
          lies[to] = (lies[to] as number) + 1 / far;
        }
        if (hash(n, 24) >= winds) spark(n, px, py, pz, far, own);
      }
      yield;
      // Spreads what the grains weigh over what lies between them.
      const half = 7;
      for (let row = 0; row < lies.length; row += ROUND) {
        let sum = 0;
        for (let k = -half; k <= half; k++) sum += lies[row + ((k + ROUND) % ROUND)] as number;
        for (let k = 0; k < ROUND; k++) {
          passed[row + k] = sum / (2 * half + 1);
          sum += lies[row + ((k + half + 1) % ROUND)] as number;
          sum -= lies[row + ((k - half + ROUND) % ROUND)] as number;
        }
      }
      yield;
      for (let o = 0; o < OUT; o++)
        for (let k = 0; k < ROUND; k++) {
          const at = (d: number) =>
            passed[Math.max(0, Math.min(OUT - 1, o + d)) * ROUND + k] as number;
          lies[o * ROUND + k] = 0.4 * at(0) + 0.22 * (at(-1) + at(1)) + 0.08 * (at(-2) + at(2));
        }
    },
    /** Lays the glowing vapour and dust between the grains over a row of light, where nothing
     * nearer stands. The Earth's shadow falls over what the Sun lights of it. */
    sheet(
      row: Float32Array,
      y: number,
      view: View,
      { hour, sun }: Moment,
      deep: Float32Array,
      marks: Marks,
    ) {
      const { turn, earth, lens } = view;
      const [[a0, a1, a2], [b0, b1, b2], [c0, c1, c2]] = turn;
      const [round, hot, shown] = [RING.round(hour), RING.heat(hour), RING.shown(hour)];
      const wakes = RING.wakes(hour);
      const stirs = RING.stirs(hour);
      const [winds, comes] = [SPIRAL.shown(hour), SPIRAL.comes(hour)];
      const spiral = spiralAt(hour, way);
      const dense = 0.36 * 1.7 * shown * comes;
      const combs = 0.25 + 0.75 * SPIRAL.combed(hour);
      const off = a2 * earth[0] + b2 * earth[1] + c2 * earth[2];
      const dy = (height / 2 - y - 0.5) / lens;
      for (let x = 0; x < width; x++) {
        const dx = (x + 0.5 - width / 2) / lens;
        const slant = a2 * dx + b2 * dy + c2;
        const t = off / slant;
        if (!(t > 0.2 && t < 60 && t < (deep[x] as number))) continue;
        const ex = dx * t - earth[0];
        const ey = dy * t - earth[1];
        const ez = t - earth[2];
        const px = a0 * ex + b0 * ey + c0 * ez;
        const py = a1 * ex + b1 * ey + c1 * ez;
        const far = Math.sqrt(px * px + py * py);
        const turns = angle(px, py);
        let thick = winds < 1 ? (1 - winds) * lying(far, turns) : 0;
        let lead = far;
        let core = 0;
        if (winds > 0) {
          const across = spiral.across(far, turns);
          if (spiral.reaches(far, across)) {
            lead = spiral.lane(far, across);
            const sheet = spiral.thick(far, across, lead, turns);
            thick += winds * sheet;
            core = winds * (0.16 * smooth(0.4, 2.4, sheet) - 0.08);
          }
        }
        if (thick < 0.01) continue;
        // Threads drawn out along the way round, each lane going at its own pace; some lanes are
        // combed fine, others smooth.
        const moved = turns - (way * round * 0.16) / (lead * Math.sqrt(lead)) + 4;
        const thread = (lane: number, wide: number, strand: number) => {
          const u = (moved + ((lane * 0.618) % 1)) * wide * GRAIN;
          const here = grained(u, lane * 3 + strand);
          // Far out, where the sheet still reaches, the steps between them would show.
          return winds > 0
            ? here + (grained(u + 1, lane * 3 + strand) - here) * (u - Math.floor(u)) * winds
            : here;
        };
        const lane = lead * 46;
        const l = lane | 0;
        const combed =
          0.45 + 0.85 * ((grain[(((lead * 21) | 0) & (GRAIN - 1)) * GRAIN + 9] as number) / 255);
        const fine =
          combed * (thread(l, 2, 0) + (thread(l + 1, 2, 0) - thread(l, 2, 0)) * (lane - l));
        const wide = lead * 9;
        const m = wide | 0;
        const broad = thread(m, 1, 34) + (thread(m + 1, 1, 34) - thread(m, 1, 34)) * (wide - m);
        // Where the ring has cooled, its own weight draws it into wakes that trail as they turn.
        const waves = wakes * Math.max(smooth(1.5, 2.3, far), 0.9 * stirs * smooth(1.05, 1.4, far));
        const wake =
          waves > 0
            ? 1.28 * between(streams(far, turns, way, round) * 2.5 * GRAIN, Math.log(far) * 60)
            : 0;
        const lay =
          thick *
          dense *
          Math.max(
            0.03,
            1 +
              combs * (0.9 * broad + 0.7 * fine) * (1 - (0.62 + 0.3 * stirs) * waves) +
              (1.7 + 1.1 * stirs) * waves * wake,
          );
        const cover = 1 - Math.exp(-lay / Math.max(0.16, Math.abs(slant)));
        const tone = hot * (0.9 - 0.12 * (far - 1.2) + 0.34 * broad + 0.2 * fine) + core;
        const h = ((TONES * clamp(tone)) | 0) * 3;
        const along = ex * sun[0] + ey * sun[1] + ez * sun[2];
        // The shadow's edge is blurred by the vapour about it while that is thick.
        const aside = far * far - along * along;
        const open =
          along >= 0 || aside >= 1 + 1.6 * winds ? 1 : smooth(1 - winds, 1 + 1.6 * winds, aside);
        const lit = open * 0.3 * (1 - 0.75 * hot);
        marks.shine[x] = (marks.shine[x] as number) * (1 - cover);
        if (cover > 0.04)
          marks.stir[x] = stirring(
            turns * 1024,
            far * 230,
            (-way * RUNS) / (far * Math.sqrt(far)),
            0.62 * smooth(0.04, 0.4, cover),
          );
        for (let k = 0; k < 3; k++)
          row[x * 3 + k] =
            (row[x * 3 + k] as number) * (1 - cover) +
            cover * ((heat[h + k] as number) + lit * (lights.rock[k] as number));
      }
    },
    /** Lays the grains over a row of light. */
    over(row: Float32Array, y: number) {
      for (let x = 0; x < width; x++) {
        const at = (y * width + x) * KINDS;
        const cover = light[at + 3] as number;
        if (cover === 0) continue;
        const lets = Math.exp(-0.8 * cover);
        for (let k = 0; k < 3; k++)
          row[x * 3 + k] = (row[x * 3 + k] as number) * lets + (light[at + k] as number);
      }
    },
  };
}
