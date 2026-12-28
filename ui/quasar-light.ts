import type { Aim } from "./quasar-aim.ts";
import { cooled, engine, lit, unlit } from "./quasar-day.ts";
import { BODY, DUST, LIGHT, light as starlight } from "./quasar-galaxy.ts";
import type { Inks } from "./quasar-inks.ts";
import { CELL, mapsOf, softOf } from "./quasar-maps.ts";
import { PARTS } from "./quasar-over.ts";
import type { Place } from "./quasar-place.ts";
import { levelFor } from "./quasar-plate.ts";
import { radioOf, sine } from "./quasar-radio.ts";
import { shows } from "./quasar-stream.ts";
import { smooth } from "./scene-noise.ts";
import type { Steps } from "./steps.ts";

/** The engine flickers, and its light carries that out through the gas: how many ticks lie
 * between two flickers, how many are on their way in each half-light radius, and how much
 * brighter they are. */
const ECHO = { ticks: 400, many: 0.9, much: 0.28 } as const;

/** How brightly the gas glows that has cooled, as a share of how it shines when it is lit. */
const COLD = 0.36;

/** How far from the heart its own light still counts, squared. */
const HEART = 1.3;

/** A grid's value between four of its places, the first of them `at`. */
const between = (grid: Float32Array, wide: number, at: number, x: number, y: number) =>
  ((grid[at] as number) * (1 - x) + (grid[at + 1] as number) * x) * (1 - y) +
  ((grid[at + wide] as number) * (1 - x) + (grid[at + wide + 1] as number) * x) * y;

