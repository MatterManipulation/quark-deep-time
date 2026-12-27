import type { Aim } from "./quasar-aim.ts";
import { tail } from "./quasar-day.ts";
import { flaresOf } from "./quasar-flares.ts";
import { glintsOf } from "./quasar-glints.ts";
import type { Inks } from "./quasar-inks.ts";
import type { mapsOf } from "./quasar-maps.ts";
import { orbitsOf } from "./quasar-orbits.ts";
import type { Over } from "./quasar-over.ts";
import type { Place } from "./quasar-place.ts";
import type { IsTurn } from "./quasar-rhythm.ts";
import { threadsOf } from "./quasar-threads.ts";

/** All that lives in the picture from one tick to the next. The picture under it changes too,
 * but takes seconds to. */
export function lifeOf(
  place: Place,
  { kinds }: Inks,
  over: Over,
  { clusters, ropes }: Pick<ReturnType<typeof mapsOf>, "clusters" | "ropes">,
) {
  const { width, height } = place.view;
  const glints = glintsOf(place, kinds, over, clusters);
  const flares = flaresOf(place, kinds, over, ropes);
  const threads = threadsOf(width, height, over);
  const orbit = orbitsOf(place, kinds, over);
  let paints = 0;
  let isNew = true;
  const isTurn: IsTurn = (one, of) => isNew || (paints + one) % of === 0;
  return {
    /** Chooses what comes to light in the `long` ticks from `tick` on. */
    rouse: glints.rouse,
    /** Lays it all over the picture, as it is at a tick. */
    light(tick: number, aim: Aim) {
      orbit(tick, aim, isTurn);
      glints.light(tick);
      flares.light(tick, aim, isTurn);
      const { hour, eye } = aim;
      const heart = { cx: eye.cx, cy: eye.cy, clear: 1.9 * eye.unit };
      threads.light(tick, hour > 8 && tail(hour) < 0.5, heart, isTurn);
      paints++;
      isNew = false;
    },
    /** Lets go of all that hung on the picture before, when another takes its place. */
    forget() {
      isNew = true;
      glints.forget();
      flares.forget();
      threads.forget();
    },
  };
}
