import { pixelArt } from "@matter/ui";
import { since } from "./quasar-day.ts";
import type { Eye, View } from "./quasar-view.ts";
import { smooth } from "./scene-noise.ts";
import type { Steps } from "./steps.ts";

/** A small galaxy that falls in overnight and is torn apart. Its stars and its cold gas are
 * followed one by one in the pull of the great galaxy and its own; the gas rubs against
 * itself, sinks to the heart, and wakes the engine. Lengths are the great galaxy's half-light
 * radii, times are hours of the story. */

/** When it comes, how many stars and clouds of gas it has, and how long we follow them. */
const FALLS = { from: 17.6, stars: 11000, gas: 7000, hours: 14 } as const;
/** The hours between two steps, and how many steps between two pictures of it. */
const [STEP, EVERY] = [0.04, 8] as const;
/** How fast anything circles the great galaxy, and how far its heart's pull is softened. */
const PULL = { speed: 2.9, soft: 0.45 } as const;
/** The small galaxy: how large it is, how far from its middle its own pull gives way to the
 * great one's, and how fast its stars stir. */
const BODY = { size: 0.17, edge: 0.32, stir: 0.11 } as const;
/** From when its stars come loose, and by when the last have, in hours after it comes. */
const LOOSE = { from: 1.2, to: 11.5 } as const;
/** One in so many of its stars is a bright cluster. */
const CLUSTER = 19;
/** What slows the small galaxy, and its loose gas, an hour. */
const DRAG = { body: 0.045, gas: 0.3 } as const;

/** Where it starts and how it moves, in the plane it circles in, and that plane as we see it. */
const START = { x: 7.4, y: 0, u: -0.4, v: 1.15 } as const;
const PLANE = { a: [-0.78, 0.52, 0.35], b: [0.42, 0.78, -0.46], n: [0.45, 0.32, 0.8] } as const;

/** On a small stage each stands for so many of them, where many share a pixel anyway. */
const FEWER = 2;

/** Where each is at every so many steps, aside, down and toward us. */
export function* streamOf(small: boolean): Steps<Float32Array[]> {
  const fewer = small ? FEWER : 1;
  const [many, total] = [FALLS.stars / fewer, (FALLS.stars + FALLS.gas) / fewer];
  const next = pixelArt.seeded(0x9b1d);
  const bell = () => next() + next() + next() + next() - 2;
  const at = new Float32Array(total * 3);
  const speed = new Float32Array(total * 3);
  const lies = new Float32Array(total * 3);
  const loose = new Float32Array(total);
  const steps = Math.round(FALLS.hours / STEP);
  for (let k = 0; k < total; k++) {
    if (k % 4000 === 0) yield;
    const wide = BODY.size * (0.25 + 2.3 * next() ** 1.5);
    // A small spinning disc, seen aslant.
    for (const [c, flat] of [1.25, 0.75, 0.4].entries()) lies[k * 3 + c] = bell() * wide * flat;
    // They come loose in bursts, more at one time than at another, which leaves the stream
    // lumps and gaps.
    let when = next() ** (k < many ? 1 : 1.7);
    when += 0.04 * Math.sin(when * 31 + 1) + 0.017 * Math.sin(when * 73);
    loose[k] = (LOOSE.from + (LOOSE.to - LOOSE.from) * when) / STEP;
  }
  let [mx, my, mu, mv] = [START.x, START.y, START.u, START.v] as [number, number, number, number];
  const toward = (far: number) => (-PULL.speed * PULL.speed * STEP) / (far + PULL.soft * PULL.soft);
  const frames: Float32Array[] = [];
  for (let step = 0; step <= steps; step++) {
    if (step % EVERY === 0) {
      const seen = new Float32Array(total * 3);
      for (let k = 0, i = 0; k < total; k++, i += 3) {
        const held = step < (loose[k] as number);
        const x = held ? mx + (lies[i] as number) : (at[i] as number);
        const y = held ? my + (lies[i + 1] as number) : (at[i + 1] as number);
        const z = held ? (lies[i + 2] as number) : (at[i + 2] as number);
        for (const c of [0, 1, 2] as const)
          seen[i + c] = x * PLANE.a[c] + y * PLANE.b[c] + z * PLANE.n[c];
      }
      frames.push(seen);
    }
    const far = Math.hypot(mx, my);
    const by = toward(far * far);
    const slow = 1 - DRAG.body * STEP;
    [mu, mv] = [(mu + mx * by) * slow, (mv + my * by) * slow];
    [mx, my] = [mx + mu * STEP, my + mv * STEP];
    for (let k = 0, i = 0; k < total; k++, i += 3) {
      const free = loose[k] as number;
      if (step < free) continue;
      if (step < free + 1) {
        // It leaves by the near side and runs ahead, or by the far side and lags.
        const side = next() < 0.5 ? -1 : 1;
        const off = side * BODY.edge * (0.6 + 0.6 * next()) * (far / 4);
        at[i] = mx + (mx / far) * off + 0.6 * (lies[i] as number);
        at[i + 1] = my + (my / far) * off + 0.6 * (lies[i + 1] as number);
        at[i + 2] = 0.6 * (lies[i + 2] as number);
        const turn = 1 + (0.55 * off) / far;
        speed[i] = mu * turn + BODY.stir * bell();
        speed[i + 1] = mv * turn + BODY.stir * bell();
        speed[i + 2] = BODY.stir * bell();
        continue;
      }
      const [x, y, z] = [at[i] as number, at[i + 1] as number, at[i + 2] as number];
      const pull = toward(x * x + y * y + z * z);
      // Loose gas loses its speed to the gas it runs into.
      const rub = k < many ? 1 : 1 - DRAG.gas * STEP * (0.35 + (k % 97) / 97);
      const u = ((speed[i] as number) + x * pull) * rub;
      const v = ((speed[i + 1] as number) + y * pull) * rub;
      const w = ((speed[i + 2] as number) + z * pull) * rub;
      speed[i] = u;
      speed[i + 1] = v;
      speed[i + 2] = w;
      at[i] = x + u * STEP;
      at[i + 1] = y + v * STEP;
      at[i + 2] = z + w * STEP;
    }
    yield;
  }
  return frames;
}

