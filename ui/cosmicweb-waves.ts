import type { Steps } from "./steps.ts";

/** A field over a periodic cube of `n`³ cells as the waves it is made of. Half of them are
 * kept, `n / 2 + 1` along x, since a real field's other half mirrors them. */
export interface Waves {
  re: Float32Array;
  im: Float32Array;
}

/** Turns fields over a cube of `n`³ cells, x fastest, into waves and back (a fast Fourier
 * transform). `n` is a power of two. */
export function wavesOf(n: number) {
  const half = n / 2 + 1;
  const bits = Math.log2(n);
  const cos = Float64Array.from({ length: n / 2 }, (_, k) => Math.cos((2 * Math.PI * k) / n));
  const sin = Float64Array.from({ length: n / 2 }, (_, k) => Math.sin((2 * Math.PI * k) / n));
  const mirrored = Uint16Array.from({ length: n }, (_, k) => {
    let to = 0;
    for (let bit = 0; bit < bits; bit++) if (k & (1 << bit)) to |= n >> (bit + 1);
    return to;
  });
  const pairs = n / 2;
  /** A slab's rows, two by two, each running down. */
  const rowRe = new Float64Array(n * pairs);
  const rowIm = new Float64Array(n * pairs);

  /** Transforms `width` neighbouring lines at once, each `n` long with `stride` between its
   * places. `way` is -1 to waves and 1 back. */
  const lines = (
    re: Float32Array,
    im: Float32Array,
    start: number,
    stride: number,
    width: number,
    way: number,
  ) => {
    for (let k = 0; k < n; k++) {
      const to = mirrored[k] as number;
      if (to <= k) continue;
      let a = start + k * stride;
      let b = start + to * stride;
      for (let x = 0; x < width; x++, a++, b++) {
        const r = re[a] as number;
        const i = im[a] as number;
        re[a] = re[b] as number;
        im[a] = im[b] as number;
        re[b] = r;
        im[b] = i;
      }
    }
    let span = 1;
    if (bits % 2 === 1) {
      for (let k = 0; k < n; k += 2) {
        let a = start + k * stride;
        let b = a + stride;
        for (let x = 0; x < width; x++, a++, b++) {
          const ar = re[a] as number;
          const ai = im[a] as number;
          const br = re[b] as number;
          const bi = im[b] as number;
          re[a] = ar + br;
          im[a] = ai + bi;
          re[b] = ar - br;
          im[b] = ai - bi;
        }
      }
      span = 2;
    }
    // Two doublings at a time: half the trips through memory.
    for (; span < n; span *= 4) {
      const step = n / (span * 4);
      const apart = span * stride;
      for (let j = 0; j < span; j++) {
        const c1 = cos[j * step] as number;
        const s1 = way * (sin[j * step] as number);
        const c2 = c1 * c1 - s1 * s1;
        const s2 = 2 * c1 * s1;
        const c3 = c1 * c2 - s1 * s2;
        const s3 = c1 * s2 + s1 * c2;
        for (let k = j; k < n; k += span * 4) {
          let a = start + k * stride;
          let b = a + apart;
          let c = b + apart;
          let d = c + apart;
          for (let x = 0; x < width; x++, a++, b++, c++, d++) {
            const ar = re[a] as number;
            const ai = im[a] as number;
            const xr = re[b] as number;
            const xi = im[b] as number;
            const br = xr * c2 - xi * s2;
            const bi = xr * s2 + xi * c2;
            const yr = re[c] as number;
            const yi = im[c] as number;
            const cr = yr * c1 - yi * s1;
            const ci = yr * s1 + yi * c1;
            const zr = re[d] as number;
            const zi = im[d] as number;
            const dr = zr * c3 - zi * s3;
            const di = zr * s3 + zi * c3;
            const pr = ar + br;
            const pi = ai + bi;
            const mr = ar - br;
            const mi = ai - bi;
            const sr = cr + dr;
            const si = ci + di;
            const tr = -way * (ci - di);
            const ti = way * (cr - dr);
            re[a] = pr + sr;
            im[a] = pi + si;
            re[c] = pr - sr;
            im[c] = pi - si;
            re[b] = mr + tr;
            im[b] = mi + ti;
            re[d] = mr - tr;
            im[d] = mi - ti;
          }
        }
      }
    }
  };
  /** The same for the rows of a slab, which are kept in more digits. It is written out again
   * because a loop that meets both kinds of array runs at half the speed. */
  const rows = (
    re: Float64Array,
    im: Float64Array,
    start: number,
    stride: number,
    width: number,
    way: number,
  ) => {
    for (let k = 0; k < n; k++) {
      const to = mirrored[k] as number;
      if (to <= k) continue;
      let a = start + k * stride;
      let b = start + to * stride;
      for (let x = 0; x < width; x++, a++, b++) {
        const r = re[a] as number;
        const i = im[a] as number;
        re[a] = re[b] as number;
        im[a] = im[b] as number;
        re[b] = r;
        im[b] = i;
      }
    }
    let span = 1;
    if (bits % 2 === 1) {
      for (let k = 0; k < n; k += 2) {
        let a = start + k * stride;
        let b = a + stride;
        for (let x = 0; x < width; x++, a++, b++) {
          const ar = re[a] as number;
          const ai = im[a] as number;
          const br = re[b] as number;
          const bi = im[b] as number;
          re[a] = ar + br;
          im[a] = ai + bi;
          re[b] = ar - br;
          im[b] = ai - bi;
        }
      }
      span = 2;
    }
    // Two doublings at a time: half the trips through memory.
    for (; span < n; span *= 4) {
      const step = n / (span * 4);
      const apart = span * stride;
      for (let j = 0; j < span; j++) {
        const c1 = cos[j * step] as number;
        const s1 = way * (sin[j * step] as number);
        const c2 = c1 * c1 - s1 * s1;
        const s2 = 2 * c1 * s1;
        const c3 = c1 * c2 - s1 * s2;
        const s3 = c1 * s2 + s1 * c2;
        for (let k = j; k < n; k += span * 4) {
          let a = start + k * stride;
          let b = a + apart;
          let c = b + apart;
          let d = c + apart;
          for (let x = 0; x < width; x++, a++, b++, c++, d++) {
            const ar = re[a] as number;
            const ai = im[a] as number;
            const xr = re[b] as number;
            const xi = im[b] as number;
            const br = xr * c2 - xi * s2;
            const bi = xr * s2 + xi * c2;
            const yr = re[c] as number;
            const yi = im[c] as number;
            const cr = yr * c1 - yi * s1;
            const ci = yr * s1 + yi * c1;
            const zr = re[d] as number;
            const zi = im[d] as number;
            const dr = zr * c3 - zi * s3;
            const di = zr * s3 + zi * c3;
            const pr = ar + br;
            const pi = ai + bi;
            const mr = ar - br;
            const mi = ai - bi;
            const sr = cr + dr;
            const si = ci + di;
            const tr = -way * (ci - di);
            const ti = way * (cr - dr);
            re[a] = pr + sr;
            im[a] = pi + si;
            re[c] = pr - sr;
            im[c] = pi - si;
            re[b] = mr + tr;
            im[b] = mi + ti;
            re[d] = mr - tr;
            im[d] = mi - ti;
          }
        }
      }
    }
  };

  /** Turns a slab's rows and then its columns into waves. Two real rows are done as one
   * complex one, and all of a slab's at once, while it is at hand. */
  const slabToWaves = (field: Float32Array, { re, im }: Waves, z: number) => {
    const from = z * n * n;
    const first = z * n * half;
    for (let p = 0; p < pairs; p++) {
      const a = from + p * 2 * n;
      const b = a + n;
      for (let x = 0, o = p; x < n; x++, o += pairs) {
        rowRe[o] = field[a + x] as number;
        rowIm[o] = field[b + x] as number;
      }
    }
    rows(rowRe, rowIm, 0, pairs, pairs, -1);
    for (let x = 0; x < half; x++) {
      const left = x * pairs;
      const right = ((n - x) & (n - 1)) * pairs;
      for (let p = 0, o = first + x; p < pairs; p++, o += 2 * half) {
        const xr = rowRe[left + p] as number;
        const xi = rowIm[left + p] as number;
        const yr = rowRe[right + p] as number;
        const yi = rowIm[right + p] as number;
        re[o] = (xr + yr) / 2;
        im[o] = (xi - yi) / 2;
        re[o + half] = (xi + yi) / 2;
        im[o + half] = (yr - xr) / 2;
      }
    }
    lines(re, im, first, half, half, -1);
  };
  /** The same back. */
  const slabToField = ({ re, im }: Waves, field: Float32Array, z: number) => {
    const from = z * n * n;
    const first = z * n * half;
    lines(re, im, first, half, half, 1);
    for (let x = 0; x < half; x++) {
      const left = x * pairs;
      const right = ((n - x) & (n - 1)) * pairs;
      for (let p = 0, o = first + x; p < pairs; p++, o += 2 * half) {
        const ar = re[o] as number;
        const ai = im[o] as number;
        const br = re[o + half] as number;
        const bi = im[o + half] as number;
        rowRe[right + p] = ar + bi;
        rowIm[right + p] = br - ai;
        rowRe[left + p] = ar - bi;
        rowIm[left + p] = ai + br;
      }
    }
    rows(rowRe, rowIm, 0, pairs, pairs, 1);
    for (let p = 0; p < pairs; p++) {
      const a = from + p * 2 * n;
      const b = a + n;
      for (let x = 0, o = p; x < n; x++, o += pairs) {
        field[a + x] = rowRe[o] as number;
        field[b + x] = rowIm[o] as number;
      }
    }
  };
  /** Transforms the lines that run from slab to slab, at one place down. */
  const deep = ({ re, im }: Waves, y: number, way: number) =>
    lines(re, im, y * half, n * half, half, way);

  function* toWaves(field: Float32Array, waves: Waves): Steps<void> {
    for (let z = 0; z < n; z++) {
      slabToWaves(field, waves, z);
      yield;
    }
    for (let y = 0; y < n; y++) {
      deep(waves, y, -1);
      yield;
    }
  }
  /** Leaves the waves changed. */
  function* toField(waves: Waves, field: Float32Array): Steps<void> {
    for (let y = 0; y < n; y++) {
      deep(waves, y, 1);
      yield;
    }
    for (let z = 0; z < n; z++) {
      slabToField(waves, field, z);
      yield;
    }
  }
  /** Turns a field into waves, lets `change` do what it will to those at one place down, and
   * turns them back: faster than one after the other. */
  function* through(
    field: Float32Array,
    waves: Waves,
    change: (y: number) => void,
    to: Float32Array,
  ): Steps<void> {
    for (let z = 0; z < n; z++) {
      slabToWaves(field, waves, z);
      yield;
    }
    for (let y = 0; y < n; y++) {
      deep(waves, y, -1);
      change(y);
      deep(waves, y, 1);
      yield;
    }
    for (let z = 0; z < n; z++) {
      slabToField(waves, to, z);
      yield;
    }
  }
  const empty = (): Waves => ({
    re: new Float32Array(half * n * n),
    im: new Float32Array(half * n * n),
  });
  return { half, toWaves, toField, through, empty };
}
