import { CRISP, FINELY, HOLDS, REACH, RING_AT, ruffled, TURN_AT, TURNS } from "./newworlds-disc.ts";
import { FINDS } from "./newworlds-tops.ts";
import type { Eye } from "./newworlds-view.ts";
import { smooth } from "./scene-noise.ts";

const TAU = Math.PI * 2;
/** What a sight through the disc gathers: how much light, how warm that is, and how much
 * of what is behind still shows. */
export const GATHERS = 3;
/** How closely a picture is followed. One sight in four is followed for any; the others for a
 * coarse one where what lies about them differs most, for a sharp one where it differs
 * enough to tell, and all of them for a whole one. */
export const CLOSELY = { coarse: 1, sharp: 2, whole: 3 } as const;
export type Closely = (typeof CLOSELY)[keyof typeof CLOSELY];
/** The share of places that are among those that differ most, and how much is enough. */
const DIFFERS = { most: 0.2, some: 0.05 } as const;

/** Billows lean away from us as they rise, by this much of the way we look and no more than
 * `MOST`, so that we see their tops: upright ones, as the map alone would have them, hang
 * like curtains. */
const LEANS = 0.8;
const MOST = { near: 1.25, far: 1.15 } as const;
/** Where the disc is over, in outer radii of it. */
const ENDS = 1.5;
const FINE = 1024;
/** e to the minus `x`, by a table, for x of 0 to 16. */
const FADES = Float32Array.from({ length: FINE * 16 + 2 }, (_, k) => Math.exp(-k / FINE));
const E4 = Math.exp(4);
/** How often the fine detail goes round, as a power of two, by how far off it is, up to
 * 4; and how far outward it is laid, by the share of the way out. */
const LEVELS = Float32Array.from({ length: 1024 }, (_, k) => Math.log2(4.6 / ((k + 0.5) / 256)));
const LOGS = Float32Array.from(
  { length: FINELY + 2 },
  (_, k) => 0.17 * Math.log(REACH * ((k + 0.5) / FINELY) ** 2),
);
/** How much light dust sends on by how far it turns it, by the cosine: most goes nearly
 * straight on, so what lies between us and the star glows. */
const SENDS = Float32Array.from({ length: 257 }, (_, k) => {
  const cos = k / 128 - 1;
  const g = 0.6;
  return 0.3 * ((1 - g * g) / (1 + g * g - 2 * g * cos) ** 1.5) + 0.62 + 0.2 * cos * cos;
});
/** How much of the star's light gets by, by how far above its lowest ray, -4 to 4. */
const CLEARS = Float32Array.from({ length: 1026 }, (_, k) => Math.exp(-Math.exp(4 - k / 128)));

/** Detail finer than the map, the same size on the stage however far off it is: a tile of
 * unevenness laid round the disc 2, 4, 8 or more times. */
const TILE = 512;
const between = (tile: Float32Array, u: number, v: number) => {
  const ui = Math.floor(u);
  const vi = Math.floor(v);
  const fu = u - ui;
  const fv = v - vi;
  const u0 = ui & (TILE - 1);
  const u1 = (ui + 1) & (TILE - 1);
  const v0 = (vi & (TILE - 1)) * TILE;
  const v1 = ((vi + 1) & (TILE - 1)) * TILE;
  const a = tile[v0 + u0] as number;
  const b = tile[v1 + u0] as number;
  return (
    (a + ((tile[v0 + u1] as number) - a) * fu) * (1 - fv) +
    (b + ((tile[v1 + u1] as number) - b) * fu) * fv
  );
};

/** Follows the sights of rows `from` to `to`, one for each `cell` pixels square, through
 * the disc, and leaves what they gather in `into`. */
