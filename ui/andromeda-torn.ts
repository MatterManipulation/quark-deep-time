import type { Lying } from "./andromeda-late.ts";
import { sweep } from "./grain.ts";
import { smooth } from "./noise.ts";

/** How dusty and how clumped a galaxy's gas is at one place. */
export interface Torn {
  /** Dark lanes, 0–1. */
  lane: number;
  /** Where its young stars crowd: 1 on the whole. */
  clump: number;
  /** Where its gas is alight, in knots of every size beside the lanes. */
  alight: number;
}
/** The gas of a disc at a pixel: torn lanes and clumps that lie in the disc's own
 * plane, wound the way it has turned, so they tilt and foreshorten with it. */
function tornIn(disc: Lying, x: number, y: number): Torn {
  const { scale, a, b, n } = disc;
  const [px, py] = [(x - disc.x) / scale, (y - disc.y) / scale];
  // Seen on its edge a disc still has some depth.
  const steep = (n[2] < 0 ? -1 : 1) * Math.max(0.42, Math.abs(n[2]));
  const pz = -(px * n[0] + py * n[1]) / steep;
  const [p, q] = [px * a[0] + py * a[1] + pz * a[2], px * b[0] + py * b[1] + pz * b[2]];
  const r = Math.sqrt(p * p + q * q);
  // Two loose arms, trailing as it turns and bent by what has pulled at them.
  const bend = sweep(p * 0.09, q * 0.09, 4, 141) - 0.5;
  const turns = Math.atan2(q, p) / Math.PI + LOOSE * Math.log(r + 1.5) + 1.7 * bend;
  const past = turns - Math.round(turns);
  const wound = -0.8 * Math.log(1 + r / 3);
  const [c, s] = [Math.cos(wound), Math.sin(wound)];
  const [u, v] = [p * c + q * s, q * c - p * s];
  const curl = sweep(u * 0.3 + 5, v * 0.3, 3, 143) - 0.5;
  const lumps = smooth(0.42, 0.7, sweep(u * 0.55 + 2 * curl, v * 0.55 - 2 * bend, 5, 147));
  const web = 1 - Math.abs(2 * sweep(u * 0.6 + 2 * curl, v * 0.6 + 2 * bend, 5, 149) - 1);
  const crowd = smooth(0.36, 0.7, sweep(u * 0.8 - 2 * curl, v * 0.8 + 2 * bend, 4, 151));
  // Far out the gas is too thin to be torn: a tail is one soft glow.
  const held = 1 - smooth(9, 25, r);
  const crest = Math.exp(-((past / 0.2) ** 2));
  const inner = Math.exp(-(((past + 0.2 + 0.3 * curl) / 0.11) ** 2)) * smooth(1, 4, r);
  // Stars are born where an arm has just swept the gas up, at the lanes' edges, in
  // bunches: a stretch of an arm ablaze, and the next one only blue.
  const born = Math.exp(-(((past + 0.06 + 0.2 * curl) / 0.17) ** 2)) + 0.25 * crowd;
  const bunch = smooth(0.44, 0.62, sweep(p * 0.21 + 40, q * 0.21 + 2 * bend, 3, 157));
  const knots = sweep(u * 1.3 + 3 * curl, v * 1.3 - 2 * bend + 30, 5, 153);
  return {
    alight: held * born * bunch * 3 * smooth(0.48, 0.8, knots) ** 1.7 * smooth(0.6, 2.5, r),
    lane: held * (inner * (0.35 + 0.65 * lumps) + 0.4 * lumps + 0.3 * smooth(0.8, 0.98, web)),
    clump: 1 + held * (crest * (0.5 + 1.1 * crowd) + 0.35 * crowd - 0.6),
  };
}
/** How loosely those arms are wound: turns of the two for each e-fold outward. */
const LOOSE = 0.85;
/** The same where two galaxies lie across each other: more of the nearer one's. */
export function tornAt(discs: readonly Lying[], x: number, y: number): Torn {
  let [lane, clump, alight, sum] = [0, 0, 0, 0];
  const shares = discs.map((disc) => {
    const [dx, dy] = [(x - disc.x) / disc.scale, (y - disc.y) / disc.scale];
    return 1 / (dx * dx + dy * dy + 9) ** 2;
  });
  const most = Math.max(...shares);
  discs.forEach((disc, k) => {
    const share = shares[k] as number;
    if (share < 0.12 * most) return;
    const torn = tornIn(disc, x, y);
    lane += torn.lane * share;
    clump += torn.clump * share;
    alight += torn.alight * share;
    sum += share;
  });
  return { lane: lane / sum, clump: clump / sum, alight: alight / sum };
}
