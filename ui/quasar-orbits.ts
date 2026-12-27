import type { Aim } from "./quasar-aim.ts";
import { type Circling, circled } from "./quasar-galaxy.ts";
import type { Inks } from "./quasar-inks.ts";
import type { Over, Patch } from "./quasar-over.ts";
import type { Place } from "./quasar-place.ts";
import type { IsTurn } from "./quasar-rhythm.ts";
import { seenAt } from "./quasar-view.ts";
import { noise, smooth } from "./scene-noise.ts";

/** They move in turns, one of so many at a paint, and the smaller the galaxy is on the stage
 * the more: `far` is that number times the pixels a length of 1 has, so that between two
 * turns none goes farther than a third of a pixel, or from close by a whole one. */
const TURNS = { least: 8, most: 64, far: 730 } as const;

/** How ragged a small cloud is at a place in it, 0 to 1: its own way, wherever it goes. */
const ragged = ({ round }: Circling, own: number, dx: number, dy: number) =>
  noise((2 * dx) / own + round * 9, (2 * dy) / own + 40, 256, 151);

/** What goes round the galaxy's heart with its dust: newborn stars, the gas they light, and
 * small dark clouds. So slowly that one is only sure of it after a while. */
export function orbitsOf(place: Place, kinds: Inks["kinds"], { patch }: Over) {
  const { view } = place;
  const { width, height } = view;
  /** What each has laid on the stage. */
  const laid: Patch[] = [];
  /** Goes through the pixels round a place, with how near its middle each is, squared. */
  const round = (
    x: number,
    y: number,
    own: number,
    each: (at: number, far: number, i: number, j: number) => void,
  ) => {
    const reach = Math.ceil(own * 2);
    for (let j = Math.floor(y) - reach; j <= y + reach; j++)
      for (let i = Math.floor(x) - reach; i <= x + reach; i++) {
        if (i < 0 || j < 0 || i >= width || j >= height) continue;
        const far = ((i + 0.5 - x) ** 2 + (j + 0.5 - y) ** 2) / (own * own);
        if (far < 4) each(j * width + i, far, i, j);
      }
  };

  /** Moves those whose turn it is. */
  return (tick: number, { eye }: Aim, isTurn: IsTurn) => {
    const { young, nests, flecks } = place.galaxy.get();
    // Far away, many share a pixel.
    const near = Math.min(1, (eye.unit / 130) ** 0.8);
    const turns = Math.round(Math.min(TURNS.most, Math.max(TURNS.least, TURNS.far / eye.unit)));
    let k = 0;
    /** Takes one off the stage, and gives what it lays there next, if it is its turn. */
    const lift = () => {
      const one = k++;
      if (!isTurn(one, turns)) return;
      laid[one] ??= patch();
      const mine = laid[one];
      mine.clear();
      return mine;
    };
    for (const one of flecks) {
      const mine = lift();
      if (!mine) continue;
      const at = circled(one, tick);
      // Only what is before the starlight is seen against it.
      const before = one.bright * smooth(0.05, 0.5, at.z) * Math.min(1, eye.unit / 45);
      if (before <= 0) continue;
      const [x, y, scale] = seenAt(view, eye, at);
      const own = Math.max(0.7, one.wide * scale);
      round(x, y, own, (pixel, far, i, j) => {
        const torn = own < 1.2 ? 1 : 2 * ragged(one, own, i - x, j - y);
        mine.shade(pixel, Math.min(0.9, before * torn * Math.exp(-far * 1.2)));
      });
    }
    for (const one of young) {
      const mine = lift();
      if (!mine) continue;
      const [x, y] = seenAt(view, eye, circled(one, tick));
      mine.drop(x, y, near * one.bright, kinds.young);
    }
    for (const one of nests) {
      const mine = lift();
      if (!mine) continue;
      const [x, y, scale] = seenAt(view, eye, circled(one, tick));
      const own = Math.max(0.7, one.wide * scale);
      const much = one.bright * Math.min(1, (one.wide * scale) ** 0.7);
      round(x, y, own, (pixel, far, i, j) => {
        // Its gas is torn by the stars in it.
        const torn = own < 1.2 ? 1 : 0.35 + 1.3 * ragged(one, own, i - x, j - y);
        mine.add(pixel, much * torn * Math.exp(-far * 1.4), kinds.nest);
      });
    }
  };
}
