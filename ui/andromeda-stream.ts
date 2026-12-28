import { pixelArt } from "@matter/ui";
import { cross, pull, type Vector } from "./andromeda-tide.ts";
import { smooth } from "./noise.ts";

const { hash } = pixelArt;

/** The last small galaxy to fall in: a dwarf that circles the new one, and is
 * drawn out a little at a time, ahead and behind, into one faint stream that wraps
 * round it. Its stars are followed one by one, as Triangulum's are, in the pull of
 * the new galaxy alone. */

/** When it comes into sight, and how much slower it goes than it would: slow
 * enough to be seen to drift and not to fly, though the night's story runs fast. */
export const DWARF = { from: 9, pace: 0.12, stars: 16000 } as const;
/** Billions of years of its own fall between two steps. */
const STEP = 0.004;
/** It starts `out` kiloparsecs off, at its farthest, going `across` at that many
 * kiloparsecs per billion years; the halo's friction draws it closer. */
const FALL = { out: 46, across: 175, drag: 0.22 } as const;
/** How far from its middle its own pull ends, in kiloparsecs, how large its body
 * is, and the speeds its stars have within it. */
const [EDGE, BODY, STIR] = [2.9, 0.95, 7.5] as const;
/** The time, in its own fall, from which its stars come loose, and when the last do. */
const [LOOSE, SPENT] = [0.1, 1] as const;

/** The plane it circles in: `a` toward where it comes from, `b` the way it goes. */
const PLANE = (() => {
  const a: Vector = [0.321, 0.685, 0.654];
  const n = cross(a, [0.882, -0.468, 0.058]);
  return { a, b: cross(n, a), n };
})();

/** The dwarf's middle at every step: across and along its plane, and its speed. */
const path: [number, number, number, number][] = [];
function middle(step: number): readonly [number, number, number, number] {
  if (path.length === 0) path.push([FALL.out, 0, 0, FALL.across]);
  while (path.length <= step) {
    let [x, y, u, v] = path[path.length - 1] as [number, number, number, number];
    const half = STEP / 2;
    [x, y] = [x + u * half, y + v * half];
    const by = pull(x * x + y * y, STEP);
    const slow = 1 - FALL.drag * STEP;
    [u, v] = [(u + x * by) * slow, (v + y * by) * slow];
    path.push([x + u * half, y + v * half, u, v]);
  }
  return path[step] as [number, number, number, number];
}

/** Its stars at one step: x, y and z of each in its own plane, and their speeds. */
interface Flight {
  step: number;
  at: Float32Array;
  speed: Float32Array;
}
/** When each star comes loose, in steps, and where in the dwarf it was. */
const crew = (() => {
  let made: { loose: Float32Array; lies: Float32Array; side: Float32Array } | undefined;
  return () => {
    if (made) return made;
    const next = pixelArt.seeded(0xd3a7f);
    const bell = () => next() + next() + next() + next() - 2;
    const { stars } = DWARF;
    const loose = new Float32Array(stars);
    const lies = new Float32Array(stars * 3);
    const side = new Float32Array(stars);
    for (let star = 0; star < stars; star++) {
      loose[star] = (LOOSE + (SPENT - LOOSE) * next() ** 0.8) / STEP;
      side[star] = next() < 0.5 ? -1 : 1;
      const wide = BODY * (0.15 + 1.5 * next() ** 1.6);
      for (let k = 0; k < 3; k++) lies[star * 3 + k] = bell() * wide;
    }
    made = { loose, lies, side };
    return made;
  };
})();

let last: Flight | undefined;
/** Its stars at `step`, worked out from where they last were, handing back often.
 * Each works on a copy, for two skies may be at it at once. */
