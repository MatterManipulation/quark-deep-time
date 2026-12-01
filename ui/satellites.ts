/** The Milky Way's satellite galaxies: where they really lie, and where the
 * Galactic year shows them. They lie far beyond the disc, the Magellanic
 * Clouds six disc radii out and the dwarf spheroidals further still, so,
 * like the solar system's orbits, their distances are compressed: each keeps
 * its true direction from the centre, and the logarithm of its distance
 * places it in the band between the disc and the stage's edge. */

const RADIANS = Math.PI / 180;

export type SatelliteKind = "cloud" | "spheroidal";

export interface Satellite {
  name: string;
  /** Galactic longitude and latitude, degrees, and distance from the Sun, kpc. */
  l: number;
  b: number;
  distance: number;
  kind: SatelliteKind;
  /** How large it is drawn, in kiloparsecs of the disc's scale. */
  size: number;
  /** Its long axis's angle on screen, radians, and its width over its length. */
  angle: number;
  flat: number;
}

/** The satellites: the two Magellanic Clouds, irregular and still forming
 * stars; the classical dwarf spheroidals, old and faint; and the fainter
 * dwarfs found by sky surveys since 2005, most of them on the other side of
 * the sky from the Clouds, so the two sides of the picture weigh about the
 * same. The Sagittarius dwarf lies just beyond the bulge's far side; it is
 * placed too, though most stages crop it. Positions from McConnachie (2012)
 * and, for the survey dwarfs, their discovery papers. */
export const SATELLITES: readonly Satellite[] = [
  {
    name: "Large Magellanic Cloud",
    l: 280.47,
    b: -32.89,
    distance: 50,
    kind: "cloud",
    size: 0.78,
    angle: -0.35,
    flat: 0.72,
  },
  {
    name: "Small Magellanic Cloud",
    l: 302.8,
    b: -44.3,
    distance: 62,
    kind: "cloud",
    size: 0.44,
    angle: 0.5,
    flat: 0.55,
  },
  {
    name: "Sagittarius",
    l: 5.57,
    b: -14.17,
    distance: 26,
    kind: "spheroidal",
    size: 0.3,
    angle: 1.2,
    flat: 0.35,
  },
  {
    name: "Fornax",
    l: 237.1,
    b: -65.7,
    distance: 147,
    kind: "spheroidal",
    size: 0.27,
    angle: 0.8,
    flat: 0.75,
  },
  {
    name: "Sculptor",
    l: 287.5,
    b: -83.2,
    distance: 86,
    kind: "spheroidal",
    size: 0.22,
    angle: 0.3,
    flat: 0.7,
  },
  {
    name: "Carina",
    l: 260.1,
    b: -22.2,
    distance: 105,
    kind: "spheroidal",
    size: 0.2,
    angle: -0.6,
    flat: 0.7,
  },
  {
    name: "Sextans",
    l: 243.5,
    b: 42.27,
    distance: 86,
    kind: "spheroidal",
    size: 0.2,
    angle: 0.9,
    flat: 0.65,
  },
  {
    name: "Leo I",
    l: 226.0,
    b: 49.1,
    distance: 254,
    kind: "spheroidal",
    size: 0.2,
    angle: 0.2,
    flat: 0.75,
  },
  {
    name: "Draco",
    l: 86.4,
    b: 34.7,
    distance: 76,
    kind: "spheroidal",
    size: 0.22,
    angle: -1,
    flat: 0.7,
  },
  {
    name: "Ursa Minor",
    l: 104.97,
    b: 44.8,
    distance: 76,
    kind: "spheroidal",
    size: 0.22,
    angle: 0.4,
    flat: 0.5,
  },
  {
    name: "Hercules",
    l: 28.7,
    b: 36.9,
    distance: 132,
    kind: "spheroidal",
    size: 0.17,
    angle: 0.7,
    flat: 0.4,
  },
  {
    name: "Canes Venatici I",
    l: 74.3,
    b: 79.8,
    distance: 218,
    kind: "spheroidal",
    size: 0.2,
    angle: -0.3,
    flat: 0.6,
  },
  {
    name: "Canes Venatici II",
    l: 113.6,
    b: 82.7,
    distance: 160,
    kind: "spheroidal",
    size: 0.14,
    angle: 0.5,
    flat: 0.7,
  },
  {
    name: "Ursa Major I",
    l: 159.4,
    b: 54.4,
    distance: 97,
    kind: "spheroidal",
    size: 0.17,
    angle: 1.1,
    flat: 0.5,
  },
  {
    name: "Ursa Major II",
    l: 152.5,
    b: 37.4,
    distance: 32,
    kind: "spheroidal",
    size: 0.16,
    angle: -0.8,
    flat: 0.55,
  },
  {
    name: "Aquarius II",
    l: 55.1,
    b: -53.0,
    distance: 108,
    kind: "spheroidal",
    size: 0.14,
    angle: 0.2,
    flat: 0.7,
  },
  {
    name: "Pegasus III",
    l: 69.85,
    b: -41.8,
    distance: 215,
    kind: "spheroidal",
    size: 0.13,
    angle: -0.5,
    flat: 0.6,
  },
  {
    name: "Pisces II",
    l: 79.2,
    b: -47.1,
    distance: 182,
    kind: "spheroidal",
    size: 0.13,
    angle: 0.9,
    flat: 0.7,
  },
];

/** A satellite's place from the Galaxy's centre: its distance in kpc and its
 * azimuth β on the disc, 0 toward the Sun, as the Galaxy's own positions are. */
export function fromCentre(satellite: Satellite, sunRadius: number) {
  const [l, b] = [satellite.l * RADIANS, satellite.b * RADIANS];
  // From the Sun: toward the centre, toward l = 90°, toward the north pole.
  const x = satellite.distance * Math.cos(b) * Math.cos(l) - sunRadius;
  const y = satellite.distance * Math.cos(b) * Math.sin(l);
  const z = satellite.distance * Math.sin(b);
  return { distance: Math.hypot(x, y, z), beta: Math.atan2(y, -x) };
}

/** The nearest and furthest distances the compression spans, kpc. */
const SPAN = { near: 18, far: 260 } as const;

/** Where a satellite `distance` kpc out lands between `inner` and `outer`, in
 * the same units: by the logarithm, so the near Clouds and the far
 * spheroidals both find room. */
export function compressed(distance: number, inner: number, outer: number): number {
  const t = (Math.log(distance) - Math.log(SPAN.near)) / (Math.log(SPAN.far) - Math.log(SPAN.near));
  return inner + Math.min(1, Math.max(0, t)) * (outer - inner);
}
