import { type Galaxy, galaxyOf } from "./quasar-galaxy.ts";
import { gasOf } from "./quasar-gas.ts";
import { HOURS, lags, type Moment, momentOf } from "./quasar-lobes.ts";
import type { Plate } from "./quasar-plate.ts";
import { type Sky, skyOf } from "./quasar-sky.ts";
import { shows, streamOf } from "./quasar-stream.ts";
import { type View, viewOf } from "./quasar-view.ts";
import { type Kept, keep, type Steps } from "./steps.ts";

/** The two moments of the lobes an hour lies between, and how far it is from the first to
 * the second. From the last they fade into the night. */
export function momentsAt(hour: number): [from: number, to: number, by: number] {
  const last = HOURS.length - 1;
  const now = hour < 5 ? hour + 24 : hour;
  if (now < (HOURS[0] as number)) return [0, 0, 0];
  let from = last;
  while (now < (HOURS[from] as number)) from--;
  if (from === last) return [last, last, 0];
  const [start, end] = [HOURS[from] as number, HOURS[from + 1] as number];
  return [from, from + 1, (now - start) / (end - start)];
}

/** All there is at one size of stage, whatever the theme: each part is made when it is first
 * needed, or in between. */
export interface Place {
  view: View;
  galaxy: Kept<Galaxy>;
  sky: Kept<Sky>;
  gas: Kept<Plate>;
  stream: Kept<Float32Array[]>;
  /** For each lobe, the near one first, its moments. */
  lobes: readonly [near: Kept<Moment>[], far: Kept<Moment>[]];
  /** Makes what an hour's picture needs. */
  needs(hour: number): Steps<void>;
  /** Makes what will be needed once it is that hour, or on a large stage the rest of the day:
   * a phone would spend its battery on hours nobody looks at. */
  ahead(hour: number): Steps<void>;
}

function makePlace(width: number, height: number, small: boolean): Place {
  const view = viewOf(width, height, small);
  const lobe = (side: number) => HOURS.map((_, n) => keep(() => momentOf(side, n, small)));
  const place = {
    view,
    galaxy: keep(() => galaxyOf(small)),
    sky: keep(() => skyOf(view)),
    gas: keep(() => gasOf(small)),
    stream: keep(() => streamOf(small)),
    lobes: [lobe(0), lobe(1)] as const,
  };
  function* needs(hour: number): Steps<void> {
    for (const part of [place.galaxy, place.sky, place.gas]) yield* part.steps();
    if (shows(hour) > 0) yield* place.stream.steps();
    yield* lags.steps();
    const [from, to] = momentsAt(hour);
    for (const moments of place.lobes)
      for (const n of new Set([from, to])) yield* (moments[n] as Kept<Moment>).steps();
  }
  return {
    ...place,
    needs,
    *ahead(hour) {
      if (small) return yield* needs(hour);
      yield* place.stream.steps();
      for (const moments of place.lobes) for (const moment of moments) yield* moment.steps();
    },
  };
}

/** The place last made, for as long as a scene holds it: a new theme finds it there, and
 * once another background hangs, nothing holds its megabytes. */
let last: { key: string; place: WeakRef<Place> } | undefined;

export function placeOf(width: number, height: number, small: boolean): Place {
  const key = `${width}×${height} ${small}`;
  const kept = last?.key === key ? last.place.deref() : undefined;
  if (kept) return kept;
  const place = makePlace(width, height, small);
  last = { key, place: new WeakRef(place) };
  return place;
}
