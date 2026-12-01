/** Things that move over a painted ground, as the pixels each covers: a
 * flat list of pixel, then entry, where an entry is layer × 256 + the place
 * of its ink. Where several cover one pixel, the highest entry shows, so what
 * shows never depends on the order things moved in. */
export type Cover = number[];

/** An entry: what shows over lower layers. */
export const entry = (layer: number, place: number) => layer * 256 + place;

export function createCovers(width: number, height: number) {
  const lists = new Map<number, number[]>();
  /** The pixels to compose again since the last frame. */
  const dirty = new Set<number>();
  const add = (cover: Cover) => {
    for (let j = 0; j < cover.length; j += 2) {
      const pixel = cover[j] as number;
      const list = lists.get(pixel);
      if (list) list.push(cover[j + 1] as number);
      else lists.set(pixel, [cover[j + 1] as number]);
      dirty.add(pixel);
    }
  };
  const remove = (cover: Cover) => {
    for (let j = 0; j < cover.length; j += 2) {
      const pixel = cover[j] as number;
      const list = lists.get(pixel);
      if (!list) continue;
      const at = list.indexOf(cover[j + 1] as number);
      if (at >= 0) list.splice(at, 1);
      if (list.length === 0) lists.delete(pixel);
      dirty.add(pixel);
    }
  };
  const same = (a: Cover, b: Cover) => a.length === b.length && a.every((v, i) => v === b[i]);
  /** The stage index at (`fx`, `fy`), or −1 off it. */
  const at = (fx: number, fy: number) => {
    const [x, y] = [Math.floor(fx), Math.floor(fy)];
    return x >= 0 && y >= 0 && x < width && y < height ? y * width + x : -1;
  };
  return {
    dirty,
    at,
    /** Lays a cover that never moves. */
    add,
    /** Moves the `index`th of a group of things to its `next` cover, if it changed. */
    move(group: Cover[], index: number, next: Cover) {
      const old = group[index];
      if (old && same(old, next)) return;
      if (old) remove(old);
      add(next);
      group[index] = next;
    },
    /** The highest entry over `pixel` that `shows` accepts, or 0. */
    top(pixel: number, shows?: (entry: number) => boolean) {
      const list = lists.get(pixel);
      let best = 0;
      if (list)
        for (const value of list) if (value > best && (!shows || shows(value))) best = value;
      return best;
    },
    /** A pixel's cover in one entry, with its four neighbours' in `rays` when given. */
    sprite(fx: number, fy: number, heart: number, rays?: number): Cover {
      const cover: Cover = [];
      const center = at(fx, fy);
      if (center < 0) return cover;
      cover.push(center, heart);
      if (rays !== undefined)
        for (const [dx, dy] of NEIGHBOURS) {
          const pixel = at(fx + dx, fy + dy);
          if (pixel >= 0) cover.push(pixel, rays);
        }
      return cover;
    },
    /** The rectangles to put up for the dirty pixels, which it then forgets:
     * each pixel alone, or one rectangle round many. */
    flush(compose: (pixel: number) => void) {
      const rects: { x: number; y: number; width: number; height: number }[] = [];
      let [x0, y0, x1, y1] = [width, height, -1, -1];
      for (const pixel of dirty) {
        compose(pixel);
        const [x, y] = [pixel % width, Math.floor(pixel / width)];
        [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
        rects.push({ x, y, width: 1, height: 1 });
      }
      const count = dirty.size;
      dirty.clear();
      return count > 48 ? [{ x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 }] : rects;
    },
  };
}

const NEIGHBOURS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;
