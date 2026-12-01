/** The Milky Way as the Galactic year draws it: a disc that turns faster
 * inside than out, a bar and four arms that turn as patterns at speeds of
 * their own, and the Sun among them. Lengths are in kiloparsecs, times in
 * millions of years, angles in radians.
 *
 * Positions on the disc are Galactocentric azimuths β as Reid et al. (2019)
 * use them: 0 toward where the Sun is today, increasing with Galactic
 * longitude, which is also the way the Galaxy turns. */

const RADIANS = Math.PI / 180;
const DAY = 86_400_000;

/** The Sun's distance from the centre (GRAVITY 2019, 8.18). */
export const SUN_RADIUS = 8.2;
/** One turn of the Sun round the centre: estimates run 220–250 million years. */
export const GALACTIC_YEAR = 230;
/** Where the rotation curve turns flat: inside it the disc turns more like a
 * wheel, outside every star keeps about the Sun's speed, so inner stars
 * overtake it and outer ones fall behind. */
const FLAT_FROM = 0.9;
/** The bar: its half length and half width, and the angle of its near end
 * from the Sun's direction today, about 28°. */
export const BAR = { length: 4.6, width: 1.5, angle: 28 * RADIANS } as const;
/** One turn of the bar and the arms, which turn together as one pattern,
 * about 28 km/s/kpc: a touch faster than the Sun, which stays near
 * corotation, as Dias & Lépine (2005) found. Some measures put the bar's own
 * turn faster, near 40, which would let it slip round under the arms. */
export const PATTERN_PERIOD = 220;
/** Where the disc ends, for drawing. */
export const DISC_EDGE = 16;

export interface Arm {
  name: string;
  /** Its radius at β = 0, on the line through the centre and the Sun today. */
  radius: number;
  /** Its pitch: how steeply it winds outward. */
  pitch: number;
  /** Where it bends to a gentler pitch further out, and that pitch: the
   * kink Reid et al. (2019) find in Scutum–Centaurus. */
  kink?: { radius: number; pitch: number };
  /** How strong it is: 1 for the two major arms, which old stars crowd as
   * well as young ones; less for the minor arms, mostly gas and young stars. */
  weight: number;
  /** Half its width at the Sun's radius. */
  width: number;
  /** Where it starts, at the bar's end or in the inner disc, and where it
   * ends, as azimuths: it winds outward as β falls. */
  from: number;
  to: number;
}

/** The arms, after Reid et al. (2019)'s fits to maser parallaxes, each as one
 * log spiral through where it crosses the Sun–centre line, followed round the
 * far side no survey reaches yet. The two major arms leave the bar's ends and
 * open as they wind out: Perseus at the pitch that carries it from the bar's
 * far end to where it was measured, Scutum–Centaurus steeper, as the maps
 * draw it. The minor arms are short, faint spurs between them, from 6 kpc
 * out, so the two major arms carry the spiral. */
export const ARMS: readonly Arm[] = [
  {
    name: "Scutum–Centaurus",
    radius: 5.43,
    pitch: 17 * RADIANS,
    kink: { radius: 7.2, pitch: 13 * RADIANS },
    weight: 1,
    width: 0.42,
    from: 32 * RADIANS,
    to: -360 * RADIANS,
  },
  {
    name: "Perseus",
    radius: 10.07,
    pitch: 12.18 * RADIANS,
    weight: 1,
    width: 0.46,
    from: 208 * RADIANS,
    to: -240 * RADIANS,
  },
  {
    name: "Norma–Outer",
    radius: 4.44,
    pitch: 14 * RADIANS,
    weight: 0.32,
    width: 0.18,
    from: -77 * RADIANS,
    to: -330 * RADIANS,
  },
  {
    name: "Sagittarius–Carina",
    radius: 6.87,
    pitch: 15 * RADIANS,
    weight: 0.3,
    width: 0.2,
    from: 22 * RADIANS,
    to: -60 * RADIANS,
  },
  {
    name: "Local",
    radius: 8.58,
    pitch: 13 * RADIANS,
    weight: 0.26,
    width: 0.18,
    from: 55 * RADIANS,
    to: -35 * RADIANS,
  },
];

