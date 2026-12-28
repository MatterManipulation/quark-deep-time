import { spread } from "./quasar-day.ts";
import type { Span } from "./quasar-jets.ts";
import type { Moment } from "./quasar-lobes.ts";
import { momentsAt, type Place } from "./quasar-place.ts";
import { type Eye, eyeAt, type Way } from "./quasar-view.ts";

/** One lobe at one hour. */
export interface Lobe extends Span {
  way: Way;
  mirror: 1 | -1;
  between: readonly [Moment, Moment, number];
}
/** What a picture is of, and from where. */
export interface Aim {
  tick: number;
  hour: number;
  eye: Eye;
  lobes: readonly [near: Lobe, far: Lobe];
}

export function aimAt({ view, lobes }: Place, tick: number, hour: number): Aim {
  const [from, to, by] = momentsAt(hour);
  const risen = spread(hour);
  const lobe = (way: Way, side: 0 | 1): Lobe => {
    const moments = lobes[side];
    const [a, b] = [moments[from]?.get(), moments[to]?.get()] as [Moment, Moment];
    // It bursts out, and then ever slower: the gas it has to push aside is ever more.
    const front = way.reach * (a.long + (b.long - a.long) * by) ** 1.5 * (1 + 0.14 * risen);
    const base = Math.min(0.9, front * (0.22 - 0.02 * risen));
    return { way, mirror: side === 0 ? 1 : -1, between: [a, b, by], front, base };
  };
  return { tick, hour, eye: eyeAt(view, hour), lobes: [lobe(view.near, 0), lobe(view.far, 1)] };
}
