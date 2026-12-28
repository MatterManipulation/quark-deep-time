/** The universe as Planck measured it in 2018, flat, distances in millions of parsecs over
 * h: how much is matter, the Hubble constant over 100, the tilt of the first ripples, and
 * how strong they are today on spheres of 8. */
export const COSMOS = { matter: 0.311, h: 0.677, tilt: 0.967, sigma8: 0.81 } as const;

/** How fast space stretches at a scale factor `a`, 1 today, in units of today's. */
export const stretching = (a: number) => Math.sqrt(COSMOS.matter / a ** 3 + 1 - COSMOS.matter);

const [FINEST, SPAN] = [1 / 512, 16] as const;
const TABLE = (() => {
  const sums = new Float64Array(SPAN / FINEST + 1);
  for (let k = 1; k < sums.length; k++) {
    const a = (k - 0.5) * FINEST;
    sums[k] = (sums[k - 1] as number) + FINEST / (a * stretching(a)) ** 3;
  }
  return sums;
})();
const raw = (a: number) => {
  const at = Math.min(TABLE.length - 1.001, a / FINEST);
  const k = Math.floor(at);
  const sum = (TABLE[k] as number) + ((TABLE[k + 1] as number) - (TABLE[k] as number)) * (at - k);
  return stretching(a) * sum;
};
const TODAY = raw(1);
/** How far small ripples have grown at a scale factor `a`, 1 today. */
export const growth = (a: number) => raw(a) / TODAY;
/** How fast that grows with `a`. */
export const growing = (a: number) => (growth(a * 1.002) - growth(a * 0.998)) / (a * 0.004);