function* flown(step: number): Generator<void, Flight> {
  const { loose, lies, side } = crew();
  const from = last && last.step <= step ? last : undefined;
  if (from?.step === step) return from;
  const at = (from?.at ?? lies).slice();
  const speed = from?.speed.slice() ?? new Float32Array(lies.length);
  for (let now = (from?.step ?? 0) + 1; now <= step; now++) {
    const [mx, my, mu, mv] = middle(now);
    const far = Math.hypot(mx, my);
    const [ox, oy] = [mx / far, my / far];
    const half = STEP / 2;
    for (let star = 0, i = 0; star < loose.length; star++, i += 3) {
      const free = loose[star] as number;
      if (now < free) continue;
      if (now < free + 1) {
        // It leaves by the near side, and runs ahead, or by the far side, and lags.
        const by = (side[star] as number) * EDGE * (far / 35) * (0.5 + hash(star, 3));
        const [jx, jy, jz] = [lies[i] as number, lies[i + 1] as number, lies[i + 2] as number];
        at[i] = mx + ox * by + 0.8 * jx;
        at[i + 1] = my + oy * by + 0.8 * jy;
        at[i + 2] = 0.8 * jz;
        // It keeps the dwarf's own turn about the galaxy.
        const turn = 1 + (0.6 * by) / far;
        speed[i] = mu * turn + STIR * jy;
        speed[i + 1] = mv * turn + STIR * jz;
        speed[i + 2] = STIR * jx;
        continue;
      }
      const x = (at[i] as number) + (speed[i] as number) * half;
      const y = (at[i + 1] as number) + (speed[i + 1] as number) * half;
      const z = (at[i + 2] as number) + (speed[i + 2] as number) * half;
      const by = pull(x * x + y * y + z * z, STEP);
      const [u, v, w] = [
        (speed[i] as number) + x * by,
        (speed[i + 1] as number) + y * by,
        (speed[i + 2] as number) + z * by,
      ];
      [speed[i], speed[i + 1], speed[i + 2]] = [u, v, w];
      [at[i], at[i + 1], at[i + 2]] = [x + u * half, y + v * half, z + w * half];
    }
    if (now % 4 === 0) yield;
  }
  last = { step, at, speed };
  return last;
}

/** How brightly the dwarf and its stream show at `time`, 0–1. */
export const streamShows = (time: number) =>
  smooth(DWARF.from, DWARF.from + 0.5, time) * (1 - 0.8 * smooth(18.5, 22.5, time));

/** The dwarf at `time`: where its stars are, x, y and z of each; which of them it
 * still holds, and how large a share of them, 0–1; and its middle. */
export function* dwarfAt(time: number): Generator<
  void,
  {
    at: Float32Array;
    held: (star: number) => boolean;
    whole: number;
    middle: Vector;
    /** Which way one of its stars goes, in kiloparsecs per billion years of its fall. */
    going: (star: number) => Vector;
  }
> {
  const steps = Math.max(0, ((time - DWARF.from) * DWARF.pace) / STEP);
  const [step, on] = [Math.floor(steps), (steps % 1) * STEP];
  const { at, speed } = yield* flown(step);
  const { loose, lies } = crew();
  const { a, b, n } = PLANE;
  const [mx, my, mu, mv] = middle(step);
  const seen = new Float32Array(at.length);
  const isHeld = (star: number) => step < (loose[star] as number);
  for (let star = 0, i = 0; star < loose.length; star++, i += 3) {
    const held = isHeld(star);
    const x = held
      ? mx + mu * on + (lies[i] as number)
      : (at[i] as number) + (speed[i] as number) * on;
    const y = held
      ? my + mv * on + (lies[i + 1] as number)
      : (at[i + 1] as number) + (speed[i + 1] as number) * on;
    const z = held
      ? (lies[i + 2] as number)
      : (at[i + 2] as number) + (speed[i + 2] as number) * on;
    for (let k = 0; k < 3; k++)
      seen[i + k] = x * (a[k] as number) + y * (b[k] as number) + z * (n[k] as number);
  }
  let kept = 0;
  for (let star = 0; star < loose.length; star++) if (isHeld(star)) kept++;
  const [cx, cy] = [mx + mu * on, my + mv * on];
  return {
    at: seen,
    held: isHeld,
    whole: kept / loose.length,
    going: (star) => {
      const i = star * 3;
      const [u, v, w] = isHeld(star)
        ? [mu, mv, 0]
        : [speed[i] as number, speed[i + 1] as number, speed[i + 2] as number];
      return [
        u * a[0] + v * b[0] + w * n[0],
        u * a[1] + v * b[1] + w * n[1],
        u * a[2] + v * b[2] + w * n[2],
      ];
    },
    middle: [cx * a[0] + cy * b[0], cx * a[1] + cy * b[1], cx * a[2] + cy * b[2]],
  };
}
