import { BESIDE, type Bodies, type createImpact, melted } from "./moonbirth-impact.ts";
import { type Inks, TONES } from "./moonbirth-inks.ts";
import { grained, type Maps, noise3, spot, unfold } from "./moonbirth-maps.ts";
import {
  comer,
  dayOn,
  ground,
  groundAt,
  RIM,
  riseOf,
  rockOf,
  sharpness,
  slopeOf,
} from "./moonbirth-moons.ts";
import { MADE, type Moment, STRUCK } from "./moonbirth-story.ts";
import { THEIAS } from "./moonbirth-table.ts";
import { back, clamp, dot, turned, unit, type Vector, type View } from "./moonbirth-view.ts";
import { smooth } from "./scene-noise.ts";
import type { Steps } from "./steps.ts";

/** The flow is gathered on a coarser net than the picture's, so many pixels a mesh: fewer on a
 * stage of few pixels, or its edges would show the meshes. */
const [COARSE, FINE] = [3, 2];
const FEW = 150_000;
/** How much smaller the other world's bodies are set, so that the skin round them all is as wide as
 * the world was. */
const WITHIN = 0.2;
/** How wide a body is in thick rock and where it thins out, in Earth radii. */
const [THICK, THIN] = [0.17, 0.09];
/** How sharply nearer rock hides farther. */
const SHARP = 9;
/** What is gathered at each knot: cover, a sum for the depth, heat, and where the rock lay in its
 * own world. */
const KINDS = 6;
/** How much more cover the edge of the whole world is drawn at: with less it would follow the net's
 * own lines. */
const EVEN = 3;
/** Bodies gathered at a step. */
const MANY = 250;
/** How far apart its bodies come to stand, as a share of how they lay, while they still are rock
 * and when nothing of it is left. */
const [HOLDS, PARTED] = [1.7, 3.4];

/** Where the other world is and how wide, as a ball, and how far that is from where the run has it. */
interface Seat {
  at: Vector;
  wide: number;
  aside: Vector;
}

