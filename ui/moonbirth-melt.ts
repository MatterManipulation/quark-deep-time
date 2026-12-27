import { pixelArt } from "@matter/ui";
import { BESIDE, type Bodies, type createImpact, melted, shapeToward } from "./moonbirth-impact.ts";
import { type Inks, TONES } from "./moonbirth-inks.ts";
import { noise3 } from "./moonbirth-maps.ts";
import type { Hides } from "./moonbirth-ring.ts";
import type { Moment } from "./moonbirth-story.ts";
import { THEIAS } from "./moonbirth-table.ts";
import { clamp, type Vector, type View } from "./moonbirth-view.ts";
import { smooth } from "./scene-noise.ts";
import { keep, type Steps } from "./steps.ts";

/** Grains to a body of the run, on a stage of so many pixels and more, on the least of others, and
 * on a small one, where the whole blow is no wider than a few hundred pixels. */
const [GRAINS, FEWEST, FEW] = [60, 22, 10];
const FULL = 480_000;
/** What a grain hides, in square radii of the Earth. */
const HIDES = 0.011;
/** This share of the grains are smoke: puffs so wide, in radii of the Earth, that hide so many
 * times as much. */
const SMOKE = 0.09;
const [PUFF, THICK] = [0.055, 12];
/** Grains gone through at a step. */
const MANY = 800;
/** Slices the picture is cut into by how far off things are, so that near hides far. */
const SLICES = 512;
/** Where melt gathers as it is drawn out: how finely, coarse and fine, and how far it goes to. */
const WEBS = [
  { fine: 9, goes: 0.0062 },
  { fine: 23, goes: 0.0011 },
] as const;
/** How far apart the drops lay that a sheet breaks up into. */
const DROPS = 0.03;
/** How far apart bodies lay at most: of the Earth's, only those that leave it are known. */
const WIDEST = 0.085;
/** How far rock is drawn out before it is only drops, each on a way of its own. */
const TORN = 5;
/** Pixels to a knot of the net that tells how thick the grains lie, and between how much and how
 * much they go from lonely to a crowd. */
const MESH = 14;
const [LONELY, CROWD] = [0.12, 1.1];
/** More of them than this side by side look no thicker. */
const FULLEST = 4;
/** Pixels to a knot of the glow a side. */
const GLOW = 8;
/** The longest a grain is drawn, in pixels. */
const LONGEST = 12;
/** Numbers kept of a pixel: red, green, blue, and how much shines through. */
const KINDS = 4;

type Turned = readonly [number, number, number, number, number, number, number, number, number];

/** Light the melt casts on what stands near: from where, and how strong. */
export interface Lamp {
  at: Vector;
  power: number;
}

/** What the blow throws out, as grains of melt and vapour that shine and hide what is behind
 * them. Each is carried and drawn out as the run's bodies about it are, so sheets thin into
 * strings and strings break into drops where the run says so. */