/** How fast the disc turns at `radius`, in radians per million years. */
export function angularSpeed(radius: number): number {
  const curve = (r: number) => r / Math.hypot(r, FLAT_FROM);
  const r = Math.max(radius, 0.05);
  return ((2 * Math.PI) / GALACTIC_YEAR) * (curve(r) / curve(SUN_RADIUS)) * (SUN_RADIUS / r);
}

/** An angle wrapped into [-π, π). */
export const wrap = (angle: number) =>
  angle - Math.floor((angle + Math.PI) / (2 * Math.PI)) * 2 * Math.PI;

/** The azimuth of an arm's centre line at `radius`, in the arms' own frame:
 * 0 where it crosses the Sun–centre line at its measured `radius`, falling
 * as it winds out. */
export function centreBeta(arm: Arm, radius: number): number {
  const { kink } = arm;
  if (!kink || radius <= kink.radius) return -Math.log(radius / arm.radius) / Math.tan(arm.pitch);
  const atKink = -Math.log(kink.radius / arm.radius) / Math.tan(arm.pitch);
  return atKink - Math.log(radius / kink.radius) / Math.tan(kink.pitch);
}

/** The radius at which an arm's centre line reaches azimuth `beta`. */
export function radiusAt(arm: Arm, beta: number): number {
  const { kink } = arm;
  const inner = arm.radius * Math.exp(-beta * Math.tan(arm.pitch));
  if (!kink || inner <= kink.radius) return inner;
  const atKink = -Math.log(kink.radius / arm.radius) / Math.tan(arm.pitch);
  return kink.radius * Math.exp(-(beta - atKink) * Math.tan(kink.pitch));
}

/** An arm's pitch at `radius`. */
export function pitchAt(arm: Arm, radius: number): number {
  return arm.kink && radius > arm.kink.radius ? arm.kink.pitch : arm.pitch;
}

/** Across an arm at `radius`, `beta` in the arms' own turning frame: the
 * signed distance from its centre line, negative on its inner side, where its
 * dust lies. Each winding of the spiral is the same arm further out. */
export function acrossArm(arm: Arm, radius: number, beta: number): number {
  return radius * wrap(beta - centreBeta(arm, radius)) * Math.sin(pitchAt(arm, radius));
}

/** How far along an arm from its start, in radians of azimuth, its centre
 * line reaches `radius`. */
export function armAlong(arm: Arm, radius: number): number {
  return arm.from - centreBeta(arm, radius);
}

/** How much of an arm there is at `radius`, 0–1: it grows from its start,
 * brightest near the bar, dims as it winds out, and fades at its end and at
 * the disc's edge. */
export function armPresence(arm: Arm, radius: number): number {
  const smooth = (value: number) => {
    const t = Math.min(1, Math.max(0, value));
    return t * t * (3 - 2 * t);
  };
  const along = armAlong(arm, radius);
  const length = arm.from - arm.to;
  if (along < 0 || along > length) return 0;
  const grow = smooth(along / 0.35);
  const end = 1 - smooth((along - (length - 1.4)) / 1.4);
  const edge = 1 - smooth((radius - 13.5) / (DISC_EDGE - 13.5));
  return grow * end * edge * Math.exp(-along / 20);
}

/** The time the Galaxy stands in at `now`: millions of years from the real
 * present, a galactic year a day. When Matter `started` the Sun stands where
 * it really is; a Matter still running at midnight starts again from today. */
export function galacticTime(now: number, started: number): number {
  const date = new Date(now);
  const midnight = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const since = Math.max(started, midnight);
  return ((now - since) / DAY) * GALACTIC_YEAR;
}

/** The time as the corner says it, in words: today, then how many million
 * years ahead, one more every six minutes. */
export function galacticLabel(myr: number): string {
  const millions = Math.floor(myr + 1e-9);
  return millions < 1 ? "Today" : `In ${millions} million years`;
}

/** Where a star that was at azimuth `beta` at time 0 is at `time`. */
export const orbitAt = (radius: number, beta: number, time: number) =>
  beta + angularSpeed(radius) * time;
