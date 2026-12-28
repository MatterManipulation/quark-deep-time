import { pixelArt } from "@matter/ui";
import { ACROSS, AROUND, type Disc, radiusAt } from "./andromeda-disc.ts";
import type { Lying } from "./andromeda-late.ts";
import type { Color, Light } from "./andromeda-light.ts";
import type { Sky } from "./andromeda-sky.ts";
import { sweep } from "./grain.ts";
import { smooth } from "./noise.ts";

const { hash } = pixelArt;
const TURN = Math.PI * 2;

/** The light that falls on each pixel before it is ink: of old stars, of young
 * ones, of lit gas, and the dust in front. */
export interface Plate {
  old: Float32Array;
  young: Float32Array;
  gas: Float32Array;
  dust: Float32Array;
  /** Triangulum's stars, once it falls. */
  stream: Float32Array;
  /** The young among them, once they swing on their own. */
  fresh: Float32Array;
  /** The last dwarf's, and its stream. */
  dwarf: Float32Array;
}
export const makePlate = (count: number): Plate => ({
  old: new Float32Array(count),
  young: new Float32Array(count),
  gas: new Float32Array(count),
  dust: new Float32Array(count),
  stream: new Float32Array(count),
  fresh: new Float32Array(count),
  dwarf: new Float32Array(count),
});

/** How much of each kind of a disc's light shows. */
export interface Strength {
  old: number;
  young: number;
  gas: number;
  dust: number;
}

/** Draws a disc `reach` kiloparsecs to its rim as it lies on the stage, `turned`
 * of a turn on from its picture. */
export function* drawDisc(
  plate: Plate,
  width: number,
  height: number,
  disc: Disc,
  { x: cx, y: cy, scale, a, b, n }: Lying,
  reach: number,
  turned: number,
  strength: Strength,
): Generator<void, void> {
  // How a pixel's step across and down moves over the disc, in reaches.
  const by = 1 / (scale * reach);
  const [px, py] = [by * (a[0] - (a[2] * n[0]) / n[2]), by * (a[1] - (a[2] * n[1]) / n[2])];
  const [qx, qy] = [by * (b[0] - (b[2] * n[0]) / n[2]), by * (b[1] - (b[2] * n[1]) / n[2])];
  // Stars crowd where we look along the disc.
  const gain = 1.15 * Math.sqrt(0.35 / (Math.abs(n[2]) + 0.16));
  const shares = [strength.old / 255, strength.young / 175, strength.gas / 200] as const;
  const dim = (Math.min(1.2, gain * gain) * strength.dust) / 255;
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i++) {
      const [dx, dy] = [x + 0.5 - cx, y + 0.5 - cy];
      const [p, q] = [dx * px + dy * py, dx * qx + dy * qy];
      const r = Math.sqrt(p * p + q * q) + 1e-6;
      if (r >= 1) continue;
      const out = Math.max(1e-4, (r - 0.02) / 0.98);
      const s = out ** (1 / 1.15) * ACROSS;
      const t = (Math.atan2(q, p) / TURN - turned) * AROUND;
      // How much of the picture falls in one pixel, outward and around.
      const deep =
        (s / (1.15 * 0.98 * out)) * ((Math.abs(p * px + q * qx) + Math.abs(p * py + q * qy)) / r);
      const round =
        (AROUND / TURN) * ((Math.abs(p * qx - q * px) + Math.abs(p * qy - q * py)) / (r * r));
      const [spanS, spanT] = [Math.min(40, deep), Math.min(24, round)];
      const [ns, nt] = [
        Math.min(6, Math.max(1, Math.ceil(spanS / 1.6))),
        Math.min(4, Math.max(1, Math.ceil(spanT / 1.8))),
      ];
      let [old, young, gas, dust] = [0, 0, 0, 0];
      for (let k = 0; k < ns; k++) {
        const j = Math.floor(s + ((k + 0.5) / ns - 0.5) * spanS);
        const row = Math.min(ACROSS - 1, Math.max(0, j)) * AROUND;
        for (let m = 0; m < nt; m++) {
          const place = Math.floor(t + ((m + 0.5) / nt - 0.5) * spanT) % AROUND;
          const at = (row + (place < 0 ? place + AROUND : place)) * 4;
          old += disc.light[at] as number;
          young += disc.light[at + 1] as number;
          gas += disc.light[at + 2] as number;
          dust += disc.light[at + 3] as number;
        }
      }
      const share = 1 / (ns * nt);
      plate.old[i] = (plate.old[i] as number) + old * share * gain * shares[0];
      plate.young[i] = (plate.young[i] as number) + young * share * gain * shares[1];
      plate.gas[i] = (plate.gas[i] as number) + gas * share * gain * shares[2];
      plate.dust[i] = (plate.dust[i] as number) + dust * share * dim;
    }
    if (y % 12 === 11) yield;
  }
}