export function marchRows(
  { map, tops }: { map: Float32Array; tops: Float32Array },
  eye: Eye,
  /** How long a step is, against one through the young disc: thin dust needs fewer. */
  stride: number,
  /** How much dust has settled in the midplane. */
  settles: number,
  /** In which pass each sight is followed, and which one this is. */
  due: Uint8Array,
  pass: number,
  /** What the sights that look down on the tops beneath us found. */
  beneath: Float32Array,
  cell: number,
  across: number,
  from: number,
  to: number,
  into: Float32Array,
) {
  const tile = ruffled.get();
  const [ex, ey, ez] = [eye.from.x, eye.from.y, eye.from.z];
  const [ox, oy, oz] = eye.on as [number, number, number];
  const [rx, ry, rz] = eye.right as [number, number, number];
  const [ux, uy, uz] = eye.up as [number, number, number];
  const { lens } = eye;
  const whole = Math.sqrt(ex * ex + ey * ey + ez * ez);
  const across4 = TURNS * HOLDS;
  const perTurn = FINELY / TAU;
  const perRoot = FINELY / Math.sqrt(REACH);
  // Thin leftover dust shows no billows.
  const detail = 0.2 + 0.85 * settles;
  // On a small stage the same billow is fewer pixels.
  const sized = Math.min(0, Math.log2(lens / 640));
  for (let row = from; row < to; row++)
    for (let column = 0; column < across; column++) {
      if (due[row * across + column] !== pass) continue;
      const px = (column + 0.5) * cell - eye.star.x;
      const py = eye.star.y - (row + 0.5) * cell;
      let dx = ox * lens + rx * px + ux * py;
      let dy = oy * lens + ry * px + uy * py;
      let dz = oz * lens + rz * px + uz * py;
      const long = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
      dx *= long;
      dy *= long;
      dz *= long;
      // How far off a sight meets the sea under us tells how close by all it sees is.
      const nearby = dz < -0.02 ? smooth(0.62, 0.3, (ez - 0.1) / -dz) : 0;
      const put = (row * across + column) * GATHERS;
      const under = (row * across + column) * FINDS;
      const stands = beneath[under + 3] as number;
      if (stands >= 1) {
        for (let k = 0; k < GATHERS; k++) into[put + k] = beneath[under + k] as number;
        continue;
      }
      // How far a sight goes for each step up or down.
      const steep = dz > -1e-3 ? -1e3 : 1 / dz;
      // The top of the dust slopes too, by a third at most.
      const hurry = 0.95 / (Math.abs(dz) + 0.42);
      const steepness = 1 / (Math.abs(dz) + 0.06);
      // Neighbours start a different way into their first step; `soften` evens them out.
      const jitter = (column & 1) * 0.5 + ((column + row) & 1) * 0.25 + 0.125;
      let s = Math.max(0.03, whole - 2.4);
      let ds = 0.004;
      let light = 0;
      let warm = 0;
      let before = 0;
      let left = 1;
      let first = true;
      let close = 0;
      let wary = 0;
      for (let step = 0; step < 230 && s < whole + 2.4; step++) {
        const x = ex + dx * s;
        const y = ey + dy * s;
        const z = ez + dz * s;
        const out2 = x * x + y * y;
        const out = Math.sqrt(out2);
        // Past the disc's edge, on the way out, there is nothing more.
        if (out > ENDS && x * dx + y * dy > 0) break;
        const height = z < 0 ? -z : z;
        const top =
          out < REACH
            ? out * (tops[(RING_AT[(Math.sqrt(out) * perRoot) | 0] as number) | 0] as number)
            : 0.3 * out;
        const clear = height - top;
        if (clear > 0) {
          if (dz > 0 && z > 0 && out > 1) break;
          s += Math.max(0.003 + 0.002 * s, clear * hurry);
          before = 0;
          first = true;
          continue;
        }
        ds = stride * Math.min(0.01 + 0.018 * s, 0.13 * top * steepness + 0.0015);
        // Close under us the map is finer, and so are the steps.
        if (s < 0.85 && out > 0.4) ds *= 0.42 + 0.58 * Math.max(0, (s - 0.45) * 2.5);
        // Through what is nearly clear it hurries, and goes back if that ends too soon.
        // Far off, a stride would jump whole billows, and leave dashes.
        const hurries = close === 0 && wary === 0 && before < 0.6 && s < 1.1;
        if (wary > 0) wary--;
        if (hurries) ds *= 2.6;
        if (close > 0) {
          close--;
          ds *= 0.3;
        }
        if (first) {
          s += ds * jitter;
          first = false;
          continue;
        }
        let lean = ((x * dx + y * dy) / out) * steep;
        if (lean > MOST.near) lean = MOST.near;
        else if (lean < -MOST.far) lean = -MOST.far;
        const root = out - LEANS * lean * height;
        if (out < REACH && root > 0) {
          const share = Math.sqrt(root) * perRoot;
          const at = share | 0;
          const u =
            (RING_AT[at] as number) +
            ((RING_AT[at + 1] as number) - (RING_AT[at] as number)) * (share - at);
          // The point's angle, to a five-hundredth.
          const ax = x < 0 ? -x : x;
          const ay = y < 0 ? -y : y;
          const t = ax > ay ? ay / ax : ax / (ay + 1e-9);
          let a = t * (0.9724 - 0.1919 * t * t);
          if (ay > ax) a = Math.PI / 2 - a;
          if (x < 0) a = Math.PI - a;
          if (y < 0) a = -a;
          const round0 = (a + Math.PI) * perTurn;
          const at2 = round0 | 0;
          const v =
            (TURN_AT[at2] as number) +
            ((TURN_AT[at2 + 1] as number) - (TURN_AT[at2] as number)) * (round0 - at2);
          const ui = u | 0;
          let vi = v | 0;
          const fu = u - ui;
          const fv = v - vi;
          if (vi >= TURNS) vi -= TURNS;
          const p = (ui * TURNS + vi) * HOLDS;
          const q = vi + 1 === TURNS ? p + HOLDS - across4 : p + HOLDS;
          const wd = fu * fv;
          const wb = fv - wd;
          const wc = fu - wd;
          const wa = 1 - fu - wb;
          const p2 = p + across4;
          const q2 = q + across4;
          const thins =
            (map[p + 1] as number) * wa +
            (map[q + 1] as number) * wb +
            (map[p2 + 1] as number) * wc +
            (map[q2 + 1] as number) * wd;
          const still = z * z * thins;
          const fades = still * still * CRISP;
          let dense = 0;
          if (fades < 16)
            dense =
              ((map[p] as number) * wa +
                (map[q] as number) * wb +
                (map[p2] as number) * wc +
                (map[q2] as number) * wd) *
              (FADES[(fades * FINE) | 0] as number);
          if (dense * ds > 1.5e-3 && out > 0.3) {
            const level = (LEVELS[s < 4 ? (s * 256) | 0 : 1023] as number) + sized - 0.8 * nearby;
            const whole2 = Math.max(0, Math.floor(level));
            const part = Math.max(0, Math.min(1, level - whole2));
            const laid = (2 << whole2) * TILE;
            // It changes with height too, so that a wall is billows and not a curtain.
            // It lies aslant, or its grid would show where we look straight along it.
            const way = a / TAU + (0.13 * z) / out;
            const off = (LOGS[at] as number) + (0.16 * z) / out;
            const round = (way - off) * laid;
            const outward = (way + off) * laid;
            const fine =
              between(tile, round, outward) * (1 - part) +
              between(tile, round * 2, outward * 2) * part;
            dense *=
              (FADES[
                Math.max(0, (4 - detail * Math.min(1, (out - 0.3) * 4) * fine) * FINE) | 0
              ] as number) * E4;
          }
          const thick = 0.5 * (dense + before) * ds;
          if (thick > (hurries ? 0.06 : 0.35) && close === 0 && left > 0.03) {
            // The dust thickens within this step: go back, and through it in short ones.
            s -= ds * (hurries ? 0.62 : 0.7);
            if (hurries) wary = 4;
            else close = 9;
            continue;
          }
          before = dense;
          if (thick > 1e-3) {
            const passes =
              (map[p + 2] as number) * wa +
              (map[q + 2] as number) * wb +
              (map[p2 + 2] as number) * wc +
              (map[q2 + 2] as number) * wd;
            const all = Math.sqrt(out2 + z * z);
            const over = (height / out - passes) / (0.007 + (0.03 + 0.14 * out) * passes);
            const sun = over < -4 ? 0 : over > 4 ? 1 : (CLEARS[((over + 4) * 128) | 0] as number);
            const faces =
              (map[p + 3] as number) * wa +
              (map[q + 3] as number) * wb +
              (map[p2 + 3] as number) * wc +
              (map[q2 + 3] as number) * wd;
            const cos = (x * dx + y * dy + z * dz) / all;
            // Light that has gone from grain to grain: a dim, cold glow under the lit skin.
            let dim = 0.3 / (1 + Math.max(0, -over) * 0.3);
            if (nearby > 0) {
              // Close by we see down into it: the deeper, the darker, and slopes tell.
              const up = Math.min(1.15, height / (out * passes + 1e-6));
              const sky = (0.05 + 0.5 * up * up * up) * (0.5 + 0.55 * Math.min(1.8, faces));
              dim += (sky - dim) * nearby;
            }
            const strong = 1.1 / (all + 0.05) ** 0.5 + 0.9 * out;
            const lit = strong * sun * faces * (SENDS[((1 - cos) * 128) | 0] as number);
            const soft = strong * dim;
            const gone = thick > 15 ? 0 : (FADES[(thick * FINE) | 0] as number);
            const gives = left * (1 - gone);
            let hue = 0.8 - 0.52 * all;
            if (hue < 0.13) hue = 0.13;
            light += gives * (lit + soft);
            // Light that has only grazed by is red, as at any sunset.
            const red = hue + (1 - hue) * 0.42 * (1 - sun);
            warm += gives * (lit * red + soft * hue * 0.55);
            left *= gone;
            if (left < 0.02) {
              left = 0;
              break;
            }
          }
        }
        s += ds;
      }
      const beyond = 1 - stands;
      into[put] = light * beyond + (beneath[under] as number) * stands;
      into[put + 1] = warm * beyond + (beneath[under + 1] as number) * stands;
      into[put + 2] = left * beyond + (beneath[under + 2] as number) * stands;
    }
}