/** Whether any of it is to be seen at an hour, 0 to 1. */
export function shows(hour: number): number {
  const age = since(hour, FALLS.from);
  return smooth(0.3, 2.2, age) * (1 - smooth(12.5, 18.5, age));
}

/** Adds the light of the small galaxy at an hour, on a grid `wide` across whose places are
 * `cell` pixels: its stars to `star`, its gas to `cold`. The grid is soft, as the light of so
 * many stars is; its brightest clusters, which stand out, go to `spark`. */
export function lightStream(
  { lens }: View,
  { cx, cy, away, unit }: Eye,
  frames: readonly Float32Array[],
  hour: number,
  { wide, cell }: { wide: number; cell: number },
  star: Float32Array,
  cold: Float32Array,
  spark: (x: number, y: number, much: number, which: number) => void,
) {
  const age = since(hour, FALLS.from);
  const high = star.length / wide;
  // It slows to rest rather than stop.
  const rest = FALLS.hours - 2.2;
  const time = age < rest ? age : rest + 2.1 * (1 - Math.exp(-(age - rest) / 2.1));
  const place = Math.min(frames.length - 1.001, time / (STEP * EVERY));
  const [from, by] = [Math.floor(place), place % 1];
  const [a, b] = [frames[from], frames[from + 1]] as [Float32Array, Float32Array];
  const total = a.length / 3;
  const fewer = (FALLS.stars + FALLS.gas) / total;
  const each = (fewer * shows(hour) * unit * unit) / (3800 * cell * cell);
  const glints = shows(hour) * Math.min(1, unit / 90) * smooth(0.5, 5, age);
  for (let k = 0, o = 0; k < total; k++, o += 3) {
    const isGas = k >= FALLS.stars / fewer;
    const at = (c: 0 | 1 | 2) =>
      (a[o + c] as number) + ((b[o + c] as number) - (a[o + c] as number)) * by;
    const near = away - at(2);
    if (near < away * 0.15) continue;
    const scale = lens / near;
    const [x, y] = [cx + at(0) * scale, cy + at(1) * scale];
    if ((k * fewer) % CLUSTER < fewer)
      spark(x, y, glints * (0.06 + 0.5 * (((k * 7) % 113) / 113) ** 6), k);
    const [px, py] = [x / cell - 1, y / cell - 1];
    const [i, j] = [Math.floor(px), Math.floor(py)];
    if (i < 0 || j < 0 || i >= wide - 3 || j >= high - 3) continue;
    const [fx, fy] = [px - i, py - j];
    const list = isGas ? cold : star;
    const much = each * (isGas ? 0.02 : 0.026 * (1 - 0.45 * smooth(6, 1.5, age)));
    // Each stands for a million, and is spread over a few places.
    for (let row = 0; row < 3; row++) {
      const down = much * (row === 0 ? 1 - fy : row === 1 ? 1 : fy);
      const spot = (j + row) * wide + i;
      list[spot] = (list[spot] as number) + down * (1 - fx);
      list[spot + 1] = (list[spot + 1] as number) + down;
      list[spot + 2] = (list[spot + 2] as number) + down * fx;
    }
  }
}