/** Our own disc from within: a road of stars too many to tell apart, thinning
 * out far to each side, the dark dust of its middle before them, and small
 * nebulae along it. */
export function* drawBand(
  plate: Plate,
  width: number,
  height: number,
  band: {
    x: number;
    y: number;
    angle: number;
    wide: number;
    strength: number;
    unit: number;
  },
): Generator<void, void> {
  const [c, s] = [Math.cos(band.angle), Math.sin(band.angle)];
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i++) {
      const [dx, dy] = [x + 0.5 - band.x, y + 0.5 - band.y];
      const across = (dx * -s + dy * c) / band.wide;
      if (across * across > 16) continue;
      const along = (dx * c + dy * s) / band.unit;
      const deep = (across * band.wide) / band.unit;
      const bend = sweep(along * 1.6 + 5, deep * 1.6 + 3, 4, 61) - 0.5;
      const lie = across + 0.5 * bend;
      const clouds = smooth(0.3, 0.72, sweep(along * 3 + bend, deep * 4 + 11, 5, 67));
      const plane = Math.exp(-lie * lie * 1.3);
      const wide = Math.exp(-Math.abs(across) * 1.15);
      // Dust in a hundred small clouds, crowding in the middle, drawn out along it.
      const curl = sweep(along * 7 + 8, deep * 9, 4, 63) - 0.5;
      const lumps = sweep(along * 22 + curl * 1.5, deep * 38 + 50 - curl * 1.5, 5, 73);
      const web =
        1 - Math.abs(2 * sweep(along * 17 + curl * 2, deep * 30 + curl * 2 + 31, 5, 71) - 1);
      const rift = Math.exp(-(((lie + 0.9 * curl + 0.12) / 0.6) ** 2));
      const crowd = 0.35 + 0.65 * smooth(0.3, 0.7, sweep(along * 3.2 + 3, deep * 4, 3, 77));
      const dust =
        rift * crowd * (0.14 + 0.36 * smooth(0.36, 0.8, lumps) + 0.16 * smooth(0.75, 0.98, web));
      // Stars past counting, and among them those near enough to count.
      const [suns, hue] = [hash(x + 7919, y), hash(x, y + 6007)];
      const one = suns > 0.86 ? 0.9 * ((suns - 0.86) / 0.14) ** 5 : 0;
      const grain = 0.8 + 0.35 * suns;
      // Clouds of old suns and clouds of young ones, each its own colour.
      const warm = smooth(0.38, 0.62, sweep(along * 2.6 + 21, deep * 5 + 2, 4, 87));
      const amber = (0.42 * plane + 0.05 * wide) * (0.45 + 0.9 * warm);
      const blue = (0.36 * plane + 0.36 * wide) * (0.6 + 0.7 * clouds) * (1.15 - 0.5 * warm);
      const counted = one * (plane + wide) * band.strength;
      plate.old[i] =
        (plate.old[i] as number) + band.strength * amber * grain + (hue < 0.45 ? counted : 0);
      plate.young[i] =
        (plate.young[i] as number) + band.strength * blue * grain + (hue < 0.45 ? 0 : counted);
      plate.dust[i] = (plate.dust[i] as number) + band.strength * dust * 1.25;
    }
    if (y % 6 === 5) yield;
  }
}

/** Our own band's nebulae: where each lies along and across it, how large it is, in
 * half widths of the stage, and how bright. */
