import { pixelArt } from "@matter/ui";
import { gradual } from "./island-growing.ts";
import { noise } from "./scene-noise.ts";

const { hash } = pixelArt;

/** A tile of forest as it is seen from its side, `SIDE` places wide and high, each `PLACE`
 * kilometres of the land: a crown or none in every square of `CROWN` places. It repeats. */
const [SIDE, PLACE, CROWN] = [256, 0.0062, 8];
/** How many trees may stand in such a square. */
const TREES = 2;
export const forest = gradual(function* () {
  const right = new Float32Array(SIDE * SIDE);
  const up = new Float32Array(SIDE * SIDE);
  const dome = new Float32Array(SIDE * SIDE);
  const pale = new Float32Array(SIDE * SIDE);
  const across = SIDE / CROWN;
  for (let y = 0, i = 0; y < SIDE; y++) {
    if (y % 32 === 0) yield;
    for (let x = 0; x < SIDE; x++, i++) {
      const [a, b] = [Math.floor(x / CROWN), Math.floor(y / CROWN)];
      let most = 0;
      // No crown is round.
      const [wx, wy] = [51, 52].map((seed) => (noise(x / 2.5, y / 2.5, 102, seed) - 0.5) * 4.5) as [
        number,
        number,
      ];
      for (let q = -1; q <= 1; q++)
        for (let p = -1; p <= 1; p++) {
          const [m, n] = [(a + p + across) % across, (b + q + across) % across];
          for (let tree = 0; tree < TREES; tree++) {
            const chance = (salt: number) => hash(m + salt * 41 + tree * 389, n + salt * 7);
            // Here and there one has fallen, and one stands high over the rest.
            if (chance(1) < 0.3) continue;
            const size = CROWN * (0.24 + 0.56 * chance(2) ** 3);
            const dx = (x + 0.5 + wx - (a + p + chance(3)) * CROWN) / size;
            const dy = (y + 0.5 + wy - (b + q + chance(4)) * CROWN) / size;
            const off = dx * dx + dy * dy;
            if (off >= 1) continue;
            const high = Math.sqrt(1 - off);
            const stands = high * size + chance(5) * 2;
            if (stands <= most) continue;
            most = stands;
            right[i] = dx;
            up[i] = dy;
            dome[i] = high;
            pale[i] = chance(6);
          }
        }
    }
  }
  return { right, up, dome, pale };
});

/** What stands at a place in a forest: which way its crown faces, right and up, how near the
 * crown's middle it is, 0 in a gap, and how pale its leaves are, 0–1. */
export const crown = { right: 0, up: 0, dome: 0, pale: 0 };
/** Reads the forest at `x` along a slope and `high` up it, in kilometres, into the crown. */
export function crownAt(x: number, high: number) {
  const { right, up, dome, pale } = forest.whole();
  const i =
    ((Math.floor(high / PLACE) & (SIDE - 1)) * SIDE + (Math.floor(x / PLACE) & (SIDE - 1))) | 0;
  crown.right = right[i] as number;
  crown.up = up[i] as number;
  crown.dome = dome[i] as number;
  crown.pale = pale[i] as number;
}
