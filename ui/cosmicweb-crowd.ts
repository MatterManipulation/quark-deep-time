import { pixelArt } from "@matter/ui";
import { smooth } from "./scene-noise.ts";

const { hash } = pixelArt;

/** What is new in a picture comes in over so many ticks, and what has left it goes. */
const EASES = 16;

/** The next time something shines up: from when, for how many ticks and how strongly, and
 * the ticks its turn begins and is over. */
interface Turn {
  from: number;
  takes: number;
  strong: number;
  begins: number;
  over: number;
}
/** When something shines that comes and goes on its own time: once in `every` ticks, each
 * time at another moment, as long and as bright as chance has it, or only so `often`. */
function turnOf(
  which: number,
  tick: number,
  every: number,
  [least, most]: readonly [number, number],
  often: number,
): Turn {
  const own = Math.floor(hash(which, 1) * every);
  const turn = Math.floor((tick + own) / every);
  const chance = which ^ turn;
  const begins = turn * every - own;
  const takes = least + (most - least) * hash(chance, 2);
  return {
    from: begins + hash(chance, 3) * (every - takes),
    takes,
    // Few are strong and many faint.
    strong: hash(chance, 5) > often ? 0 : 0.3 + 0.7 * hash(chance, 4) ** 2,
    begins,
    over: begins + every,
  };
}
/** How brightly something shines so far through its time, 0 to 1. */
const swell = (at: number) => smooth(0, 0.42, at) * (1 - smooth(0.42, 1, at));

/** Something of a picture that comes and goes, and how much of it is there, 0 to 1. */
interface Held<T> {
  one: T;
  /** How it is in the newest picture, if it still shines as it was in the one before. */
  later: T | undefined;
  /** How much of it was there at a tick: from then on it comes, if it `stays`, or goes. */
  was: number;
  since: number;
  stays: boolean;
  /** How strongly it shines in the picture now, for whoever keeps that. */
  shows: number;
  turn: Turn | undefined;
  /** It is dark from a tick until another, and needs no seeing to. */
  rests: number;
  wakes: number;
}
const hereAt = <T>({ was, since, stays }: Held<T>, tick: number) =>
  Math.max(0, Math.min(1, was + ((stays ? 1 : -1) * (tick - since)) / EASES));
/** Things that come and go with the pictures, and shine up on their own time in between. */
export function crowdOf<T extends { which: number }>() {
  let held: Held<T>[] = [];
  return {
    /** Takes those of a new picture, all there at once if it is `sudden`. What shines just
     * now does so to its end where it began, or it would jump. */
    renew(next: readonly T[], tick: number, sudden: boolean) {
      if (sudden) held = [];
      const known = new Map(held.map((own) => [own.one.which, own]));
      const come = next.map((one) => {
        const own = known.get(one.which);
        known.delete(one.which);
        const { from, takes, strong } = own?.turn ?? { from: 0, takes: 0, strong: 0 };
        const shines = strong > 0 && tick > from && tick < from + takes;
        return own
          ? {
              ...own,
              one: shines ? own.one : one,
              later: shines ? one : undefined,
              was: hereAt(own, tick),
              since: tick,
              stays: true,
            }
          : {
              one,
              later: undefined,
              was: sudden ? 1 : 0,
              since: tick,
              stays: true,
              shows: 0,
              turn: undefined,
              rests: 0,
              wakes: 0,
            };
      });
      const gone = [...known.values()].filter((own) => hereAt(own, tick) > 0);
      held = [
        ...come,
        ...gone.map((own) => ({ ...own, was: hereAt(own, tick), since: tick, stays: false })),
      ];
    },
    /** Goes on by a tick, and sees to one in every `of`, others each tick: calls `take`
     * with how far through its time it is, 0 to 1, and how brightly it shines. */
    each(
      tick: number,
      of: number,
      times: (one: T) => readonly [every: number, takes: readonly [number, number], often: number],
      take: (own: Held<T>, at: number, much: number) => void,
    ) {
      for (let k = tick % of; k < held.length; k += of) {
        const own = held[k] as Held<T>;
        if (tick >= own.rests && tick < own.wakes) continue;
        let { turn } = own;
        if (!turn || tick >= turn.over || tick < turn.begins) {
          turn = turnOf(own.one.which, tick, ...times(own.one));
          own.turn = turn;
        }
        const at = (tick - turn.from) / turn.takes;
        const shines = turn.strong > 0 && at > 0 && at < 1;
        if (shines) take(own, at, hereAt(own, tick) * turn.strong * swell(at));
        else {
          if (own.shows > 0) take(own, 0, 0);
          own.one = own.later ?? own.one;
          own.later = undefined;
          own.rests = tick;
          own.wakes = at <= 0 && turn.strong > 0 ? turn.from : turn.over;
        }
      }
    },
  };
}