const NEBULAE = [
  [-0.5, -0.2, 0.03, 0.8],
  [-0.33, 0.12, 0.014, 0.6],
  [-0.12, -0.42, 0.02, 0.6],
  [0.03, 0.1, 0.045, 1],
  [0.13, -0.12, 0.012, 0.7],
  [0.3, 0.26, 0.018, 0.55],
  [0.44, -0.16, 0.034, 0.85],
] as const;
/** Draws them: torn clouds, lit from a bright heart, with dark dust across them. */
export function* drawNebulae(
  plate: Plate,
  width: number,
  height: number,
  band: { x: number; y: number; angle: number; wide: number; unit: number },
  strength: number,
): Generator<void, void> {
  const [c, s] = [Math.cos(band.angle), Math.sin(band.angle)];
  for (const [n, [along, across, size, bright]] of NEBULAE.entries()) {
    const [a, o] = [along * band.unit, across * band.wide];
    const [cx, cy] = [band.x + a * c - o * s, band.y + a * s + o * c];
    const reach = Math.max(2, size * band.unit);
    const span = Math.ceil(2.4 * reach);
    for (let j = -span; j <= span; j++)
      for (let i = -span; i <= span; i++) {
        const [x, y] = [Math.floor(cx) + i, Math.floor(cy) + j];
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        const [u, v] = [(x + 0.5 - cx) / reach, (y + 0.5 - cy) / reach];
        const torn = sweep(u * 1.3 + n * 9, v * 1.3 + 5, 5, 163) - 0.5;
        const fine = sweep(u * 3.5 + n * 5 + 3 * torn, v * 3.5 + 9, 4, 167);
        const far = Math.hypot(u, v) * (1 + 1.5 * torn);
        const cloud =
          Math.exp(-((Math.max(0, far) / 0.95) ** 1.7)) * (0.25 + 1.2 * smooth(0.3, 0.72, fine));
        const heart = 1.1 * Math.exp(-((Math.hypot(u + 0.15, v - 0.1) / 0.3) ** 2));
        const rift = smooth(
          0.8,
          0.97,
          1 - Math.abs(2 * sweep(u * 1.1 + 30, v * 1.1 + n * 7, 4, 173) - 1),
        );
        const at = y * width + x;
        plate.gas[at] =
          (plate.gas[at] as number) + strength * bright * (cloud + heart) * (1 - 0.75 * rift);
      }
    yield;
  }
}

/** A small nebula: a bright heart no larger than `size`, and a glow that fades out
 * round it with no edge. */
function bead(
  into: Float32Array,
  width: number,
  height: number,
  x: number,
  y: number,
  size: number,
  bright: number,
) {
  const span = Math.ceil(2.5 + 4 * size);
  for (let j = -span; j <= span; j++)
    for (let i = -span; i <= span; i++) {
      const [px, py] = [Math.floor(x) + i, Math.floor(y) + j];
      if (px < 0 || py < 0 || px >= width || py >= height) continue;
      const far = Math.hypot(px + 0.5 - x, py + 0.5 - y) / (0.45 + size);
      const light = Math.exp(-far * far) + 0.2 * Math.exp(-far / 1.1);
      into[py * width + px] = (into[py * width + px] as number) + bright * light;
    }
}

/** The knots of light on that disc: its clusters, and its nurseries, whose
 * places it hands back. */
export function drawKnots(
  plate: Plate,
  width: number,
  height: number,
  disc: Disc,
  { x: cx, y: cy, scale, a, b, n }: Lying,
  reach: number,
  turned: number,
  burst: number,
  strength: number,
  grain: number,
): [number, number][] {
  const newborn: [number, number][] = [];
  const gain = 1.15 * Math.sqrt(0.35 / (Math.abs(n[2]) + 0.16));
  for (const knot of disc.knots) {
    const lit = smooth(knot.waits - 0.12, knot.waits + 0.12, burst) * strength;
    if (lit < 0.02) continue;
    const out = radiusAt(knot.ring, reach) * scale;
    const angle = (knot.turn + turned) * TURN;
    const [p, q] = [out * Math.cos(angle), out * Math.sin(angle)];
    const [x, y] = [cx + p * a[0] + q * b[0], cy + p * a[1] + q * b[1]];
    if (knot.newborn) newborn.push([x, y]);
    const wide = knot.size * grain;
    const bright = knot.bright * lit * Math.min(1, wide * 1.4) * Math.min(1.3, gain);
    if (knot.newborn) {
      bead(plate.gas, width, height, x, y, 0.8 * wide, 1.5 * bright);
      continue;
    }
    const span = Math.ceil(wide);
    for (let j = -span; j <= span; j++)
      for (let i = -span; i <= span; i++) {
        const [px, py] = [Math.floor(x) + i, Math.floor(y) + j];
        if (px < 0 || py < 0 || px >= width || py >= height) continue;
        const near = 1 - Math.hypot(px + 0.5 - x, py + 0.5 - y) / (wide + 0.6);
        if (near > 0)
          plate.young[py * width + px] =
            (plate.young[py * width + px] as number) + bright * near * 1.3;
      }
  }
  return newborn;
}

