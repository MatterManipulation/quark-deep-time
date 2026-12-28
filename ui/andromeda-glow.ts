/** Starlight from loose stars. A hundred billion stars are one glow, so what
 * the stars we follow weigh is spread over as much of the stage as holds `enough`
 * of them: fine where they crowd, soft where they are few. */

const DEEPEST = 7;

export interface Glow {
  /** How many stars, and what the old and the cold ones weigh, pixel by pixel. */
  many: Float32Array;
  old: Float32Array;
  cold: Float32Array;
}
interface Level extends Glow {
  width: number;
  height: number;
}

export function makeGlow(width: number, height: number) {
  const levels: Level[] = [];
  for (
    let [w, h] = [width, height];
    levels.length < DEEPEST && Math.min(w, h) > 3;
    [w, h] = [Math.ceil(w / 2), Math.ceil(h / 2)]
  )
    levels.push({
      width: w,
      height: h,
      many: new Float32Array(w * h),
      old: new Float32Array(w * h),
      cold: new Float32Array(w * h),
    });
  const [first] = levels as [Level];
  const spare = new Float32Array(width * height);
  /** Evens a level's stars out over its neighbours, three by three. */
  const even = (list: Float32Array, w: number, h: number) => {
    for (let y = 0, i = 0; y < h; y++)
      for (let x = 0; x < w; x++, i++) {
        const [l, r] = [x > 0 ? i - 1 : i, x < w - 1 ? i + 1 : i];
        spare[i] = ((list[l] as number) + 2 * (list[i] as number) + (list[r] as number)) / 4;
      }
    for (let y = 0, i = 0; y < h; y++)
      for (let x = 0; x < w; x++, i++) {
        const [u, d] = [y > 0 ? i - w : i, y < h - 1 ? i + w : i];
        list[i] = ((spare[u] as number) + 2 * (spare[i] as number) + (spare[d] as number)) / 4;
      }
  };
  return {
    clear() {
      for (const level of levels)
        for (const list of [level.many, level.old, level.cold]) list.fill(0);
    },
    /** One star's weight at a pixel. */
    add(pixel: number, weight: number, isCold: boolean) {
      first.many[pixel] = (first.many[pixel] as number) + 1;
      const list = isCold ? first.cold : first.old;
      list[pixel] = (list[pixel] as number) + weight;
    },
    /** Spreads what was added, and hands back the light: at its softest over
     * `deepest` halvings of the stage, so a stream in an empty sky keeps its edges. */
    *spread(enough: number, deepest = levels.length): Generator<void, Glow> {
      const most = Math.min(levels.length, deepest);
      for (let n = 1; n < most; n++) {
        const [fine, coarse] = [levels[n - 1] as Level, levels[n] as Level];
        for (const kind of KINDS) {
          for (let y = 0, i = 0; y < fine.height; y++)
            for (let x = 0; x < fine.width; x++, i++) {
              const at = (y >> 1) * coarse.width + (x >> 1);
              coarse[kind][at] = (coarse[kind][at] as number) + (fine[kind][i] as number) / 4;
            }
          yield;
        }
      }
      for (let n = most - 1; n >= 0; n--) {
        const level = levels[n] as Level;
        for (const kind of KINDS) {
          even(level[kind], level.width, level.height);
          if (n === 0) yield;
        }
        const under = levels[n + 1];
        if (!under || n === most - 1) continue;
        const cell = 4 ** n;
        for (let y = 0, i = 0; y < level.height; y++) {
          const fy = Math.max(0, Math.min(under.height - 1.001, y / 2 - 0.25));
          const [y0, ty] = [Math.floor(fy), fy % 1];
          for (let x = 0; x < level.width; x++, i++) {
            // Where too few stars fall, the coarser light shows instead.
            const share = Math.min(
              1,
              Math.max(0, ((level.many[i] as number) * cell) / enough - 0.4) / 1.2,
            );
            if (share === 1) continue;
            const fx = Math.max(0, Math.min(under.width - 1.001, x / 2 - 0.25));
            const [x0, tx] = [Math.floor(fx), fx % 1];
            const at = y0 * under.width + x0;
            const down = y0 + 1 < under.height ? under.width : 0;
            for (const kind of LIGHTS) {
              const list = under[kind];
              const top = (list[at] as number) * (1 - tx) + (list[at + 1] as number) * tx;
              const low =
                (list[at + down] as number) * (1 - tx) + (list[at + down + 1] as number) * tx;
              level[kind][i] =
                (level[kind][i] as number) * share + (top + (low - top) * ty) * (1 - share);
            }
          }
          if (n === 0 && y % 48 === 47) yield;
        }
        yield;
      }
      return first;
    },
  };
}
const KINDS = ["many", "old", "cold"] as const;
const LIGHTS = ["old", "cold"] as const;
