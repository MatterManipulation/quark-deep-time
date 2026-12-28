/** The clock's day and the story's. The other files tell the story by its own hours, evenly:
 * its light comes on after 5, its jets break out at 8 and fail at 17, and the night after
 * that the clouds fade while a small galaxy falls in, which wakes it again. People look up
 * from 8 to 18, so on the clock the jets break out at 17, and the day before leads there:
 * the great clouds of the last waking in the morning, the small galaxy's fall over midday,
 * and the heart's light from half past three. */

/** Which hour of the story it is at an hour of the clock, both counted on past 24. Between
 * these it runs smoothly, and always forward. */
const TOLD = [
  [7, 17.7],
  [9, 19],
  [11, 21.6],
  [13, 25],
  [15, 29.2],
  [16, 30.75],
  [17, 32.15],
  [18, 33],
  [20, 34.6],
  [22, 36.4],
  [24.5, 38.6],
  [28, 40.6],
] as const;
const DAY = 24;

/** The `k`th of them, however many days on or back. */
const told = (k: number): [clock: number, story: number] => {
  const days = Math.floor(k / TOLD.length);
  const [clock, story] = TOLD[k - days * TOLD.length] as (typeof TOLD)[number];
  return [clock + days * DAY, story + days * DAY];
};
/** How fast the story runs between one of them and the next, and at one of them: there
 * nearer the slower side's pace, which is what keeps it from ever turning back. */
const pace = (k: number) => {
  const [[from, a], [to, b]] = [told(k), told(k + 1)];
  return (b - a) / (to - from);
};
const paceAt = (k: number) => 2 / (1 / pace(k - 1) + 1 / pace(k));

/** The story's hour, 0 to 24, at an hour of the clock, 0 to 24. */
export function storyAt(clock: number): number {
  const now = clock < TOLD[0][0] ? clock + DAY : clock;
  const next = TOLD.findIndex(([at]) => at > now);
  const k = (next < 0 ? TOLD.length : next) - 1;
  const [[from, a], [to, b]] = [told(k), told(k + 1)];
  const long = to - from;
  const t = (now - from) / long;
  const story =
    a * (2 * t ** 3 - 3 * t * t + 1) +
    paceAt(k) * long * (t ** 3 - 2 * t * t + t) +
    b * (3 * t * t - 2 * t ** 3) +
    paceAt(k + 1) * long * (t ** 3 - t * t);
  return story % DAY;
}
