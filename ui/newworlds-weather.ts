import { lump } from "./newworlds-grain.ts";
import { smooth } from "./scene-noise.ts";

/** Where on the new world its first great storm turns, and how wide that is, in its radii. */
const STORM = { at: [-0.16, 0.36, 0.92], wide: 0.3 } as const;
const [cx, cy, cz] = (() => {
  const [x, y, z] = STORM.at;
  const by = 1 / Math.hypot(x, y, z);
  return [x * by, y * by, z * by] as const;
})();
/** Two ways across the ground there: east, and north. */
const [ex, ez] = [cz / Math.hypot(cx, cz), -cx / Math.hypot(cx, cz)];
const [nx, ny, nz] = [cy * ez, cz * ex - cx * ez, -cy * ex];

const layers = (x: number, y: number, z: number, by: number, many: number) => {
  let sum = 0;
  let size = 1;
  let each = by;
  for (let k = 0; k < many; k++) {
    sum += size * lump(x * each + k * 7.3, y * each + k * 3.1, z * each + 11);
    size *= 0.58;
    each *= 2.07;
  }
  return sum;
};

/** How long the clouds take to go once round the new world, and its great storm to turn once,
 * in ticks. */
const LAPS = { clouds: 24000, storm: 5200 } as const;
const lapped = (tick: number, lap: number) => {
  const by = ((tick % lap) / lap) * Math.PI * 2;
  return [Math.cos(by), Math.sin(by)] as const;
};
/** The winds at a tick: how far they have carried the clouds, and turned the storm. */
export const windsAt = (tick: number) => ({
  clouds: lapped(tick, LAPS.clouds),
  storm: lapped(tick, LAPS.storm),
});
export type Winds = ReturnType<typeof windsAt>;

/** The ground, seas and clouds of the new world at a place on it, as light in full day and
 * how warm that is. `storm` is how far the storm has grown; `finely`, how many layers of
 * cloud detail are worth it at its size. */
export function weatherAt(
  px: number,
  py: number,
  pz: number,
  storm: number,
  finely: number,
  winds: Winds,
): readonly [light: number, hue: number] {
  let x = px;
  let y = py;
  let z = pz;
  let wall = 0;
  let eye = 0;
  /** How far this is from the storm, in its own widths. */
  let apart = 9;
  const toward = px * cx + py * cy + pz * cz;
  if (storm > 0 && toward > 0.6) {
    // The air is wound round the storm: the nearer, the further.
    const [e, n] = [px * ex + pz * ez, px * nx + py * ny + pz * nz];
    const far = Math.hypot(e, n) / STORM.wide;
    const by = storm * 2.6 * Math.exp(-far * 1.7);
    const [c, s] = [Math.cos(by), Math.sin(by)];
    const [e2, n2] = [e * c - n * s - e, e * s + n * c - n];
    [x, y, z] = [x + e2 * ex + n2 * nx, y + n2 * ny, z + e2 * ez + n2 * nz];
    // The storm turns as one where it is, while the other clouds drift by.
    const [ct, st] = winds.storm;
    const [e3, n3] = [e * ct + n * st, n * ct - e * st];
    const wound = 2 * Math.atan2(n3, e3) + 4.4 * Math.log(far + 0.06);
    // Its bands are rows of heaped cloud, not strokes.
    const torn = layers(
      toward * cx + e3 * ex + n3 * nx,
      toward * cy + n3 * ny,
      toward * cz + e3 * ez + n3 * nz,
      13,
      finely - 1,
    );
    const arms = smooth(-0.15, 0.75, Math.cos(wound + 0.35 * torn) + 0.5 * torn);
    wall = storm * smooth(1.3, 0.75, far) * (0.02 + 0.98 * Math.max(arms, smooth(0.32, 0.18, far)));
    apart = far;
    eye = storm * smooth(0.095, 0.05, far);
  }
  const land = layers(px + 3, py + 1, pz, 1.5, 4);
  const isLand = smooth(0.24, 0.33, land);
  const [cw, sw] = winds.clouds;
  const west = x;
  x = west * cw - z * sw;
  z = west * sw + z * cw;
  const fx = px * cw - pz * sw;
  const fz = px * sw + pz * cw;
  const bend = 0.5 * lump(x * 1.8 + 5, y * 2.4, z * 1.8);
  // Weather lies in belts, thick near the middle and again toward the poles.
  const belts = 0.16 * Math.cos(y * 9 + bend * 4);
  const broad = layers(x * 0.85 + bend, y * 1.5 + bend * 0.6, z * 0.85, 3, 3) + belts;
  // The fine cloud is laid where the wind has not drawn it out.
  const fine = layers(fx, py * 1.25, fz, 15, finely - 1);
  const thick = broad + (0.42 + 0.2 * storm * smooth(0.6, 0.95, toward)) * fine;
  const cloud = Math.max(
    0,
    Math.min(1, smooth(0.08, 0.5, thick) * (1 - 0.85 * smooth(1.6, 1.05, apart) * storm) + wall) *
      (1 - 0.92 * eye),
  );
  const relief = 0.74 + 0.3 * smooth(0, 1, thick) + 0.34 * fine + 0.1 * wall;
  const ground = 0.24 + isLand * (0.2 + 0.24 * (land - 0.3));
  return [
    ground * (1 - cloud) + 1.12 * relief * cloud,
    (0.17 + 0.3 * isLand) * (1 - cloud) + 0.43 * cloud,
  ];
}
