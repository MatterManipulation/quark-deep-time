import { collisionTime } from "../../ui/andromeda-model.ts";

const HOUR = 3_600_000;
/** Four in the morning, when Andromeda's story starts. */
export const DAWN = new Date(2026, 9, 22, 4).getTime();
/** When, in the day that follows, Andromeda's sky stands `gyr` billion years ahead. */
export function whenAhead(gyr: number): number {
  let [before, after] = [DAWN, DAWN + 24 * HOUR - 1];
  while (after - before > 1) {
    const middle = Math.floor((before + after) / 2);
    if (collisionTime(middle) < gyr) before = middle;
    else after = middle;
  }
  return after;
}
/** The time on the clock at `hour` of that day, past midnight if it is over 24. */
export const clockAt = (hour: number) => DAWN + (hour - 4) * HOUR;
