/** Work that stops for breath every millisecond or so, so that it can be spread out. */
export type Steps<T> = Generator<void, T>;

/** Something made a step at a time, whoever asks, and then kept. */
export interface Kept<T> {
  /** Goes on with making it. */
  steps(): Steps<T>;
  /** It, made to its end at once if it isn't yet. */
  get(): T;
}

export function keep<T>(make: () => Steps<T>): Kept<T> {
  let work: Steps<T> | undefined;
  let made: { value: T } | undefined;
  /** Takes a step, and says whether it is made. */
  const step = () => {
    work ??= make();
    const { done, value } = work.next();
    if (done) made = { value };
    return made;
  };
  return {
    *steps() {
      while (!made && !step()) yield;
      return (made as { value: T }).value;
    },
    get() {
      while (!made) step();
      return made.value;
    },
  };
}
