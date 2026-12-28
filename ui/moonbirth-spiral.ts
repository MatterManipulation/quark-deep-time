import { pixelArt } from "@matter/ui";
import { between, GRAIN } from "./moonbirth-maps.ts";
import { SPIRAL } from "./moonbirth-story.ts";
import { smooth } from "./scene-noise.ts";

const { hash } = pixelArt;
const TURN = 2 * Math.PI;

/** Where the sheet begins, and how far out the place lies that hardly turns while all within is
 * wound up, in radii of the Earth. */
const [ROOT, HELD] = [1.1, 4.5];
/** How far round, in radians, the sheet leans back to begin with for each time it lies e times as
 * far out. */
const LEANS = 0.5;
/** How thick it lies at its root, on the scale of the settled ring. */
const FULL = 3.1;

/** How fast what lies so far out goes round, as a share of how fast the root does. */
const slows = (far: number) => {
  const out = ROOT / far;
  return out * Math.sqrt(out);
};
/** How far past its breadth, in breadths, the last of it lies. */
const LAST = 1.4;

/** The ring while it is still being wound up, at an hour: one wide torn sheet in the ring's plane.
 * What lies nearer the Earth goes round faster, so the sheet is drawn into a spiral whose turns
 * grow thinner and closer until they are the ring. */
export function spiralAt(hour: number, way: number) {
  const [wound, breadth, pitch] = [SPIRAL.wound(hour), SPIRAL.breadth(hour), SPIRAL.pitch(hour)];
  const [held, reach, torn] = [SPIRAL.held(hour), SPIRAL.reach(hour), SPIRAL.torn(hour)];
  const [combed, curls] = [SPIRAL.combed(hour), SPIRAL.curls(hour)];
  /** How far behind its outer part the middle of the sheet is at a distance, in radians. */
  const lags = (far: number) => LEANS * Math.log(far / HELD) - wound * (slows(far) - slows(HELD));
  /** Where a lane is known by how far out it runs. */
  const known = lags(2);
  /** Where it is whole; it rises out of the Earth's glow slowly while that still bulges. */
  const begins = 1.14 + 0.5 * smooth(11.1, 10.6, hour);
  /** Lanes that lean don't meet where the sheet's two edges do, so nothing may lie there yet. */
  const parts = smooth(0, 0.05, pitch);
  return {
    /** How far across the sheet a place is, from -0.5 to 0.5 of a turn. */
    across(far: number, turns: number): number {
      const off = -way * (turns - held) - lags(far) / TURN;
      return off - Math.round(off);
    },
    /** Whether any of it can lie at a place, which is told sooner than how much. */
    reaches: (far: number, across: number) =>
      far > 1 && far < ROOT + 3.4 * reach && Math.abs(across) < LAST * breadth,
    /** The lane a place is in: lanes lean as the sheet does, and in the end run round. */
    lane(far: number, across: number): number {
      if (pitch === 0) return far;
      const [round, up] = [across * GRAIN, (Math.log(far) * GRAIN) / TURN];
      // What was thrown out in billows still curls.
      const bends = curls > 0 ? curls * between(round + 7, up + 160) : 0;
      return far * Math.exp(bends - pitch * (lags(far) - known + across * TURN));
    },
    /** How thick the sheet lies at a place. */
    thick(far: number, across: number, lane: number, turns: number): number {
      const out = Math.max(0, far - ROOT) / reach;
      const full = smooth(1, begins, far) * Math.exp(-(out ** 1.4));
      // Clots as wide as they are long lie in the sheet and go with it, so that the winding draws
      // them out into arcs.
      const [round, up] = [across * GRAIN, (Math.log(far) * GRAIN) / TURN];
      const clots =
        0.62 * between(round * 2 + 90, up * 2 + 20) + 0.5 * between(round * 9, up * 9 + 50);
      // Later it is torn along its lanes, the more the farther out and the nearer to its edges.
      const drift = turns + 0.04 * wound * slows(lane);
      const over = Math.log(lane);
      const strands =
        0.5 * between(drift * GRAIN + 40, over * 150) +
        0.42 * between(drift * 2 * GRAIN, over * 620 + 90);
      const edge = Math.abs(across) / breadth;
      const holds =
        1.05 - edge + torn * (combed * strands + (1.25 - 0.85 * combed) * clots - 0.12 * out);
      // Where little is left of it, it is thin, not torn into bright shreds.
      const thins =
        smooth(LAST, LAST - 1, edge) * (1 - parts * smooth(0.38, 0.49, Math.abs(across)));
      return FULL * full * smooth(0, 1.15, holds) * thins;
    },
    /** Where one of its grains is: how far out, and how far round. */
    grain(n: number, band: number): readonly [far: number, round: number] {
      const far = 1.04 + (Math.abs(band - ROOT) + 0.3 * hash(n, 25)) * (0.4 + 0.7 * reach);
      const off = breadth * 0.8 * (hash(n, 21) + hash(n, 22) + hash(n, 23) - 1.5);
      return [far, -way * (lags(far) + off * TURN) + held * TURN];
    },
  };
}
