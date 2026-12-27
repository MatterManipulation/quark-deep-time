import { type Kept, keep, type Steps } from "./steps.ts";
import { type Face, faceInSteps } from "./supernova-ball.ts";
import { type Moment, momentAt } from "./supernova-day.ts";
import { EJECTA, ejectaInSteps } from "./supernova-ejecta.ts";
import { type Fireball, fireballInSteps } from "./supernova-fireball.ts";
import type { Sheet } from "./supernova-sheet.ts";
import { SHOCK, shockInSteps } from "./supernova-shock.ts";

/** What every picture is made from. It is the same in every theme, and worked out once for phones
 * and once for all else. */
export interface Gas {
  face: Kept<Face>;
  fireball: Kept<Fireball>;
  ejecta: Kept<Sheet[]>;
  shock: Kept<Sheet[]>;
}

/** Each made of so many parcels a side. */
const gasOf = (face: number, fireball: number, ejecta: number, shock: number): Gas => ({
  face: keep(() => faceInSteps(face)),
  fireball: keep(() => fireballInSteps(fireball)),
  ejecta: keep(() => ejectaInSteps(ejecta)),
  shock: keep(() => shockInSteps(shock)),
});
const FINE = gasOf(420, 92, EJECTA, SHOCK);
const COARSE = gasOf(210, 92, 85, 113);
/** A phone's stage whose side, were it square, is under so many pixels can't show the finest gas. */
const SMALL = 280;

export const isCoarse = (small: boolean, unit: number) => small && unit < SMALL;
export const gasFor = (coarse: boolean) => (coarse ? COARSE : FINE);

/** What of it a picture of a moment takes. */
export const takes = {
  /** Once it is torn, nothing of the star's face is left. */
  face: ({ solid, torn }: Moment) => solid > 0 && torn < 0.999,
  fireball: ({ solid, torn }: Moment) => solid > 0 && torn > 0.01,
  echo: ({ echoes, echo }: Moment) => echoes > 0.01 && echo > 0,
  ejecta: ({ ejecta }: Moment) => ejecta > 0.01,
  wisps: ({ wisps }: Moment) => wisps > 0.01,
  shock: ({ shock }: Moment) => shock > 0.01,
};

/** Works out the gas that the next few minutes take. */
export function* gasSoon(gas: Gas, hour: number): Steps<void> {
  for (const m of [momentAt(hour), momentAt((hour + SOON) % 24)]) {
    if (takes.face(m)) yield* gas.face.steps();
    if (takes.fireball(m)) yield* gas.fireball.steps();
    if (takes.echo(m) || takes.ejecta(m) || takes.wisps(m)) yield* gas.ejecta.steps();
    if (takes.shock(m)) yield* gas.shock.steps();
  }
}
/** How long the rest may take to be worked out, in hours. */
const SOON = 0.2;

/** Works out all of it, in the order the hours after this one take it. */
export function* gasLater(gas: Gas, hour: number): Steps<void> {
  for (let on = 0; on < 24; on += SOON) {
    yield* gasSoon(gas, (hour + on) % 24);
    yield;
  }
}