/** A round swarm of old stars: a galaxy's heart, or the whole of an old one. */
export interface Swarm {
  /** Its middle, in art pixels, its size, and how flat and which way it lies. */
  x: number;
  y: number;
  size: number;
  flat: number;
  angle: number;
  light: (r: number) => number;
  /** The disc before and behind it: how far toward us the disc comes a pixel
   * across and a pixel down. */
  slopeX: number;
  slopeY: number;
}

/** Turns a plate to ink, row by row. */
export function* develop(
  plate: Plate,
  sky: Sky,
  light: Light,
  swarms: readonly Swarm[],
  veil: { early: number; late: number; arc: number },
  width: number,
  height: number,
  words: Uint32Array,
  /** How old Triangulum's stars have grown, how many of the halo's clusters show
   * (1 as the new galaxy comes together, 2 at last), how many of our own disc's
   * stars are left behind, and how far the outskirts have paled, 0–1. */
  { aged, halo, left, paled }: { aged: number; halo: number; left: number; paled: number },
): Generator<void, void> {
  const { kinds, ink, dark } = light;
  // On paper blue light and gold would cancel out, so there a stream covers what is
  // behind it.
  const covers = dark ? 0 : 3.5;
  // The brightest light on paper is bare paper, and lit gas would be only its outline.
  const inked = dark ? 1 : 0.42;
  /** How blue the dwarf's stream is where it is thickest. */
  const tinted = dark ? 0.4 : 0.22;
  const { young: B, faint: F, gas: S, oxygen: T, night: N, ember: E, wan: D, lilac: L } = kinds;
  const [G, W] = [kinds.old, kinds.cream];
  /** A globular cluster: most are amber, some blue, and a few that come late are great. */
  const clusterAt = (at: number): Color => {
    const by = 0.55 * ((sky.born[at] as number) < 1 ? 1 : 1 + 3 * hash(at, 31) ** 4);
    const [r, g, b] = hash(at, 37) < 0.36 ? kinds.young : kinds.old;
    return [r * by, g * by, b * by];
  };
  const turned = swarms.map((swarm) => [Math.cos(swarm.angle), Math.sin(swarm.angle)] as const);
  for (let y = 0; y < height; y++) {
    for (let x = 0, i = y * width; x < width; x++, i++) {
      const dust = plate.dust[i] as number;
      let [front, behind] = [0, 0];
      for (let k = 0; k < swarms.length; k++) {
        const swarm = swarms[k] as Swarm;
        const [c, s] = turned[k] as readonly [number, number];
        const [dx, dy] = [x + 0.5 - swarm.x, y + 0.5 - swarm.y];
        const [a, b] = [dx * c + dy * s, (dy * c - dx * s) / swarm.flat];
        const r = Math.sqrt(a * a + b * b) / swarm.size;
        const own = swarm.light(r);
        const before = dx * swarm.slopeX + dy * swarm.slopeY;
        const part =
          0.5 + (0.5 * before) / Math.sqrt(before * before + (0.5 * r * swarm.size + 1) ** 2);
        behind += own * part;
        front += own * (1 - part);
      }
      // However many of its stars crowd, the stream glows and never burns out.
      const stream = 0.5 * (1 - Math.exp(-(plate.stream[i] as number)));
      const old = (plate.old[i] as number) + stream * (0.25 + 0.35 * aged);
      const pulled = plate.dwarf[i] as number;
      const dwarf = pulled + stream * (0.35 - 0.1 * aged);
      // Young stars go with it, so the stream is a little blue beside the dwarf, where
      // it is thickest, and pales as it thins.
      const fresh = tinted * smooth(0.01, 0.26, pulled);
      const lilac = plate.fresh[i] as number;
      const young = (plate.young[i] as number) + stream * (0.35 - 0.2 * aged);
      const gas = plate.gas[i] as number;
      // Dust takes the blue first, so what is behind it reddens as it dims.
      const deep = dust * 1.05;
      const [er, eg, eb] =
        dust > 0.004
          ? [Math.exp(-1.55 * deep), Math.exp(-2.25 * deep), Math.exp(-3 * deep)]
          : [1, 1, 1];
      // Dust on the near side has most of the light behind it, on the far side before it.
      const own = 0.8 - 0.75 * (behind / (behind + front + 1e-5));
      const [fr, fg, fb] = [
        own + (1 - own) * er,
        own * 0.7 + (1 - own * 0.7) * eg,
        own * 0.5 + (1 - own * 0.5) * eb,
      ];
      const glow = sky.glow[i] as number;
      const red =
        (sky.hydrogen[i] as number) * veil.early +
        (sky.hydrogen[sky.hydrogen.length - 1 - i] as number) * veil.late;
      const teal =
        (sky.oxygen[i] as number) * veil.arc +
        (sky.mist[i] as number) * veil.early +
        (sky.mist[sky.mist.length - 1 - i] as number) * veil.late;
      const cover = 1 / (1 + 2.5 * (old + front + behind + young));
      const [nr, ng, nb] = [
        (glow * N[0] + red * S[0] + teal * T[0]) * cover,
        (glow * N[1] + red * S[1] + teal * T[1]) * cover,
        (glow * N[2] + red * S[2] + teal * T[2]) * cover,
      ];
      const mine = sky.stars.get(i);
      const far = sky.far.get(i);
      const star =
        mine && mine[3] > left ? mine : halo > (sky.born[i] as number) ? clusterAt(i) : undefined;
      const [sr, sg, sb] =
        far && star
          ? [far[0] + star[0], far[1] + star[1], far[2] + star[2]]
          : (far ?? star ?? NONE);
      const seen = far || star ? 1 / (1 + 1.5 * (old + front + behind)) : 0;
      const beyond = behind + old * 0.5;
      const near = front + old * 0.5;
      // Old stars and young ones side by side would come to grey: the stronger light
      // keeps its hue, as it does to an eye that sees them apart.
      const all = (beyond + near) / (1 + covers * (dwarf + lilac));
      // A great galaxy's heart is gold, and its light pales outward.
      const pales = paled * (1 - smooth(0.02, 0.6, all));
      const O0 = G[0] + (W[0] - G[0]) * pales;
      const O1 = G[1] + (W[1] - G[1]) * pales;
      const O2 = G[2] + (W[2] - G[2]) * pales;
      const apart = (all + young) / Math.max(1e-6, all * all + young * young);
      const [gold, blue] = [HUED * all * apart + 1 - HUED, HUED * young * apart + 1 - HUED];
      // Lit gas lies before most of the stars, and its colour with it.
      const bare = 1 / (1 + 2.4 * gas);
      const under = bare / (1 + covers * (dwarf + lilac));
      const full = smooth(0.06, 0.6, young);
      const young0 = young * bare * blue * (F[0] + (B[0] - F[0]) * full) * fr;
      const young1 = young * bare * blue * (F[1] + (B[1] - F[1]) * full) * fg;
      const young2 = young * bare * blue * (F[2] + (B[2] - F[2]) * full) * fb;
      // Thin dust glows red-brown with the light that comes through it.
      const lit = 0.55 * dust * Math.exp(-1.9 * dust) * Math.min(0.8, all + 0.6 * young);
      const [r, g, b] = [
        (beyond * er + near * fr) * under * gold * O0 +
          young0 +
          gas * inked * S[0] +
          lit * E[0] +
          dwarf * (D[0] + (B[0] - D[0]) * fresh) +
          lilac * L[0] +
          sr * seen,
        (beyond * eg + near * fg) * under * gold * O1 +
          young1 +
          gas * inked * S[1] +
          lit * E[1] +
          dwarf * (D[1] + (B[1] - D[1]) * fresh) +
          lilac * L[1] +
          sg * seen,
        (beyond * eb + near * fb) * under * gold * O2 +
          young2 +
          gas * inked * S[2] +
          lit * E[2] +
          dwarf * (D[2] + (B[2] - D[2]) * fresh) +
          lilac * L[2] +
          sb * seen,
      ];
      // Where two lights meet the stronger gives the hue: gold and violet in
      // equal parts make mud.
      const [ours, theirs] = [Math.max(r, g, b), Math.max(nr, ng, nb)];
      const by = (ours + theirs) / Math.max(1e-6, ours * ours + theirs * theirs);
      const [p, q] = [ours * by, theirs * by];
      words[i] = ink(r * p + nr * q, g * p + ng * q, b * p + nb * q, x, y);
    }
    if (y % 12 === 11) yield;
  }
}
const NONE = [0, 0, 0] as const;
/** How far the stronger of two lights keeps its own hue, 0–1. */
const HUED = 0.8;
