/** Into how many stretches a jet is cut. */
const BINS = 160;

/** What a jet has lit, stretch by stretch from the heart outward, so that a knot which runs
 * along it touches only the stretch it is in. */
export interface Rope {
  clear(): void;
  put(at: number, much: number, far: number): void;
  /** How far from the heart it is seen, 0 while there is no jet. */
  far(): number;
  /** Goes through its pixels between two shares of that. */
  each(from: number, to: number, put: (at: number, much: number, share: number) => void): void;
}

export function ropeOf(size: number): Rope {
  /** How much each pixel is lit, and how far out. */
  const [light, away] = [new Float32Array(size), new Float32Array(size)];
  const lit: number[] = [];
  const bins: number[][] = Array.from({ length: BINS }, () => []);
  let long = 0;
  let isCut = false;
  /** Cuts it up once all of it is there. */
  const cut = () => {
    if (isCut) return;
    isCut = true;
    for (const at of lit)
      bins[Math.min(BINS - 1, Math.floor(((away[at] as number) / long) * BINS))]?.push(at);
  };
  return {
    clear() {
      for (const at of lit) light[at] = 0;
      for (const bin of bins) bin.length = 0;
      lit.length = 0;
      [long, isCut] = [0, false];
    },
    put(at, much, far) {
      if (much <= 0) return;
      if (light[at] === 0) {
        lit.push(at);
        away[at] = far;
      }
      light[at] = (light[at] as number) + much;
      if (far > long) long = far;
    },
    far: () => long,
    each(from, to, put) {
      cut();
      const last = Math.min(BINS, Math.ceil(to * BINS));
      for (let k = Math.max(0, Math.floor(from * BINS)); k < last; k++)
        for (const at of bins[k] ?? []) put(at, light[at] as number, (k + 0.5) / BINS);
    },
  };
}