export function createMelt(
  inks: Inks,
  run: ReturnType<typeof createImpact>,
  width: number,
  height: number,
  small: boolean,
  hit: Vector,
) {
  const { heat, lights } = inks;
  const { rows, beside, body } = run;
  const per = small
    ? FEW
    : Math.max(FEWEST, Math.round(GRAINS * Math.min(1, (width * height) / FULL)));
  const count = rows * per;
  // Before the Earth's middle and behind it, for it hides the one and not the other.
  const layers = [0, 1].map(() => new Float32Array(width * height * KINDS));
  const [wide, high] = [Math.ceil(width / GLOW) + 1, Math.ceil(height / GLOW) + 1];
  const glow = new Float32Array(wide * high * 3);
  const [across, down] = [Math.ceil(width / MESH) + 2, Math.ceil(height / MESH) + 2];
  const crowd = new Float32Array(across * down);
  /** The same, evened out. */
  const wider = new Float32Array(across * down);
  let any = false;

  // How the places of those beside a body tell how the rock about it is drawn out.
  const tells = new Float32Array(rows * BESIDE * 3);
  const stood = new Float32Array(rows);
  /** How far round the Earth each lay from where it was struck; the other world's are at once
   * free. */
  const round = new Float32Array(rows).fill(-9);
  const apart = new Float32Array(rows);
  // Of each grain: the two bodies it goes with, how much with the second, and where it lay from
  // each in its world: as rock, once gathered into webs, and once gathered into drops.
  const other = new Uint16Array(count);
  const share = new Float32Array(count);
  const lay = new Float32Array(count * 3);
  const web = new Float32Array(count * 3);
  const drop = new Float32Array(count * 3);
  const own = new Float32Array(count);
  const inner = new Float32Array(count);
  const within = new Float32Array(count);

  /** Works out all that is the same at every time. */
  const made = keep(function* () {
    for (let r = 0; r < rows; r++) {
      if (r % 100 === 0) yield;
      let [xx, xy, xz, yy, yz, zz, sum] = [0, 0, 0, 0, 0, 0, 0];
      for (let k = 0; k < BESIDE; k++) {
        const n = beside[r * BESIDE + k] as number;
        const x = (body[n * 3] as number) - (body[r * 3] as number);
        const y = (body[n * 3 + 1] as number) - (body[r * 3 + 1] as number);
        const z = (body[n * 3 + 2] as number) - (body[r * 3 + 2] as number);
        xx += x * x;
        xy += x * y;
        xz += x * z;
        yy += y * y;
        yz += y * z;
        zz += z * z;
        sum += Math.sqrt(x * x + y * y + z * z);
      }
      apart[r] = Math.min(WIDEST, sum / BESIDE);
      stood[r] = sum / BESIDE;
      const [x0, y0, z0] = [
        body[r * 3] as number,
        body[r * 3 + 1] as number,
        body[r * 3 + 2] as number,
      ];
      if (r >= THEIAS)
        round[r] = Math.acos((x0 * hit[0] + y0 * hit[1] + z0 * hit[2]) / Math.hypot(x0, y0, z0));
      const least = 0.06 * (xx + yy + zz);
      xx += least;
      yy += least;
      zz += least;
      const [a, b, c] = [yy * zz - yz * yz, xz * yz - xy * zz, xy * yz - xz * yy];
      const [d, e, f] = [xx * zz - xz * xz, xy * xz - xx * yz, xx * yy - xy * xy];
      const all = xx * a + xy * b + xz * c;
      for (let k = 0; k < BESIDE; k++) {
        const n = beside[r * BESIDE + k] as number;
        const x = (body[n * 3] as number) - (body[r * 3] as number);
        const y = (body[n * 3 + 1] as number) - (body[r * 3 + 1] as number);
        const z = (body[n * 3 + 2] as number) - (body[r * 3 + 2] as number);
        tells.set(
          [
            (a * x + b * y + c * z) / all,
            (b * x + d * y + e * z) / all,
            (c * x + e * y + f * z) / all,
          ],
          (r * BESIDE + k) * 3,
        );
      }
    }
    const next = pixelArt.seeded(0x3e17);
    const hashed = pixelArt.hash;
    for (let n = 0; n < count; n++) {
      if (n % 200 === 0) yield;
      const r = Math.floor(n / per);
      const far = 0.72 * (apart[r] as number) * Math.cbrt(next());
      const up = next() * 2 - 1;
      const turn = next() * 2 * Math.PI;
      const flat = Math.sqrt(1 - up * up);
      const x = (body[r * 3] as number) + far * flat * Math.cos(turn);
      const y = (body[r * 3 + 1] as number) + far * flat * Math.sin(turn);
      const z = (body[r * 3 + 2] as number) + far * up;
      let [nearest, two] = [Number.POSITIVE_INFINITY, r];
      for (let k = 0; k < BESIDE; k++) {
        const b = beside[r * BESIDE + k] as number;
        const off =
          (x - (body[b * 3] as number)) ** 2 +
          (y - (body[b * 3 + 1] as number)) ** 2 +
          (z - (body[b * 3 + 2] as number)) ** 2;
        if (off < nearest) [nearest, two] = [off, b];
      }
      other[n] = two;
      share[n] = (far * far) / (far * far + nearest + 1e-9);
      own[n] = next();
      lay.set([x, y, z], n * 3);
      // Rock about to part gathers toward where chance made it a little thicker.
      let [wx, wy, wz] = [x, y, z];
      for (const { fine, goes } of WEBS) {
        const [p, q, s] = [x * fine + 40, y * fine + 40, z * fine + 40];
        const here = noise3(p, q, s);
        const by = (goes * fine) / 0.08;
        wx += by * (noise3(p + 0.08, q, s) - here);
        wy += by * (noise3(p, q + 0.08, s) - here);
        wz += by * (noise3(p, q, s + 0.08) - here);
      }
      web.set([wx, wy, wz], n * 3);
      const [i, j, l] = [Math.floor(x / DROPS), Math.floor(y / DROPS), Math.floor(z / DROPS)];
      let least = Number.POSITIVE_INFINITY;
      for (let k = 0; k < 27; k++) {
        const [u, v, w] = [i + (k % 3) - 1, j + (((k / 3) | 0) % 3) - 1, l + ((k / 9) | 0) - 1];
        const key = (u + 64) * 16384 + (v + 64) * 128 + w + 64;
        const [dx, dy, dz] = [
          (u + hashed(key, 1)) * DROPS,
          (v + hashed(key, 2)) * DROPS,
          (w + hashed(key, 3)) * DROPS,
        ];
        const off = (x - dx) ** 2 + (y - dy) ** 2 + (z - dz) ** 2;
        if (off >= least) continue;
        least = off;
        const keeps = 0.05 + 0.35 * (own[n] as number) ** 6;
        drop[n * 3] = dx + (x - dx) * keeps;
        drop[n * 3 + 1] = dy + (y - dy) * keeps;
        drop[n * 3 + 2] = dz + (z - dz) * keeps;
      }
      // The other world was cooler toward its face; of the Earth only its skin comes along.
      inner[n] = r < THEIAS ? 1 - Math.min(1, Math.hypot(x, y, z) / 0.54) ** 3 : 0.45;
      inner[n] = (inner[n] as number) + 1.5 * (noise3(x * 6 + 9, y * 6 + 9, z * 6 + 9) - 0.5);
      within[n] = r < THEIAS ? x * hit[0] + y * hit[1] + z * hit[2] + 0.55 : -1;
    }
  });

  const flows = new Float32Array(rows * 9);
  const drawn = new Float32Array(rows);
  /** How far over the ground each body is. */
  const heights = new Float32Array(rows);
  /** Which way it is drawn out most, as far as one step has become. */
  const along = new Float32Array(rows * 3);
  const order = new Uint32Array(count);
  const slices = new Uint32Array(SLICES + 1);
  // Of each grain as the eye sees it: where, how far to its other end, how wide, how hot, how
  // much it hides, and in which slice and layer.
  const seen = new Float32Array(count * 7);
  const slice = new Uint16Array(count);

  return {
    /** What is the same at every time, which can be made ahead. */
    ahead: made.steps,
    clear() {
      any = false;
    },
    /** Lays all grains as the eye sees them, and tells what light they throw. */
    *lay(
      { places, tones }: Bodies,
      view: View,
      shape: Float32Array,
      time: number,
      now: Moment,
      wave: number,
      hidden: Hides,
    ): Steps<Lamp[]> {
      yield* made.steps();
      any = true;
      // How the rock about each body is drawn out: what one step in its world has become.
      for (let r = 0; r < rows; r++) {
        if (r % 700 === 0) yield;
        const [x, y, z] = [
          places[r * 3] as number,
          places[r * 3 + 1] as number,
          places[r * 3 + 2] as number,
        ];
        const at = r * 9;
        flows.fill(0, at, at + 9);
        let far = 0;
        for (let k = r * BESIDE; k < r * BESIDE + BESIDE; k++) {
          const n = (beside[k] as number) * 3;
          const dx = (places[n] as number) - x;
          const dy = (places[n + 1] as number) - y;
          const dz = (places[n + 2] as number) - z;
          far += Math.sqrt(dx * dx + dy * dy + dz * dz);
          for (let c = 0; c < 3; c++) {
            const tell = tells[k * 3 + c] as number;
            flows[at + c] = (flows[at + c] as number) + dx * tell;
            flows[at + 3 + c] = (flows[at + 3 + c] as number) + dy * tell;
            flows[at + 6 + c] = (flows[at + 6 + c] as number) + dz * tell;
          }
        }
        const off = Math.sqrt(x * x + y * y + z * z);
        heights[r] = off > 2.2 ? 1 : off - shapeToward(shape, x, y, z);
        const long = far / BESIDE / (stood[r] as number);
        drawn[r] = long;
        // Where those beside it have gone every way, they no longer tell what lies between.
        const less = Math.min(1, (TORN / long) ** 2);
        for (let k = at; k < at + 9; k++) flows[k] = (flows[k] as number) * less;
        const f = flows.subarray(at, at + 9) as unknown as Turned;
        let [vx, vy, vz] = [0.5, 0.6, 0.62];
        for (let k = 0; ; k++) {
          const wx = f[0] * vx + f[1] * vy + f[2] * vz;
          const wy = f[3] * vx + f[4] * vy + f[5] * vz;
          const wz = f[6] * vx + f[7] * vy + f[8] * vz;
          if (k === 3) {
            along.set([wx, wy, wz], r * 3);
            break;
          }
          vx = f[0] * wx + f[3] * wy + f[6] * wz;
          vy = f[1] * wx + f[4] * wy + f[7] * wz;
          vz = f[2] * wx + f[5] * wy + f[8] * wz;
          const size = Math.sqrt(vx * vx + vy * vy + vz * vz) + 1e-9;
          vx /= size;
          vy /= size;
          vz /= size;
        }
      }
      yield;
      const { turn, earth, lens } = view;
      const [[a0, a1, a2], [b0, b1, b2], [c0, c1, c2]] = turn;
      const limb = earth[2] - 1 / earth[2];
      const [nearest, farthest] = [earth[2] - 5, earth[2] + 5];
      const hides = HIDES / per;
      const late = smooth(2.6, 6.5, time);
      const [leaves, left] = [0.015 + 0.32 * late, 0.13 + 0.85 * late];
      const first = smooth(1.5, 0.5, time);
      const cell = 0.7 / Math.cbrt(per);
      const fades = smooth(4, 5.8, time);
      // It cools and settles into the plane it goes round in.
      const flat = 1 - 0.85 * smooth(3.3, 5.8, time);
      const embers = 0.46 * smooth(4.2, 6, time);
      slices.fill(0);
      crowd.fill(0);
      const lamps = [0, 0, 0, 0, 0, 0, 0, 0];
      for (let n = 0; n < count; n++) {
        if (n % MANY === 0) yield;
        slice[n] = SLICES;
        const free = melted(within[n] as number, time);
        if (free <= 0) continue;
        const r = (n / per) | 0;
        // Ground stays where it is until the shock has come by.
        const loose = smooth(0.15, 0.5, wave - (round[r] as number));
        if (loose <= 0) continue;
        const two = other[n] as number;
        const s = share[n] as number;
        const long = (drawn[r] as number) * (1 - s) + (drawn[two] as number) * s;
        const o = n * 3;
        const webbed = smooth(1.15, 2.6, long);
        const dropped = smooth(3.4, 9, long + 2 * ((own[n] as number) - 0.5));
        const [asRock, asWeb] = [(1 - webbed) * (1 - dropped), webbed * (1 - dropped)];
        const qx =
          (lay[o] as number) * asRock + (web[o] as number) * asWeb + (drop[o] as number) * dropped;
        const qy =
          (lay[o + 1] as number) * asRock +
          (web[o + 1] as number) * asWeb +
          (drop[o + 1] as number) * dropped;
        const qz =
          (lay[o + 2] as number) * asRock +
          (web[o + 2] as number) * asWeb +
          (drop[o + 2] as number) * dropped;
        // Where it is: carried by each of its two bodies, and between the two.
        let px = 0;
        let py = 0;
        let pz = 0;
        for (let side = 0; side < 2; side++) {
          const m = side ? two : r;
          const w = side ? s : 1 - s;
          const f = m * 9;
          const x = qx - (body[m * 3] as number);
          const y = qy - (body[m * 3 + 1] as number);
          const z = qz - (body[m * 3 + 2] as number);
          px +=
            w *
            ((places[m * 3] as number) +
              (flows[f] as number) * x +
              (flows[f + 1] as number) * y +
              (flows[f + 2] as number) * z);
          py +=
            w *
            ((places[m * 3 + 1] as number) +
              (flows[f + 3] as number) * x +
              (flows[f + 4] as number) * y +
              (flows[f + 5] as number) * z);
          pz +=
            w *
            ((places[m * 3 + 2] as number) +
              (flows[f + 6] as number) * x +
              (flows[f + 7] as number) * y +
              (flows[f + 8] as number) * z);
        }
        const off = Math.sqrt(px * px + py * py + pz * pz);
        // What seems to rise where its bodies stay low is none of theirs.
        const rises = (heights[r] as number) * (1 - s) + (heights[two] as number) * s;
        const lifted = off > 2.2 ? 1 : off - shapeToward(shape, px, py, pz);
        const risen = smooth(leaves, left, lifted) * smooth(0.12, 0.05, lifted - 1.5 * rises);
        if (risen <= 0) continue;
        pz *= 1 + (flat - 1) * smooth(1.2, 1.9, off);
        const z = c0 * px + c1 * py + c2 * pz + earth[2];
        if (z < 0.6) continue;
        const scale = lens / z;
        const cx = a0 * px + a1 * py + a2 * pz + earth[0];
        const cy = b0 * px + b1 * py + b2 * pz + earth[1];
        if (hidden(cx, cy, z)) continue;
        const x = cx * scale + width / 2;
        const y = height / 2 - cy * scale;
        // Drawn out as the rock about it is.
        const [i, j] = [r * 3, two * 3];
        const [vx, vy, vz] = [along[i] as number, along[i + 1] as number, along[i + 2] as number];
        const [wx, wy, wz] = [along[j] as number, along[j + 1] as number, along[j + 2] as number];
        const same = vx * wx + vy * wy + vz * wz < 0 ? -s : s;
        const kept = (1 - dropped) * cell * (apart[r] as number);
        const ux = (vx * (1 - s) + wx * same) * kept;
        const uy = (vy * (1 - s) + wy * same) * kept;
        const uz = (vz * (1 - s) + wz * same) * kept;
        const lx = (a0 * ux + a1 * uy + a2 * uz) * scale;
        const ly = -(b0 * ux + b1 * uy + b2 * uz) * scale;
        if (x < -LONGEST || y < -LONGEST || x >= width + LONGEST || y >= height + LONGEST) continue;
        // White gold by the wound and wherever the inside of a world lies open; the longer it is
        // drawn out, the more of its heat is gone.
        const hot = (tones[r] as number) * (1 - s) + (tones[two] as number) * s;
        const close = smooth(2.6, 1.05, off);
        const inside = inner[n] as number;
        const stirred = smooth(0, 1.6, time);
        const smoke = (own[n] as number) < SMOKE;
        // Where the two worlds are pressed together, first of all.
        const pressed =
          first * smooth(0.5, 0.1, Math.abs(px * hit[0] + py * hit[1] + pz * hit[2] - 1.02));
        const bright =
          (0.16 +
            0.5 * hot +
            0.46 * close * close * (1 - 0.6 * late) +
            0.26 * inside * stirred +
            0.1 * webbed) *
            (0.4 + 0.6 * Math.max(stirred, hot)) -
          0.24 * smooth(1.8, 6, long) +
          pressed * (0.1 + 0.3 * inside + 0.16 * ((own[n] as number) - 0.5)) +
          (smoke ? 0 : 0.2 * (own[n] as number) ** 9 * (1 - 0.5 * late));
        // Where they first touch, it burns from white gold to ember within a hand's breadth.
        const patchy = 0.74 + 0.75 * inside - 0.3 * smooth(0.02, 0.5, within[n] as number);
        const early = bright * (1 - first) + first * Math.min(0.97, bright * patchy);
        // What streams off on orbits of its own is still aglow.
        const tone = Math.max(early, embers * (0.75 + 0.5 * (own[n] as number)));
        const t = n * 7;
        seen[t] = x;
        seen[t + 1] = y;
        seen[t + 2] = lx;
        seen[t + 3] = ly;
        seen[t + 4] = smoke
          ? PUFF * scale * (1 - 0.35 * first) * (0.6 + 6 * (own[n] as number))
          : 0.004 * scale * (1 + 0.8 * dropped * (own[n] as number) ** 12 * (1 - late));
        seen[t + 5] = clamp(tone);
        seen[t + 6] =
          hides *
          (smoke ? THICK : 1) *
          scale *
          scale *
          (1 - fades) *
          free *
          risen *
          (smoke ? Math.max(1 - smooth(2, 4.5, long), 0.35 * late) * (1 - 0.4 * first) : 1);
        among(x, y, (seen[t + 6] as number) / MESH ** 2);
        const back = z > limb ? 1 : 0;
        const deep = clamp((z - nearest) / (farthest - nearest));
        const cut = (deep * (SLICES - 1)) | 0;
        slice[n] = cut + (back << 15);
        slices[cut + 1] = (slices[cut + 1] as number) + 1;
        const power = clamp(tone) ** 3;
        const l = off < 2 ? 0 : 4;
        lamps[l] = (lamps[l] as number) + power * cx;
        lamps[l + 1] = (lamps[l + 1] as number) + power * cy;
        lamps[l + 2] = (lamps[l + 2] as number) + power * z;
        lamps[l + 3] = (lamps[l + 3] as number) + power;
      }
      yield;
      for (let k = 0; k < crowd.length; k++) {
        let sum = 0;
        for (const row of [-across, 0, across])
          for (let b = -1; b <= 1; b++) sum += Math.min(FULLEST, crowd[k + row + b] ?? 0);
        wider[k] = sum / 9;
      }
      for (let k = 0; k < SLICES; k++)
        slices[k + 1] = (slices[k + 1] as number) + (slices[k] as number);
      const total = slices[SLICES] as number;
      for (let n = count - 1; n >= 0; n--) {
        if (slice[n] === SLICES) continue;
        const cut = ((slice[n] as number) & 0x7fff) + 1;
        const to = (slices[cut] as number) - 1;
        slices[cut] = to;
        order[to] = n;
      }
      for (const layer of layers) {
        yield;
        layer.fill(0);
        for (let p = 3; p < layer.length; p += KINDS) layer[p] = 1;
      }
      // What the Sun lights of it, more when it shines through it.
      const dusty = 0.05 + 0.08 * Math.max(0, now.sun[2]);
      for (let k = 0; k < total; k++) {
        if (k % MANY === 0) yield;
        const n = order[k] as number;
        const layer = layers[(slice[n] as number) >> 15] as Float32Array;
        const t = n * 7;
        const r = Math.max(0.5, seen[t + 4] as number);
        // One that has flown off by itself is a spark: short, faint and cooling. Smoke needs others.
        const alone = smooth(CROWD, LONELY, among(seen[t] as number, seen[t + 1] as number));
        if (r > 2 && alone > 0.98) continue;
        const short = 1 - 0.72 * alone;
        const [lx, ly] = [(seen[t + 2] as number) * short, (seen[t + 3] as number) * short];
        const reach = Math.min(LONGEST, Math.sqrt(lx * lx + ly * ly));
        const dabs = r > 2 ? 1 : 1 + ((reach / r) | 0);
        // Nothing shows behind what is thick already.
        const x0 = Math.max(0, Math.min(width - 1, seen[t] as number)) | 0;
        const y0 = Math.max(0, Math.min(height - 1, seen[t + 1] as number)) | 0;
        if (r <= 2 && (layer[(y0 * width + x0) * KINDS + 3] as number) < 0.01) continue;
        const area = dabs * Math.PI * r * r;
        const faint = r > 2 ? (1 - alone) ** 2 : 1 - 0.72 * alone;
        const covers = 1 - Math.exp((-(seen[t + 6] as number) * faint) / area);
        const h = ((TONES * (seen[t + 5] as number) * (1 - 0.3 * alone)) | 0) * 3;
        const [red, green, blue] = [
          (heat[h] as number) + dusty * lights.rock[0],
          (heat[h + 1] as number) + dusty * lights.rock[1],
          (heat[h + 2] as number) + dusty * lights.rock[2],
        ];
        for (let k = 0; k < dabs; k++) {
          const by = dabs > 1 ? k / (dabs - 1) - 0.5 : 0;
          const x = (seen[t] as number) + lx * by - 0.5;
          const y = (seen[t + 1] as number) + ly * by - 0.5;
          const left = Math.max(0, Math.ceil(x - r - 0.5));
          const right = Math.min(width - 1, Math.floor(x + r + 0.5));
          const low = Math.min(height - 1, Math.floor(y + r + 0.5));
          for (let j = Math.max(0, Math.ceil(y - r - 0.5)); j <= low; j++)
            for (let i = left; i <= right; i++) {
              const q = (i - x) * (i - x) + (j - y) * (j - y);
              // Smoke thins toward its edge; a grain has none.
              const w =
                r > 2
                  ? q < r * r
                    ? 2 * (1 - q / r / r) ** 2
                    : 0
                  : Math.min(1, r + 0.5 - Math.sqrt(q));
              if (w <= 0) continue;
              const p = (j * width + i) * KINDS;
              const through = layer[p + 3] as number;
              if (through < 0.01) continue;
              const a = covers * w;
              const adds = through * a;
              layer[p] = (layer[p] as number) + adds * red;
              layer[p + 1] = (layer[p + 1] as number) + adds * green;
              layer[p + 2] = (layer[p + 2] as number) + adds * blue;
              layer[p + 3] = through * (1 - a);
            }
        }
      }
      yield;
      yield* shine();
      return [0, 4].map((l) => {
        const power = lamps[l + 3] as number;
        const all = Math.max(1e-6, power);
        return {
          at: [
            (lamps[l] as number) / all,
            (lamps[l + 1] as number) / all,
            (lamps[l + 2] as number) / all,
          ],
          power: (power / count) * 26 * (1 - fades),
        };
      });
    },
    /** How thick the grains stand about a place of the picture. */
    about: (x: number, y: number) => among(x, y, 0, wider),
    /** Lays what is behind the Earth under a row of light, before the Earth is painted. */
    behind(light: Float32Array, y: number) {
      if (any) over(light, y, layers[1] as Float32Array);
    },
    /** Lays what is before it over the row, and the glow of the vapour about it all. */
    before(light: Float32Array, y: number, deep: Float32Array) {
      if (!any) return;
      over(light, y, layers[0] as Float32Array);
      const v = y / GLOW;
      const j = v | 0;
      const b = v - j;
      for (let x = 0; x < width; x++) {
        const u = x / GLOW;
        const i = u | 0;
        const a = u - i;
        const p = (j * wide + i) * 3;
        const much = (deep[x] as number) < Number.POSITIVE_INFINITY ? 0.45 : 1;
        for (let c = 0; c < 3; c++) {
          const top = (glow[p + c] as number) * (1 - a) + (glow[p + 3 + c] as number) * a;
          const low =
            (glow[p + wide * 3 + c] as number) * (1 - a) +
            (glow[p + wide * 3 + 3 + c] as number) * a;
          light[x * 3 + c] = (light[x * 3 + c] as number) + much * (top + (low - top) * b);
        }
      }
    },
  };

  /** How thick the grains lie about a place, after adding so much there. */
  function among(x: number, y: number, much = 0, net = crowd): number {
    const u = Math.max(0, Math.min(across - 1.01, x / MESH));
    const v = Math.max(0, Math.min(down - 1.01, y / MESH));
    const [i, j] = [u | 0, v | 0];
    let sum = 0;
    for (let k = 0; k < 4; k++) {
      const w = (k & 1 ? u - i : 1 - u + i) * (k & 2 ? v - j : 1 - v + j);
      const at = (j + (k >> 1)) * across + i + (k & 1);
      if (much) net[at] = (net[at] as number) + w * much;
      sum += w * (net[at] as number);
    }
    return sum;
  }

  function over(light: Float32Array, y: number, layer: Float32Array) {
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * KINDS;
      const through = layer[p + 3] as number;
      if (through === 1) continue;
      for (let c = 0; c < 3; c++)
        light[x * 3 + c] = (light[x * 3 + c] as number) * through + (layer[p + c] as number);
    }
  }

  /** Spreads the light of the grains into the vapour about them: much of it close by, some far. */
  function* shine(): Steps<void> {
    const from = new Float32Array(wide * high * 3);
    for (const layer of layers)
      for (let y = 0; y < height; y++) {
        if (y % 40 === 0) yield;
        for (let x = 0; x < width; x++) {
          const p = (y * width + x) * KINDS;
          if (layer[p + 3] === 1) continue;
          const to = (((y / GLOW + 0.5) | 0) * wide + ((x / GLOW + 0.5) | 0)) * 3;
          for (let c = 0; c < 3; c++)
            from[to + c] = (from[to + c] as number) + (layer[p + c] as number) / GLOW ** 2;
        }
      }
    glow.fill(0);
    for (const [half, much] of [
      [1, 0.1],
      [4, 0.12],
      [11, 0.13],
    ] as const) {
      yield;
      for (let pass = 0; pass < 2; pass++) {
        blur(from, 3, wide, wide * 3, high, half);
        blur(from, wide * 3, high, 3, wide, half);
      }
      for (let k = 0; k < glow.length; k++)
        glow[k] = (glow[k] as number) + much * (from[k] as number);
    }
  }
}

/** Evens out `lines` lines of `long` places, `step` numbers apart, each with `half` to either
 * side. Three numbers a place. */
function blur(
  all: Float32Array,
  step: number,
  long: number,
  next: number,
  lines: number,
  half: number,
) {
  const line = new Float32Array(long);
  for (let l = 0; l < lines; l++)
    for (let c = 0; c < 3; c++) {
      const at = l * next + c;
      for (let k = 0; k < long; k++) line[k] = all[at + k * step] as number;
      let sum = 0;
      for (let k = 0; k < half; k++) sum += line[k] ?? 0;
      for (let k = 0; k < long; k++) {
        sum += (line[k + half] ?? 0) - (line[k - half - 1] ?? 0);
        all[at + k * step] = sum / (2 * half + 1);
      }
    }
}