/** Has one sight in four followed first. */
export function sparsely(due: Uint8Array, across: number) {
  for (let at = 0; at < due.length; at++)
    due[at] = ((Math.floor(at / across) | (at % across)) & 1) === 0 ? 0 : CLOSELY.whole;
}

/** Once those are followed, says when each of the others is, by how much the four about it
 * differ: that is where a coarse picture looks coarse. */
export function rank(what: Float32Array, due: Uint8Array, across: number, high: number) {
  const wide = Math.ceil(across / 2);
  const differs = new Float32Array(wide * Math.ceil(high / 2));
  for (let k = 0; k < differs.length; k++) {
    const [row, column] = [Math.floor(k / wide) * 2, (k % wide) * 2];
    let [least, most] = [Number.POSITIVE_INFINITY, 0];
    for (const y of [row, row + 2])
      for (const x of [column, column + 2]) {
        if (y >= high || x >= across) continue;
        const at = (y * across + x) * GATHERS;
        const light = what[at] as number;
        // A step in the dark tells more than the same one in the bright.
        const tells = light / (0.35 + light) + 0.25 * (what[at + 2] as number);
        least = Math.min(least, tells);
        most = Math.max(most, tells);
      }
    differs[k] = most - least;
  }
  const bar = differs.slice().sort()[Math.floor(differs.length * (1 - DIFFERS.most))] as number;
  for (let at = 0; at < due.length; at++) {
    if (due[at] === 0) continue;
    const [row, column] = [Math.floor(at / across), at % across];
    const own = differs[(row >> 1) * wide + (column >> 1)] as number;
    if (own < DIFFERS.some) due[at] = CLOSELY.whole;
    else due[at] = own > bar ? CLOSELY.coarse : CLOSELY.sharp;
  }
}

