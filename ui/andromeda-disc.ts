import { pixelArt } from "@matter/ui";
import { layered, sweep, weave } from "./grain.ts";
import { smooth } from "./noise.ts";

const { seeded } = pixelArt;
const TURN = Math.PI * 2;
const clamp = (value: number) => Math.min(1, Math.max(0, value));

/** A disc seen flat, as rings of `AROUND` places from its heart out, `ACROSS`
 * of them: the light of its old stars, of its young ones and of its lit gas,
 * and its dust, each 0–255. */
export const [AROUND, ACROSS] = [1536, 384];
export interface Disc {
  /** Old, young, gas, dust, place by place. */
  light: Uint8Array;
  /** Nurseries and clusters bright enough to show one by one. */
  knots: Knot[];
}
export interface Knot {
  /** Where it is on the sheet: its ring, 0–1 outward, and its turn, 0–1. */
  ring: number;
  turn: number;
  size: number;
  bright: number;
  /** Lit gas round newborn stars, or a cluster that has blown its own away. */
  newborn: boolean;
  /** How strong a burst of births it takes to light it, 0–1. */
  waits: number;
}

/** What a disc is like. */
interface Kind {
  /** How far out the sheet reaches, in the disc's own radii. */
  reach: number;
  arms: number;
  /** How steeply the arms wind, radians. */
  pitch: number;
  /** Where the arms start. */
  from: number;
  /** The ring where most stars are born, and how much it leads. */
  ring: number;
  lead: number;
  seed: number;
}
/** Andromeda: two arms wound so tightly they read as rings, the brightest
 * 10 kpc out. */
const ANDROMEDA: Kind = {
  reach: 31 / 21,
  arms: 2,
  pitch: 0.125,
  from: 0.1,
  ring: 0.5,
  lead: 0.55,
  seed: 3,
};
/** The radius of a place `s` of the way out, in the disc's radii . */
export const radiusAt = (s: number, reach: number) => reach * (0.02 + 0.98 * s ** 1.15);

/** The disc's own kind of place: how far past the nearer arm's crest it is, in
 * arms' spacings, inward below 0. */
function armAt(kind: Kind, turned: number, r: number) {
  const { pitch, arms, seed } = kind;
  const swirl = turned / TURN + Math.log(r) / (Math.tan(pitch) * TURN);
  const deep = Math.log(r);
  // The arms wander, so none is a perfect curve.
  const bend =
    0.5 * (layered(swirl * 3 + 0.4, deep * 5, 3, 3, seed) - 0.5) +
    0.42 * (layered((turned / TURN) * 5, deep * 6 + 3, 5, 2, seed + 5) - 0.5);
  const phase = arms * swirl + bend;
  return { swirl, deep, past: phase - Math.round(phase), arm: Math.round(phase) };
}

/** Paints a disc a few rings at a time, handing back between. Nothing in it is
 * regular: arms are lost and found again, the ring of young stars is patchy and
 * off centre, and the dust is torn cobweb that only gathers along the arms. */