/** The other world as it is pressed out of shape, until it melts: its bodies under one skin. */
export function createFlow(
  inks: Inks,
  maps: Maps,
  { beside }: ReturnType<typeof createImpact>,
  width: number,
  height: number,
) {
  const { lights, heat } = inks;
  const { read } = maps;
  const mesh = width * height < FEW ? FINE : COARSE;
  const [across, down] = [Math.ceil(width / mesh) + 2, Math.ceil(height / mesh) + 2];
  const net = new Float32Array(across * down * KINDS);
  // The profile of a body's round front, by the square of how far from its middle.
  const FRONT = Float32Array.from({ length: 65 }, (_, k) => Math.sqrt(1 - Math.min(1, k / 64)));
  const HIDES = Float32Array.from(
    { length: 65 },
    (_, k) => Math.exp(SHARP * THICK * ((FRONT[k] as number) - 1)) * (1 - k / 64) ** 2,
  );
  const thick = new Float32Array(THEIAS);
  let any = false;
  let seat: Seat = { at: [0, 0, 1], wide: 1, aside: [0, 0, 0] };
  let lens = 1;
  let lastFar = Number.NaN;
  const [depths, rises, rowU, rowV] = [0, 1, 2, 3].map(() => new Float32Array(width)) as [
    Float32Array,
    Float32Array,
    Float32Array,
    Float32Array,
  ];
  let [lastDeep, near] = [Number.NaN, 0];
  let [lastU, lastV] = [0, 0];

  return {
    /** Whether the flow stands before a place in space, as the eye sees it. */
    hides(x: number, y: number, z: number): boolean {
      if (!any) return false;
      const scale = lens / z / mesh;
      const u = Math.max(0, Math.min(across - 1.01, x * scale + width / 2 / mesh));
      const v = Math.max(0, Math.min(down - 1.01, height / 2 / mesh - y * scale));
      const [i, j] = [u | 0, v | 0];
      const [a, b] = [u - i, v - j];
      const at = (j * across + i) * KINDS;
      const cover = (n: number) => net[at + n * KINDS] as number;
      const all =
        (cover(0) * (1 - a) + cover(1) * a) * (1 - b) +
        (cover(across) * (1 - a) + cover(across + 1) * a) * b;
      return all > 0.5 && (net[at + 1] as number) < z;
    },
    clear() {
      any = false;
    },
    /** Gathers the bodies as the eye sees them, all moved aside to where the ball comes. */
    *lay(
      { count, places, tones, body }: Bodies,
      view: View,
      hit: Vector,
      time: number,
      comes: Seat,
    ): Steps<void> {
      const within = WITHIN * smooth(0.9, -0.3, time);
      any = true;
      seat = comes;
      net.fill(0);
      const [ex, ey, ez] = view.earth;
      const earth = [ex + comes.aside[0], ey + comes.aside[1], ez + comes.aside[2]] as const;
      near = earth[2];
      const rows = count / 4;
      // How far apart those that lay together have come, and so how much of a body is left there.
      for (let r = 0; r < THEIAS; r++) {
        let [far, lay] = [0, 0];
        for (let k = r * BESIDE; k < r * BESIDE + BESIDE; k++) {
          const n = beside[k] as number;
          let [now, once] = [0, 0];
          for (let w = 0; w < 3; w++) {
            now += ((places[n * 3 + w] as number) - (places[r * 3 + w] as number)) ** 2;
            once += ((body[n * 3 + w] as number) - (body[r * 3 + w] as number)) ** 2;
          }
          far += Math.sqrt(now);
          lay += Math.sqrt(once);
        }
        thick[r] = smooth(PARTED, HOLDS, far / lay);
      }
      yield;
      const { turn } = view;
      lens = view.lens;
      const [[a0, a1, a2], [b0, b1, b2], [c0, c1, c2]] = turn;
      for (let n = 0; n < count; n++) {
        if (n % MANY === 0) yield;
        if (n % rows >= THEIAS) continue;
        const lies = [body[n * 3], body[n * 3 + 1], body[n * 3 + 2]] as unknown as Vector;
        const whole = 1 - melted(dot(lies, hit) + 0.55, time);
        if (whole <= 0) continue;
        const px = (places[n * 3] as number) - within * (body[n * 3] as number);
        const py = (places[n * 3 + 1] as number) - within * (body[n * 3 + 1] as number);
        const pz = (places[n * 3 + 2] as number) - within * (body[n * 3 + 2] as number);
        const z = c0 * px + c1 * py + c2 * pz + earth[2];
        if (z < 0.5) continue;
        const scale = lens / z / mesh;
        const x = (a0 * px + a1 * py + a2 * pz + earth[0]) * scale + width / 2 / mesh;
        const y = height / 2 / mesh - (b0 * px + b1 * py + b2 * pz + earth[1]) * scale;
        const holds = thick[n % rows] as number;
        if (holds <= 0) continue;
        const wide = (THIN + (THICK - THIN) * holds) * (0.4 + 0.6 * whole);
        const r = Math.max(0.75, wide * scale);
        const [x0, x1] = [Math.max(0, Math.ceil(x - r)), Math.min(across - 1, Math.floor(x + r))];
        const [y0, y1] = [Math.max(0, Math.ceil(y - r)), Math.min(down - 1, Math.floor(y + r))];
        if (x0 > x1 || y0 > y1) continue;
        const own = Math.exp(-SHARP * (z - wide - near));
        const per = 64 / (r * r);
        const tone = tones[n] as number;
        for (let j = y0; j <= y1; j++) {
          const v = (j - y) * (j - y);
          for (let i = x0; i <= x1; i++) {
            const q = (v + (i - x) * (i - x)) * per;
            if (q >= 64) continue;
            const w = own * (HIDES[q | 0] as number);
            const at = (j * across + i) * KINDS;
            net[at] = (net[at] as number) + (1 - q / 64) ** 2;
            net[at + 1] = (net[at + 1] as number) + w;
            net[at + 2] = (net[at + 2] as number) + w * tone;
            net[at + 3] = (net[at + 3] as number) + w * (body[n * 3] as number);
            net[at + 4] = (net[at + 4] as number) + w * (body[n * 3 + 1] as number);
            net[at + 5] = (net[at + 5] as number) + w * (body[n * 3 + 2] as number);
          }
        }
      }
      yield;
      // From sums to what they are of.
      for (let at = 0; at < net.length; at += KINDS) {
        const sum = net[at + 1] as number;
        if (sum <= 0) continue;
        for (let k = 2; k < KINDS; k++) net[at + k] = (net[at + k] as number) / sum;
        net[at + 1] = near - Math.log(sum) / SHARP;
      }
      // The skin of a melt is drawn smooth: each knot takes on some of its neighbours.
      for (let pass = 0; pass < 9; pass++) {
        yield;
        for (const step of [KINDS, across * KINDS])
          for (let at = step; at < net.length - step; at += KINDS) {
            const w = net[at] as number;
            if (w <= 0) continue;
            const [l, r] = [net[at - step] as number, net[at + step] as number];
            if (l <= 0 || r <= 0) continue;
            for (let k = 0; k < 3; k++) {
              const own = net[at + k] as number;
              net[at + k] =
                own +
                0.25 * ((net[at + k - step] as number) + (net[at + k + step] as number) - 2 * own);
            }
          }
      }
    },
    /** Adds the flow to a row of light, where nothing nearer stands: `deep` is how far off what
     * is there already is. */
    row(light: Float32Array, y: number, view: View, now: Moment, deep: Float32Array, time: number) {
      if (!any) return;
      const [chips, land] = [maps.chip.get(), maps.land.get()];
      const [sx, sy, sz] = now.sun;
      const stirred = smooth(0.1, 3, time);
      const known = smooth(2.6, 1, time);
      const { earth, turn } = view;
      const [[a0, a1, a2], [b0, b1, b2], [c0, c1, c2]] = turn;
      const pixel = earth[2] / view.lens;
      // How far on the map one pixel is from the next where the world is as it was.
      const even = 900 * pixel;
      const dy = (height / 2 - y - 0.5) / view.lens;
      const v = (y + 0.5) / mesh;
      const j = Math.min(down - 2, Math.floor(v));
      const b = v - j;
      lastDeep = Number.NaN;
      lastFar = Number.NaN;
      let lastRise = Number.NaN;
      // Until it is struck it is the world that came, under the same ground by the same Sun.
      const unhurt = smooth(0.35, -0.2, time);
      const skin = comer(now.hour);
      const toWorld = back(turn);
      const toSun = turned(toWorld, now.sun);
      const [sat, slid] = [seat.at, smooth(STRUCK, MADE, now.hour)];
      const wide = (seat.wide / sat[2]) * view.lens;
      for (let x = 0; x < width; x++) {
        const u = (x + 0.5) / mesh;
        const i = u | 0;
        const a = u - i;
        const p = (j * across + i) * KINDS;
        const [n00, n10, n01, n11] = [
          net[p] as number,
          net[p + KINDS] as number,
          net[p + across * KINDS] as number,
          net[p + across * KINDS + KINDS] as number,
        ];
        const above = depths[x] as number;
        depths[x] = Number.NaN;
        const riseAbove = rises[x] as number;
        rises[x] = Number.NaN;
        if (n00 + n10 + n01 + n11 <= 0) {
          lastDeep = Number.NaN;
          lastRise = Number.NaN;
          continue;
        }
        const w00 = n00 > 0 ? (1 - a) * (1 - b) : 0;
        const w10 = n10 > 0 ? a * (1 - b) : 0;
        const w01 = n01 > 0 ? (1 - a) * b : 0;
        const w11 = n11 > 0 ? a * b : 0;
        const cover = w00 * n00 + w10 * n10 + w01 * n01 + w11 * n11;
        const all = w00 + w10 + w01 + w11;
        const mix = (k: number) =>
          (w00 * (net[p + k] as number) +
            w10 * (net[p + KINDS + k] as number) +
            w01 * (net[p + across * KINDS + k] as number) +
            w11 * (net[p + across * KINDS + KINDS + k] as number)) /
          all;
        const far = mix(1);
        // The ball it takes over from stands as near.
        if (far >= (deep[x] as number) + (slid < 1 ? 0.3 : 0)) {
          lastDeep = Number.NaN;
          lastRise = Number.NaN;
          continue;
        }
        const dx = (x + 0.5 - width / 2) / view.lens;
        const [mx, my, mz] = [mix(3), mix(4), mix(5)];
        unfold(mx, my, mz);
        const [cu, cv] = [spot.u, spot.v];
        // Where the flow has kneaded its rock too finely for a pixel, its grain is lost.
        const run = Number.isNaN(lastDeep) ? even : Math.abs(cu - lastU) + Math.abs(cv - lastV);
        const falling = Number.isNaN(above)
          ? even
          : Math.abs(cu - (rowU[x] as number)) + Math.abs(cv - (rowV[x] as number));
        rowU[x] = cu;
        rowV[x] = cv;
        lastU = cu;
        lastV = cv;
        // Where it is drawn out its cracks would be as wide as slabs; its hot inside shows instead.
        const opens = smooth(0.6, 0.15, Math.min(run, falling) / even);
        const sees = (known * (1 - opens)) / (1 + (run / 2.4) ** 2);
        // Kneaded rock is only lumpy, by where it is in space.
        const [ex, ey, ez] = [dx * far - earth[0], dy * far - earth[1], far - earth[2]];
        const [px, py, pz] = [
          a0 * ex + b0 * ey + c0 * ez,
          a1 * ex + b1 * ey + c1 * ez,
          a2 * ex + b2 * ey + c2 * ez,
        ];
        // On a side that falls away, its fine grain would show as lines of one depth.
        const falls = Number.isNaN(lastFar) ? 1 : 1 / (1 + ((far - lastFar) / pixel / 1.6) ** 2);
        lastFar = far;
        const broad = noise3(px * 5 + 20, py * 5, pz * 5);
        const lumps =
          0.8 * (0.5 + (broad - 0.5) * falls) +
          0.6 * (0.5 + (noise3(px * 14, py * 14 + 9, pz * 14) - 0.5) * falls) +
          falls *
            (0.5 * noise3(px * 43, py * 43, pz * 43) +
              0.6 * noise3(px * 104, py * 104, pz * 104 + 5) -
              0.55) -
          0.7;
        const fine = 0.6 * sees * grained(cu * 2.3, cv * 2.3) + 0.8 * (1 - sees) * lumps;
        // The edge is as ragged as the rock.
        if (cover < 0.5 + 0.2 * fine * (1 - unhurt) + EVEN * unhurt) {
          lastDeep = Number.NaN;
          lastRise = Number.NaN;
          continue;
        }
        const chip = 0.3 + (read(chips.crack, cu, cv) - 0.3) * sees;
        const own = 0.3 + (read(land, cu, cv) - 0.3) * sees;
        const rough = far - 0.03 * fine - 0.05 * Math.min(0.4, chip);
        const [left, up] = [lastDeep, above];
        lastDeep = rough;
        depths[x] = rough;
        const gx = Number.isNaN(left) ? 0 : (rough - left) / pixel;
        const gy = Number.isNaN(up) ? 0 : (rough - up) / pixel;
        const size = Math.sqrt(1 + gx * gx + gy * gy);
        const [nx, ny, nz] = [gx / size, -gy / size, -1 / size];
        const day = Math.max(0, nx * sx + ny * sy + nz * sz);
        const tone = 0.86 * mix(2);
        const seam = 1 - smooth(0.05, 0.3, chip);
        // Under its broken skin all of it is hot by now.
        const inside = Math.max(tone, 0.6 * stirred);
        // Here and there the skin has torn wide open.
        const rift = 1 - Math.abs(2 * (broad * 0.7 + 0.3 * noise3(px * 11, py * 11, pz * 11)) - 1);
        const torn = smooth(0.86, 0.99, rift + 0.05 * fine) * stirred * falls;
        // By the wound it is hottest; far out it has begun to cool.
        const off = Math.sqrt(px * px + py * py + pz * pz);
        const close = smooth(2.3, 1.15, off);
        const seamed = smooth(1.42, 1.18, off);
        const glow = clamp(
          tone * (0.62 + 0.75 * fine) +
            inside * 0.5 * seam * sees +
            stirred * (0.12 + 0.24 * close * close + 0.34 * fine) +
            0.4 * torn * (0.7 + fine) +
            0.55 * opens * known * seamed * (0.75 + fine) +
            (1 - stirred) * 0.62 * seam * sees * smooth(0.52, 0.4, own),
        );
        const lit = day * (0.24 + 0.1 * fine);
        const h = ((TONES * glow) | 0) * 3;
        const at = x * 3;
        let [red, green, blue] = [
          lights.rock[0] * lit + (heat[h] as number),
          lights.rock[1] * lit + (heat[h + 1] as number),
          lights.rock[2] * lit + (heat[h + 2] as number),
        ];
        if (unhurt > 0) {
          // Its ground slides from where the ball had it to where its bodies do.
          const own = Math.hypot(mx, my, mz);
          let past = 0;
          let faces: Vector = [mx / own, my / own, mz / own];
          if (slid < 1) {
            const size = dx * dx + dy * dy + 1;
            const along = (dx * sat[0] + dy * sat[1] + sat[2]) / size;
            const over = along * along - (dot(sat, sat) - seat.wide ** 2) / size;
            past = -over / seat.wide ** 2;
            const t = along - Math.sqrt(Math.max(0, over));
            const was = unit(turned(toWorld, [dx * t - sat[0], dy * t - sat[1], t - sat[2]]));
            faces = unit([
              was[0] + (faces[0] - was[0]) * slid,
              was[1] + (faces[1] - was[1]) * slid,
              was[2] + (faces[2] - was[2]) * slid,
            ]);
          }
          unfold(faces[0], faces[1], faces[2]);
          groundAt(maps, spot.u, spot.v, skin, sharpness(wide));
          const rise = riseOf(skin.scars, 0, wide);
          const day = dayOn(dot(faces, toSun), slopeOf(rise, lastRise, riseAbove, now.sun));
          lastRise = rise;
          rises[x] = rise;
          const rock = day * rockOf();
          const from = ((TONES * clamp(ground.melt)) | 0) * 3;
          const by = unhurt * smooth(0.4, 0.1, tone);
          red += (rock * lights.rock[0] + (heat[from] as number) - red) * by;
          green += (rock * lights.rock[1] + (heat[from + 1] as number) - green) * by;
          blue += (rock * lights.rock[2] + (heat[from + 2] as number) - blue) * by;
          // Past the ball's own rim it grows bit by bit.
          if (past > slid * RIM) continue;
        }
        light[at] = red;
        light[at + 1] = green;
        light[at + 2] = blue;
        deep[x] = far;
      }
    },
  };
}