/** Lays rows `from` to `to` of `what` in `into`, and what the sights about them found where
 * some are due only after `pass`. */
export function spread(
  what: Float32Array,
  due: Uint8Array,
  pass: number,
  across: number,
  high: number,
  from: number,
  to: number,
  into: Float32Array,
) {
  const line = across * GATHERS;
  for (let row = from; row < to; row++)
    for (let column = 0; column < across; column++) {
      const at = row * line + column * GATHERS;
      if ((due[row * across + column] as number) <= pass) {
        for (let k = 0; k < GATHERS; k++) into[at + k] = what[at + k] as number;
        continue;
      }
      // Those of the first pass about it, at even places, on the sides it has them.
      const left = (row & ~1) * line + (column & ~1) * GATHERS;
      const right = (column & 1) === 1 && column + 1 < across ? 2 * GATHERS : 0;
      const under = (row & 1) === 1 && row + 1 < high ? 2 * line : 0;
      for (let k = 0; k < GATHERS; k++)
        into[at + k] =
          ((what[left + k] as number) +
            (what[left + right + k] as number) +
            (what[left + under + k] as number) +
            (what[left + right + under + k] as number)) /
          4;
    }
}

/** Evens out rows `from` to `to` of what sights gathered: each becomes the mean of a square
 * `wide` places each way, which starts at it. */
export function soften(
  what: Float32Array,
  across: number,
  high: number,
  wide: number,
  from: number,
  to: number,
) {
  const line = across * GATHERS;
  for (let row = from; row < to; row++)
    for (let at = row * line; at < (row + 1) * line; at++) {
      const rows = Math.min(wide, high - row);
      let sum = 0;
      for (let k = 0; k < rows; k++) sum += what[at + k * line] as number;
      what[at] = sum / rows;
    }
  for (let row = from; row < to; row++)
    for (let column = 0; column < across; column++)
      for (let k = 0; k < GATHERS; k++) {
        const at = (row * across + column) * GATHERS + k;
        const places = Math.min(wide, across - column);
        let sum = 0;
        for (let step = 0; step < places; step++) sum += what[at + step * GATHERS] as number;
        what[at] = sum / places;
      }
}
