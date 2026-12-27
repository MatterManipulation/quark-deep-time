/** What stays as it is on a stage: how far its lens draws, and which way the galaxy's two
 * jets go. Lengths out there are in half-light radii of the galaxy, about 25,000 light years,
 * and its heart is where they start from. */
export interface View {
  width: number;
  height: number;
  small: boolean;
  /** How many pixels wide a thing is that is as wide as it is far away. */
  lens: number;
  near: Way;
  far: Way;
}

/** A jet's way: its direction on the stage, how much of it goes aside and how much toward
 * us, and how far its lobe reaches at its fullest. */
export interface Way {
  dx: number;
  dy: number;
  aside: number;
  toward: number;
  reach: number;
}

/** Where we look from at an hour. */
export interface Eye {
  /** Where the galaxy's heart is on the stage, in pixels. */
  cx: number;
  cy: number;
  /** How far it is from us, and how many pixels a length of 1 is there. */
  away: number;
  unit: number;
}

/** How far the two jets are from lying in one line on the stage, in radians: the galaxy
 * drifts through its cluster's gas, which bends them back. */
const BEND = 0.2;
/** The jets don't lie flat before us: one comes our way and one flees, by this angle. */
const TOWARD = 0.68;

/** The eye's day: close to the sleeping galaxy at night, closest when its heart lights up,
 * and then back and back until it is small between its clouds. By hour: a length of 1 as a
 * share of the stage's size, and where the heart is, in shares of the stage. */
const DAY = [
  [1, 0.09, 0.6, 0.41],
  [4.5, 0.125, 0.55, 0.45],
  [7.2, 0.262, 0.45, 0.55],
  [8.6, 0.25, 0.42, 0.58],
  [10, 0.14, 0.375, 0.625],
  [11.4, 0.078, 0.37, 0.635],
  [13, 0.05, 0.385, 0.62],
  [15, 0.037, 0.4, 0.605],
  [17.5, 0.031, 0.42, 0.59],
  [19.5, 0.041, 0.47, 0.54],
  [21.8, 0.066, 0.57, 0.43],
] as const;

export function viewOf(width: number, height: number, small: boolean): View {
  // The jets run along the stage's longer way, never quite from corner to corner.
  const tilt = Math.atan((height / width) * (small ? 0.95 : 0.86));
  const way = (angle: number, toward: number, reach: number): Way => ({
    dx: Math.cos(angle),
    dy: -Math.sin(angle),
    aside: Math.cos(toward),
    toward: Math.sin(toward),
    reach,
  });
  return {
    width,
    height,
    small,
    lens: (small ? 1.7 : 1.5) * Math.sqrt(width * height),
    near: way(tilt, TOWARD, 19),
    far: way(tilt + Math.PI - BEND, -TOWARD, 20),
  };
}

/** Where on the stage a place out there is seen, and how many pixels a length of 1 is there. */
export function seenAt(
  { lens }: View,
  { cx, cy, away }: Eye,
  { x, y, z }: { x: number; y: number; z: number },
): [x: number, y: number, scale: number] {
  const scale = lens / Math.max(away * 0.1, away - z);
  return [cx + x * scale, cy + y * scale, scale];
}

export function eyeAt({ width, height, small, lens }: View, hour: number): Eye {
  const many = DAY.length;
  let k = DAY.findIndex(([at]) => at > hour) - 1;
  if (k < 0) k = many - 1;
  // Four of the day's places, whichever side of midnight, and a smooth way through them.
  const near = [-1, 0, 1, 2].map((off) => {
    const place = DAY[(k + off + many) % many] as (typeof DAY)[number];
    const day = k + off < 0 ? -24 : k + off >= many ? 24 : 0;
    return [place[0] + day, Math.log(place[1]), place[2], place[3]] as const;
  }) as [Four, Four, Four, Four];
  const [a, b, c, d] = near;
  const now = hour < b[0] ? hour + 24 : hour;
  const long = c[0] - b[0];
  const t = (now - b[0]) / long;
  const through = (n: 1 | 2 | 3) => {
    const start = ((c[n] - a[n]) / (c[0] - a[0])) * long;
    const end = ((d[n] - b[n]) / (d[0] - b[0])) * long;
    return (
      b[n] * (2 * t ** 3 - 3 * t * t + 1) +
      start * (t ** 3 - 2 * t * t + t) +
      c[n] * (3 * t * t - 2 * t ** 3) +
      end * (t ** 3 - t * t)
    );
  };
  const unit = Math.exp(through(1)) * Math.sqrt(width * height) * (small ? 1.1 : 1);
  return { cx: through(2) * width, cy: through(3) * height, away: lens / unit, unit };
}
type Four = readonly [number, number, number, number];
