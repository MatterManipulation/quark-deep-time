/** Work that can be left, and taken up again, at each `yield`. */
export type Growing<T> = Generator<undefined, T, undefined>;

/** Something that takes too long to make at once while a window opens: `grow` takes it a few
 * milliseconds further, `now` is it once it is made, and `whole` makes all that is left. */
export interface Gradual<T> {
  grow(): void;
  now(): T | undefined;
  whole(): T;
}
export function gradual<T extends object>(make: () => Growing<T>): Gradual<T> {
  let work: Growing<T> | undefined;
  let made: T | undefined;
  const grow = () => {
    if (made) return;
    work ??= make();
    const { done, value } = work.next();
    if (done) made = value;
  };
  return {
    grow,
    now: () => made,
    whole() {
      while (!made) grow();
      return made;
    },
  };
}

/** Cuts rows `from` to `to` into `parts` bands with about as much to do in each, going by how
 * much there is in every row: the first row of each band, and the end. */
export function evenly(work: Float32Array, from: number, to: number, parts: number): number[] {
  // An empty row still takes a look.
  const inRow = (y: number) => (work[y] as number) + 1;
  let all = 0;
  for (let y = from; y < to; y++) all += inRow(y);
  const cuts = [from];
  let sum = 0;
  for (let y = from; y < to; y++) {
    if (sum >= (all * cuts.length) / parts) cuts.push(y);
    sum += inRow(y);
  }
  while (cuts.length <= parts) cuts.push(to);
  return cuts;
}
