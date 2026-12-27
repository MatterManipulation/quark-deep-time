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