export function* makeDisc(): Generator<void, Disc> {
  const kind = ANDROMEDA;
  const { reach, from, seed } = kind;
  const light = new Uint8Array(AROUND * ACROSS * 4);
  const bump = (x: number, at: number, wide: number) => Math.exp(-(((x - at) / wide) ** 2));
  for (let j = 0; j < ACROSS; j++) {
    const s = (j + 0.5) / ACROSS;
    const r = radiusAt(s, reach);
    const edge = (1 - smooth(0.66, reach, r)) ** 1.7;
    for (let i = 0; i < AROUND; i++) {
      const turned = ((i + 0.5) / AROUND) * TURN;
      const { swirl, deep, past } = armAt(kind, turned, r);
      const [u, v] = [r * Math.cos(turned), r * Math.sin(turned)];
      // The disc's rings lie a little to one side of its heart.
      const off = r * (1 + 0.12 * Math.cos(turned - 0.7) * smooth(0.15, 0.5, r));
      // Clouds as they lie in the disc, torn alike in every direction; we see
      // them tilted, which is what draws them out.
      const bend = sweep(u * 3.1, v * 3.1, 4, seed + 11) - 0.5;
      const curl = sweep(u * 3.1 + 9, v * 3.1 + 4, 4, seed + 12) - 0.5;
      const wide = sweep(u * 4 + bend, v * 4 + curl, 4, seed + 13);
      const mid = sweep(u * 11 + 5 * bend, v * 11 + 5 * curl, 5, seed + 17);
      const fine = sweep(u * 38 + 10 * curl, v * 38 - 10 * bend, 4, seed + 23);
      const web = 1 - Math.abs(2 * sweep(u * 17 + 9 * curl, v * 17 + 9 * bend, 5, seed + 19) - 1);
      const patch = smooth(0.36, 0.62, wide);
      // Where an arm can be followed at all.
      const found = smooth(0.38, 0.62, layered(swirl * 2 + 0.3, deep * 5 + 4, 2, 3, seed + 31));
      const ragged = past + 0.8 * bend + 0.45 * (mid - 0.5) + 0.15 * (fine - 0.5);
      const crest =
        ragged < 0 ? Math.exp(-((ragged / 0.13) ** 2)) : Math.exp(-((ragged / 0.22) ** 1.6));
      const old = Math.exp(-r / 0.265) * (0.95 + 0.14 * (wide - 0.5) + 0.1 * crest * found);
      const nursery =
        0.85 * bump(off, 0.5, 0.085) +
        0.5 * bump(off, 0.75, 0.11) +
        0.3 * bump(off, 0.3, 0.05) +
        0.22 * smooth(0.4, 0.7, r);
      const clouds = smooth(0.44, 0.7, 0.55 * mid + 0.45 * fine);
      const strung = 0.3 + 0.8 * crest * (0.25 + 0.75 * found);
      const young =
        smooth(from, 0.36, r) *
        edge *
        (nursery * strung * (0.3 + 0.7 * patch) * (0.16 + 1.25 * clouds) +
          0.25 * smooth(0.12, 0.7, r) * (0.55 + 0.9 * (wide - 0.3)));
      // Dust gathers on an arm's inner side, and hangs as torn cobweb between.
      const inner = ragged + 0.16;
      const lane =
        Math.exp(-((inner / 0.12) ** 2)) *
        found *
        smooth(0.38, 0.62, sweep(u * 6 + 3, v * 6 + 2 * bend, 4, seed + 37));
      // Finer ones run beside it, each a short way.
      const beside = 4 * ragged - Math.round(4 * ragged);
      const finer =
        Math.exp(-((beside / 0.2) ** 2)) *
        smooth(0.45, 0.66, sweep(u * 8 + 9, v * 8 + 3 * curl, 4, seed + 41));
      const threads = smooth(0.7, 0.97, web);
      const lumps = smooth(0.5, 0.72, 0.5 * mid + 0.5 * fine);
      const reaches = smooth(0.05, 0.26, r) * (1 - smooth(0.6, 1.1, r));
      const dust =
        reaches *
        ((0.35 + 0.75 * lane + 0.8 * finer) *
          (0.42 * threads + 0.5 * lumps) *
          (0.35 + 0.65 * patch) +
          (0.18 * lane + 0.2 * finer) * smooth(0.4, 0.62, 0.5 * mid + 0.5 * fine) +
          0.05);
      // The thin glow of lit gas about the nurseries, in bunches along the ring and arms.
      const bunch = smooth(0.42, 0.68, sweep(u * 5.5 + 70, v * 5.5 + bend, 3, seed + 47));
      const gas =
        0.55 * nursery * strung * bunch * edge * smooth(0.3, 0.8, fine) * smooth(0.3, 0.45, r);
      const at = (j * AROUND + i) * 4;
      // Star by star, no two places quite alike.
      const stars = 0.9 + 0.2 * weave(i * 0.9, j * 0.9 + seed, 256, 5);
      light[at] = Math.min(255, 255 * old * edge * stars);
      light[at + 1] = Math.min(255, 175 * young * stars);
      light[at + 2] = Math.min(255, 200 * gas);
      light[at + 3] = 255 * clamp(dust);
    }
    if (j % 4 === 3) yield;
  }
  return { light, knots: knotsOf(kind) };
}

/** Nurseries strung along the arms, newborn on their crests and older just
 * outside them, in bunches. */
function knotsOf(kind: Kind): Knot[] {
  const next = seeded(kind.seed * 7919);
  const knots: Knot[] = [];
  while (knots.length < 2200) {
    const [ring, turn, roll] = [next(), next(), next()];
    const r = radiusAt(ring, kind.reach);
    if (r < kind.from * 1.7 || r > 1.25) continue;
    const { past, swirl, deep } = armAt(kind, turn * TURN, r);
    const newborn = roll < 0.55;
    const strung =
      0.12 + Math.exp(-(((past - (newborn ? -0.05 : 0.08)) / (newborn ? 0.09 : 0.16)) ** 2));
    const bunch = 0.12 + smooth(0.45, 0.7, layered(swirl * 20, deep * 60, 20, 2, kind.seed + 51));
    const born =
      kind.lead * Math.exp(-(((r - kind.ring) / 0.12) ** 2)) +
      (1 - kind.lead) * Math.exp(-((r / 0.95) ** 4));
    if (next() > strung * bunch * (0.15 + born) * r) continue;
    knots.push({
      ring,
      turn,
      newborn,
      size: 0.42 + 1.7 * next() ** 9,
      // For each so bright there are many fainter.
      bright: Math.min(1, 0.1 * (1 - 0.99 * next()) ** -0.6),
      waits: next() ** 0.6,
    });
  }
  return knots;
}
