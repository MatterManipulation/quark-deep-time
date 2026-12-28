/** Reads the pictures `quasar-lobes-table.ts` holds: cosine blocks of 8 by 8, whose numbers a
 * range coder packed bit by bit, each by how likely it had been so far. */

const BLOCK = 8;
const [HALF, TOTAL, SHIFT, WHOLE] = [2048, 4096, 4, 2 ** 24] as const;

/** The order a block's numbers come in, from its broadest waves to its finest. */
const ZIGZAG = Array.from(
  { length: BLOCK * BLOCK },
  (_, k) => [Math.floor(k / BLOCK), k % BLOCK] as const,
).sort(([a, b], [c, d]) => a + b - c - d || ((a + b) % 2 ? a - c : b - d));
const WAVES = Float32Array.from({ length: BLOCK * BLOCK }, (_, k) => {
  const [wave, x] = [Math.floor(k / BLOCK), k % BLOCK];
  return (
    Math.sqrt((wave === 0 ? 1 : 2) / BLOCK) * Math.cos(((2 * x + 1) * wave * Math.PI) / (2 * BLOCK))
  );
});

/** Opens a packed table; each call then reads the next picture out of it, `width` by
 * `height`, whose numbers were cut in steps of `cut`. Pictures of one `kind` share what is
 * known of how likely each bit is. */
export function openTable(packed: string) {
  const bytes = Uint8Array.from(atob(packed), (letter) => letter.charCodeAt(0));
  let at = 1;
  let code = 0;
  for (; at < 5; at++) code = ((code << 8) | (bytes[at] as number)) >>> 0;
  let range = 0xffffffff;
  const settle = () => {
    while (range < WHOLE) {
      code = ((code << 8) | (bytes[at++] ?? 0)) >>> 0;
      range = (range << 8) >>> 0;
    }
  };
  /** The next bit, by what is known of the bits that came in its place before. */
  const bit = (known: Uint16Array, place: number): 0 | 1 => {
    const odds = known[place] as number;
    const bound = (range >>> 12) * odds;
    const set = code >= bound;
    if (set) {
      code -= bound;
      range -= bound;
      known[place] = odds - (odds >> SHIFT);
    } else {
      range = bound;
      known[place] = odds + ((TOTAL - odds) >> SHIFT);
    }
    settle();
    return set ? 1 : 0;
  };
  const even = (): 0 | 1 => {
    range >>>= 1;
    const set = code >= range;
    if (set) code -= range;
    settle();
    return set ? 1 : 0;
  };
  const kinds = new Map<string, { ends: Uint16Array; zeros: Uint16Array; sizes: Uint16Array }>();
  const make = (size: number) => new Uint16Array(size).fill(HALF);
  return (kind: string, width: number, height: number, cut: number): Float32Array => {
    const known = kinds.get(kind) ?? { ends: make(128), zeros: make(16), sizes: make(16 * 9) };
    kinds.set(kind, known);
    const picture = new Float32Array(width * height);
    const block = new Float32Array(BLOCK * BLOCK);
    const half = new Float32Array(BLOCK * BLOCK);
    let level = 0;
    for (let top = 0; top < height; top += BLOCK)
      for (let left = 0; left < width; left += BLOCK) {
        let end = 1;
        while (end < 128) end = end * 2 + bit(known.ends, end);
        end -= 128;
        block.fill(0);
        for (let k = 0; k < end; k++) {
          const group = k < 13 ? Math.min(k, 12) : 13 + Math.min(2, (k - 13) >> 4);
          if (k < end - 1 && bit(known.zeros, group) === 0) continue;
          let size = 1;
          while (size < 15 && bit(known.sizes, group * 9 + Math.min(8, size)) === 1) size++;
          if (size === 15) {
            let rest = 0;
            for (let n = 0; n < 12; n++) rest = rest * 2 + even();
            size += rest;
          }
          const [down, across] = ZIGZAG[k] as readonly [number, number];
          const value = even() ? -size : size;
          block[down * BLOCK + across] = k === 0 ? value : value * (1 + 0.16 * (down + across));
        }
        level += block[0] as number;
        block[0] = level;
        // Back from waves to light: down first, then across.
        for (let y = 0; y < BLOCK; y++)
          for (let wave = 0; wave < BLOCK; wave++) {
            let sum = 0;
            for (let k = 0; k < BLOCK; k++)
              sum += (WAVES[k * BLOCK + y] as number) * (block[k * BLOCK + wave] as number);
            half[y * BLOCK + wave] = sum;
          }
        for (let y = 0; y < BLOCK; y++)
          for (let x = 0; x < BLOCK; x++) {
            let sum = 0;
            for (let k = 0; k < BLOCK; k++)
              sum += (WAVES[k * BLOCK + x] as number) * (half[y * BLOCK + k] as number);
            picture[(top + y) * width + left + x] = sum * cut;
          }
      }
    return picture;
  };
}