/** Works out how much light comes from each pixel, of what colour. */
export function lightOf(place: Place, { kinds, glow, dark }: Inks) {
  const { view } = place;
  const { width, height, lens } = view;
  const size = width * height;
  /** What never changes: all that is too far away to move. */
  const still = new Float32Array(size * 3);
  const { maps, sparks, stars, cold, across, hot, wide, clusters, ropes } = mapsOf(place, kinds);
  const { radio, level, gatherRow } = radioOf(view, glow);

  function* settle(): Steps<void> {
    const sky = place.sky.get();
    const { star, young, white } = kinds;
    for (let i = 0; i < size; i++) {
      if (i % (width * 8) === 0) yield;
      for (const c of [0, 1, 2] as const)
        still[i * 3 + c] =
          (sky.star[i] as number) * star[c] +
          (sky.young[i] as number) * young[c] +
          (sky.white[i] as number) * white[c];
    }
  }

  /** Gathers the light of the rows from `from` to `to`, `PARTS` numbers a pixel. */
  const gather = (from: number, to: number, aim: Aim, light: Float32Array) => {
    const { tick, hour, eye } = aim;
    const { cx, cy, away, unit } = eye;
    const galaxy = place.galaxy.get();
    const [dust, shells] = [levelFor(galaxy.dust, unit), levelFor(galaxy.shells, unit)];
    const gas = levelFor(place.gas.get(), unit * 1.15);
    const [power, near, gone] = [engine(hour), lit(hour), unlit(hour)];
    const fades = 1 - 0.35 * smooth(10, 15, hour);
    const shining = near > 0.25 && gone < 8;
    const falls = COLD * cooled(hour);
    const hasGas = shining || falls > 0;
    const isTorn = shows(hour) > 0;
    const echo = (tick % ECHO.ticks) / ECHO.ticks;
    const { star, amber, ember, young, gas: teal, cold: rose, hot: blue, jet: blaze } = kinds;
    const [leanC, leanS] = [Math.cos(DUST.lean), Math.sin(DUST.lean)];
    const [bodyC, bodyS] = [Math.cos(BODY.lean), Math.sin(BODY.lean)];
    const way = view.near;
    const soft = softOf(eye);
    // From close by, a camera would be stopped down.
    const open = 1.12 - 0.2 * smooth(60, 190, unit);
    for (let y = from; y < to; y++) {
      gatherRow(y, aim);
      const row = Math.floor(y / CELL) * wide;
      const fy = (y % CELL) / CELL;
      const softY = y / soft;
      const softRow = Math.floor(softY) * across;
      const ty = softY - Math.floor(softY);
      const dy = y + 0.5 - cy;
      const v = dy / unit;
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const o = i * 3;
        const dx = x + 0.5 - cx;
        const u = dx / unit;
        const far = u * u + v * v;

        // The galaxy's old stars, and its heart.
        let body = 0;
        const sx = u * shells.per + shells.wide / 2 - 0.5;
        const sy = v * shells.per + shells.high / 2 - 0.5;
        if (sx >= 0 && sy >= 0 && sx < shells.wide - 1 && sy < shells.high - 1) {
          const along = u * bodyC + v * bodyS;
          const over = (v * bodyC - u * bodyS) / BODY.flat;
          const root = Math.sqrt(Math.sqrt(along * along + over * over)) * (LIGHT.steps / LIGHT.to);
          if (root < LIGHT.steps) {
            const k = root | 0;
            const own =
              (starlight[k] as number) +
              ((starlight[k + 1] as number) - (starlight[k] as number)) * (root - k);
            const at = (sy | 0) * shells.wide + (sx | 0);
            const shell = between(shells.data, shells.wide, at, sx - (sx | 0), sy - (sy | 0));
            body = Math.max(0, own * shell * open - 0.012);
          }
        }
        const pale = body > 0 ? smooth(0.05, 0.5, body) : 0;
        const isNear = far < HEART;
        const lamp = isNear ? power * 0.6 * Math.exp(-far / 0.12) : 0;
        // The heart itself is so bright that it burns through.
        const blazes = isNear
          ? power * (0.55 * Math.exp(-far / 0.004) + 2.2 * Math.exp(-far / 0.0005))
          : 0;

        // What of it comes through the dust, the white light first.
        let t0 = 1;
        let t1 = 1;
        let t2 = 1;
        const px = (u * leanC + v * leanS) * dust.per + dust.wide / 2 - 0.5;
        const py = (v * leanC - u * leanS) * dust.per + dust.high / 2 - 0.5;
        if (px >= 0 && py >= 0 && px < dust.wide - 1 && py < dust.high - 1) {
          const at = ((py | 0) * dust.wide + (px | 0)) * 3;
          const under = at + dust.wide * 3;
          const gx = px - (px | 0);
          const gy = py - (py | 0);
          const { data } = dust;
          const w0 = (1 - gx) * (1 - gy);
          const w1 = gx * (1 - gy);
          const w2 = (1 - gx) * gy;
          const w3 = gx * gy;
          t0 =
            (data[at] as number) * w0 +
            (data[at + 3] as number) * w1 +
            (data[under] as number) * w2 +
            (data[under + 3] as number) * w3;
          t1 =
            (data[at + 1] as number) * w0 +
            (data[at + 4] as number) * w1 +
            (data[under + 1] as number) * w2 +
            (data[under + 4] as number) * w3;
          t2 =
            (data[at + 2] as number) * w0 +
            (data[at + 5] as number) * w1 +
            (data[under + 2] as number) * w2 +
            (data[under + 5] as number) * w3;
        }
        // Gas that the engine's light has reached.
        const cover = level[x] as number;
        let shines = 0;
        let glows = 0;
        if (hasGas) {
          const p = dx * way.dx + dy * way.dy;
          const below = lens * way.aside + p * way.toward;
          if (below > lens * 0.1) {
            const back = away / below;
            const gx = p * back * gas.per + gas.wide / 2 - 0.5;
            const gy =
              (dy * way.dx - dx * way.dy) * back * way.aside * gas.per + gas.high / 2 - 0.5;
            if (gx >= 0 && gy >= 0 && gx < gas.wide - 1 && gy < gas.high - 1) {
              const at = ((gy | 0) * gas.wide + (gx | 0)) * 2;
              const under = at + gas.wide * 2;
              const fx = gx - (gx | 0);
              const fz = gy - (gy | 0);
              const { data } = gas;
              shines =
                ((data[at] as number) * (1 - fx) + (data[at + 2] as number) * fx) * (1 - fz) +
                ((data[under] as number) * (1 - fx) + (data[under + 2] as number) * fx) * fz;
              if (shines > 0.002) {
                const delay = data[at + 1] as number;
                glows = falls * shines * smooth(6.2, 2.2, delay) * (1 - 0.6 * cover);
                shines *=
                  smooth(near, near - 0.6, delay) *
                  smooth(gone - 0.4, gone + 0.4, delay) *
                  fades *
                  (1 - 0.75 * cover) *
                  (1 + ECHO.much * sine(delay * ECHO.many - echo));
              }
            }
          }
        }

        // On paper two inks would cancel, so there the stronger one stands alone.
        const yields = dark ? 1 : Math.max(0, 1 - 2.4 * shines - 1.2 * cover);
        const behind = (body + lamp) * yields;
        // The outskirts are the oldest, and golden.
        const white = behind * t0 * (0.35 + 0.65 * pale);
        const gold = behind * t1 - white;
        const red = behind * (t2 - t1);

        const cell = row + ((x / CELL) | 0);
        const fx = (x % CELL) / CELL;
        const haze = between(hot, wide, cell, fx, fy) * (1 - 0.8 * cover) * t1;
        let torn = 0;
        let chill = 0;
        if (isTorn) {
          const softX = x / soft;
          const at = softRow + (softX | 0);
          const tx = softX - (softX | 0);
          torn = between(stars, across, at, tx, ty);
          torn /= 1 + 0.9 * torn;
          chill = between(cold, across, at, tx, ty) * t1;
        }
        const to = i * PARTS;
        const pales = white + torn;
        const lit = shines * (0.3 + 0.7 * t1);
        for (let c = 0; c < 3; c++) {
          let sum =
            (still[o + c] as number) * t1 +
            (sparks[o + c] as number) +
            haze * (blue[c] as number) +
            (radio[x * 3 + c] as number) +
            pales * (star[c] as number) +
            gold * (amber[c] as number) +
            red * (ember[c] as number);
          if (isNear) sum += blazes * (blaze[c] as number);
          if (hasGas) sum += lit * (teal[c] as number) + glows * (rose[c] as number);
          if (isTorn) sum += chill * (young[c] as number);
          light[to + c] = Math.max(sum, 0);
        }
        if (!dark) light[to + 3] = (1 - t1) * smooth(0.03, 0.3, body);
      }
    }
  };
  return { settle, maps, gather, clusters, ropes };
}
