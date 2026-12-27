import { pixelArt } from "@matter/ui";
import type { Inks } from "./moonbirth-inks.ts";

const { hash, seeded, threshold } = pixelArt;

/** One place that may glitter to so many pixels, and how bright it must be to. */
const APART = 420;
const BRIGHT = 0.5;
/** Every so many ticks each of them is painted. */
const TURNS = 2;
/** A place on a body as dark as this may be under a storm. */
const DARK = 0.05;
/** So many ticks go by between one bolt and the next at least, and at a beat it comes or not. */
const BEAT = 26;
const COMES = 0.55;

/** The small life between one picture and the next: melt that flickers, grains and waves that
 * glint, and lightning in the night under the clouds. */
export function createLife(inks: Inks, words: Uint32Array, width: number, height: number) {
  const next = seeded(0x11fe);
  const rows: { x: number; beat: number }[][] = Array.from({ length: height }, () => []);
  const count = Math.round((width * height) / APART);
  for (let n = 0; n < count; n++)
    rows[Math.floor(next() * height)]?.push({ x: Math.floor(next() * width), beat: next() });
  /** Each place's light, as its row was last painted; none where it doesn't glitter. */
  const light = rows.map((row) => new Float32Array(row.length * 3));
  const storms = new Set<number>();
  let struck: { at: number; was: number }[] = [];
  const air = inks.lights.air;

  return {
    /** Takes note of a row just painted. */
    note(y: number, own: Float32Array, deep: Float32Array, clouded: boolean) {
      for (const [n, { x }] of (rows[y] ?? []).entries()) {
        const most = Math.max(
          own[x * 3] as number,
          own[x * 3 + 1] as number,
          own[x * 3 + 2] as number,
        );
        const kept = light[y] as Float32Array;
        for (let k = 0; k < 3; k++)
          kept[n * 3 + k] = most > BRIGHT ? (own[x * 3 + k] as number) : 0;
        const body = (deep[x] as number) < Number.POSITIVE_INFINITY;
        if (clouded && body && most < DARK) storms.add(y * width + x);
        else storms.delete(y * width + x);
      }
    },
    /** Paints what glitters at a tick. */
    glint(tick: number) {
      for (const { at, was } of struck) words[at] = was;
      struck = [];
      for (let y = ((tick % TURNS) + TURNS) % TURNS; y < height; y += TURNS)
        for (const [n, { x, beat }] of (rows[y] as (typeof rows)[number]).entries()) {
          const [r, g, b] = (light[y] as Float32Array).subarray(n * 3, n * 3 + 3);
          if (!r && !g && !b) continue;
          const slow = Math.sin((tick % 1_000_003) * (0.05 + 0.09 * beat) + beat * 90);
          const swell = 1 + 0.9 * Math.max(0, slow) ** 5 - 0.14 * Math.max(0, -slow);
          words[y * width + x] = inks.ink(
            (r as number) * swell,
            (g as number) * swell,
            (b as number) * swell,
            threshold(x, y),
            true,
          );
        }
      const beat = Math.floor(tick / BEAT);
      const since = tick - beat * BEAT;
      // The same bolt flares again a moment later.
      if ((since !== 0 && since !== 2) || storms.size === 0) return;
      if (hash(beat % 1e9, 1) > COMES) return;
      const which = Math.floor(hash(beat % 1e9, 2) * storms.size);
      const at = [...storms][which] as number;
      const bolt = inks.ink(air[0] * 1.6, air[1] * 1.6, air[2] * 1.6, 0.5, true);
      const glow = inks.ink(air[0] * 0.3, air[1] * 0.3, air[2] * 0.3, 0.5, true);
      const lights = [at, at - 1, at + 1, at - width, at + width, at + width + 1];
      for (const [n, i] of lights.entries()) {
        if (i < 0 || i >= words.length) continue;
        struck.push({ at: i, was: words[i] as number });
        words[i] = n ? glow : bolt;
      }
    },
  };
}
